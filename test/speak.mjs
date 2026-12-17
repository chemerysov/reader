// Reads text aloud in Chromium from the build (pnpm build first): a download
// that fails and is tried again, a reading paused, resumed and finished, one
// started and stopped from the keyboard. Checks what the About dialog says
// about privacy too: nothing goes to another server before the first reading,
// and once the model is in the browser nothing does at all. The browser
// profile is kept in node_modules/.cache/, so the model downloads once;
// FRESH=1 starts from an empty one.
//   node test/speak.mjs
import { rm } from "node:fs/promises"

import { chromium, firefox, webkit } from "playwright"

import { serve } from "../tools/serve.mjs"
import { muted, muteWebAudio } from "./silence.mjs"

const own = process.env.BASE ? null : await serve()
const base = process.env.BASE ?? own.url
// ENGINE=webkit or firefox runs it in those instead.
const engine = process.env.ENGINE ?? "chromium"
const profile = `node_modules/.cache/reader-speak-${engine}`
if (process.env.FRESH) {
  await rm(profile, { recursive: true, force: true })
}

const context = await { chromium, firefox, webkit }[
  engine
].launchPersistentContext(profile, {
  ...muted[engine],
  viewport: { width: 1280, height: 800 },
})
await context.addInitScript(muteWebAudio)
const page = context.pages()[0] ?? (await context.newPage())
const origins = new Set()
context.on("request", (request) => origins.add(new URL(request.url()).origin))
const errors = []
page.on("pageerror", (error) => errors.push(String(error)))
// ONNX Runtime logs its warnings, such as where it runs each operation, as
// errors.
page.on(
  "console",
  (m) =>
    m.type() === "error" &&
    !m.text().includes("[W:onnxruntime") &&
    errors.push(m.text())
)

function fail(message) {
  console.log(`FAIL ${message}`)
  process.exitCode = 1
}

// Counts the audio the page plays, by wrapping the call that starts it, and
// keeps its audio context.
await page.addInitScript(() => {
  // oxlint-disable-next-line typescript/unbound-method -- Called below with the node as this.
  const start = AudioBufferSourceNode.prototype.start
  window.played = 0
  AudioBufferSourceNode.prototype.start = function (...args) {
    window.played += this.buffer?.duration ?? 0
    window.audio = this.context
    return start.apply(this, args)
  }
})

async function visit() {
  origins.clear()
  await page.goto(base, { waitUntil: "load" })
  await page.getByText(/Voice not downloaded|Loading voice|Heart/).waitFor()
  return page.locator("header").innerText()
}

const button = (name) => page.getByRole("button", { name })
const text =
  "This is a test of Reader. It reads three sentences aloud, one after the other. This one is the last."

const status = await visit()
const isolated = await page.evaluate(() => crossOriginIsolated)
console.log(`status on arrival: ${status.replaceAll("\n", " ")}`)
console.log(`cross-origin isolated: ${isolated}`)
if (!isolated) fail("the page is not cross-origin isolated")
const own_origin = new URL(base).origin
const before = [...origins].filter((origin) => origin !== own_origin)
if (status.includes("Voice not downloaded") && before.length > 0) {
  fail(`other servers reached before any reading: ${before.join(", ")}`)
}
await page.getByLabel("Text to read aloud").fill(text)

// A download that fails drops the reading, and pressing again tries again.
if (status.includes("Voice not downloaded")) {
  await context.route(/huggingface\.co|hf\.co/, (route) => route.abort())
  await button(/Read aloud/).click()
  await page.getByText("Could not load the voice").waitFor({ timeout: 60_000 })
  if (!(await button(/Read aloud/).isEnabled())) {
    fail("after a failed download, Read aloud stays disabled")
  } else if (await button("Stop").isEnabled()) {
    fail("after a failed download, Stop stays enabled")
  } else {
    console.log("a failed download is reported, and can be tried again")
  }
  await context.unrouteAll()
}

const started = Date.now()
await button(/Read aloud/).click()
await page.getByText("Part 1 of 3").waitFor({ timeout: 600_000 })
console.log(`speaking after ${((Date.now() - started) / 1000).toFixed(1)} s`)

// Paused, the audio clock stands still; resumed, the reading goes on.
await button("Pause").click()
await button("Resume").waitFor()
const clock = () => page.evaluate(() => window.audio.currentTime)
const paused = await clock()
await page.waitForTimeout(1500)
if ((await clock()) !== paused) fail("the audio clock moves while paused")
await button("Resume").click()
await page.getByText("Part 3 of 3").waitFor({ timeout: 120_000 })
await page.getByText("Ready", { exact: true }).waitFor({ timeout: 120_000 })
const played = await page.evaluate(() => window.played)
console.log(
  `paused and resumed, then played to the end: ${played.toFixed(1)} s`
)
if (played < 4) fail("too little audio was played")
console.log(
  `reached during the first visit: ${[...origins].toSorted((a, b) => a.localeCompare(b)).join(", ")}`
)

// The keyboard starts a reading, and Escape stops it.
await page.evaluate(() => (window.played = 0))
await page.getByLabel("Text to read aloud").press("ControlOrMeta+Enter")
await page.getByText("Part 1 of 3").waitFor({ timeout: 120_000 })
await page.getByLabel("Text to read aloud").press("Escape")
await page.getByText("Ready", { exact: true }).waitFor({ timeout: 10_000 })
const stopped = await page.evaluate(() => [window.played, window.audio.state])
console.log(
  `stopped from the keyboard after ${stopped[0].toFixed(1)} s generated, audio ${stopped[1]}`
)
if (stopped[0] >= played) fail("Escape did not stop the reading")

const again = await visit()
await page.getByText(/Heart/).waitFor({ timeout: 120_000 })
const others = [...origins].filter((origin) => origin !== own_origin)
console.log(`status on return: ${again.replaceAll("\n", " ")}`)
if (others.length > 0) {
  fail(`a return visit reached other servers: ${others.join(", ")}`)
} else {
  console.log("a return visit reached no other server")
}

if (errors.length > 0) fail(`errors: ${errors.join(" | ")}`)
await context.close()
own?.close()
