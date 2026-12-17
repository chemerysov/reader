// The text as a document, from the build (pnpm build first): pasting,
// leaving the field, Done editing or Escape shows it, Edit brings the field back, pointing at a
// sentence lights it up, clicking it reads from there, selecting text reads
// just that, and zooming keeps the text in place. Nothing it plays is heard.
//   node test/interact.mjs          ENGINE=webkit or firefox for those
import { mkdir, writeFile } from "node:fs/promises"

import { chromium, firefox, webkit } from "playwright"

import { serve } from "../tools/serve.mjs"
import { muted, muteWebAudio } from "./silence.mjs"

const own = process.env.BASE ? null : await serve()
const base = process.env.BASE ?? own.url
const engine = process.env.ENGINE ?? "chromium"
const context = await { chromium, firefox, webkit }[
  engine
].launchPersistentContext(`node_modules/.cache/reader-speak-${engine}`, {
  ...muted[engine],
  viewport: { width: 1280, height: 800 },
})
await context.addInitScript(muteWebAudio)
const page = context.pages()[0] ?? (await context.newPage())
const errors = []
page.on("pageerror", (error) => errors.push(String(error)))
page.on(
  "console",
  (m) =>
    m.type() === "error" &&
    !/\[W:onnxruntime|Refused to apply a stylesheet/.test(m.text()) &&
    errors.push(m.text())
)

function fail(message) {
  console.log(`FAIL ${message}`)
  process.exitCode = 1
}
const check = (ok, message) =>
  ok ? console.log(`ok  ${message}`) : fail(message)

const text =
  "The first sentence is here. The second one follows it. The third ends the text."
const field = page.getByLabel("Text to read aloud")
const view = page.getByLabel("Text", { exact: true })
const button = (name) => page.getByRole("button", { name })

// The middle of a stretch of the view's text, on the screen.
const pointOf = (start, end) =>
  view.evaluate(
    (element, [from, to]) => {
      const range = new Range()
      range.setStart(element.firstChild, from)
      range.setEnd(element.firstChild, to)
      const rect = range.getClientRects()[0]
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    },
    [start, end]
  )
const highlighted = (highlight) =>
  page.evaluate((name) => {
    const range = CSS.highlights.get(name)?.values().next().value
    return range === undefined
      ? null
      : range.startContainer.textContent.slice(
          range.startOffset,
          range.endOffset
        )
  }, highlight)
const second = text.indexOf("The second")
const third = text.indexOf("The third")

await page.goto(base, { waitUntil: "load" })
await page
  .getByText(/Voice not downloaded|Loading voice|Heart/)
  .first()
  .waitFor()

// Pasting into the empty field shows the text to be read.
await field.focus()
await field.dispatchEvent("paste")
await field.fill(text)
await view.waitFor()
check(await field.isHidden(), "pasting into the empty field shows the document")

// Edit brings the field back, with the text and the focus.
await button("Edit text").click()
await field.waitFor()
check(
  (await field.inputValue()) === text &&
    (await field.evaluate((element) => element === document.activeElement)),
  "Edit brings back the field, focused, with the text"
)

// Typing a key that changes the speed elsewhere types it here.
await field.press("End")
await field.press("<")
check(
  (await field.inputValue()) === `${text}<` &&
    (await button(/^Speed/).getAttribute("aria-label")) === "Speed, 1×",
  "< types into the field and leaves the speed alone"
)
await field.fill(text)

// Leaving the field shows the document, and so do Done editing and Escape,
// which also move the focus to it.
await page.locator("header").click({ position: { x: 300, y: 20 } })
await view.waitFor()
check(true, "leaving the field shows the document")
const viewFocused = () =>
  view.evaluate((element) => element === document.activeElement)
await button("Edit text").click()
await button("Done editing").click()
await view.waitFor()
check(true, "Done editing shows the document")
await button("Edit text").click()
await field.press("Escape")
await view.waitFor()
check(await viewFocused(), "Escape shows the document, focused")

// Pointing at a sentence lights it up.
const secondPoint = await pointOf(second + 4, second + 10)
await page.mouse.move(secondPoint.x, secondPoint.y)
await page.waitForTimeout(100)
check(
  (await highlighted("reader-hover")) === "The second one follows it.",
  "pointing at a sentence lights it up"
)

// Clicking a sentence reads from it to the end.
await page.mouse.click(secondPoint.x, secondPoint.y)
await page.getByText("Part 1 of 2").waitFor({ timeout: 600_000 })
await page.waitForFunction(
  () => CSS.highlights.get("reader-word")?.size > 0,
  null,
  { timeout: 60_000 }
)
check(
  (await highlighted("reader-sentence")) === "The second one follows it.",
  "clicking a sentence reads from it, in two parts"
)

// Clicking another sentence while reading jumps there.
const thirdPoint = await pointOf(third + 4, third + 9)
await page.mouse.click(thirdPoint.x, thirdPoint.y)
await page.getByText("Part 1 of 1").waitFor({ timeout: 60_000 })
check(
  (await highlighted("reader-sentence")) === "The third ends the text.",
  "clicking another sentence while reading jumps there"
)
await page.getByText("Ready", { exact: true }).waitFor({ timeout: 60_000 })

// Selecting words offers to read them, and reads only them, whole.
const from = await pointOf(6, 8)
const to = await pointOf(second + 6, second + 8)
await page.mouse.move(from.x, from.y)
await page.mouse.down()
await page.mouse.move(to.x, to.y, { steps: 8 })
await page.mouse.up()
await button("Read selection").waitFor()
check(true, "a selection offers Read selection")
await button("Read selection").click()
await page.getByText("Part 1 of 2").waitFor({ timeout: 60_000 })
const words = []
while (!(await page.getByText("Ready", { exact: true }).isVisible())) {
  const word = await highlighted("reader-word")
  if (word !== null && words.at(-1) !== word) words.push(word)
  await page.waitForTimeout(40)
}
console.log(`    words read: ${words.join(" ")}`)
check(
  words[0] === "first" && words.at(-1) === "second",
  "Read selection reads the selected words, whole, and stops"
)

// A click that only clears a selection reads nothing.
await page.mouse.move(from.x, from.y)
await page.mouse.down()
await page.mouse.move(to.x, to.y, { steps: 8 })
await page.mouse.up()
await button("Read selection").waitFor()
await page.mouse.click(thirdPoint.x, thirdPoint.y)
await page.waitForTimeout(500)
check(
  (await page.getByText("Ready", { exact: true }).isVisible()) &&
    (await button("Read selection").isHidden()),
  "a click that clears a selection reads nothing"
)

// Zooming makes the text larger, keeps it where the field had it, and is
// kept for the next visit. The pointer is moved off the text first, so that
// no sentence is lit up under it.
await page.mouse.move(5, 5)
await page.keyboard.press("=")
await page.keyboard.press("=")
const size = () =>
  view.evaluate((element) => getComputedStyle(element).fontSize)
check((await size()) === "19px", "= zooms the text, twice to 19px")
const area = await page.locator("main").boundingBox()
const clip = { x: area.x, y: area.y, width: area.width, height: 240 }
const document = await page.screenshot({ clip })
await button("Edit text").click()
await field.waitFor()
await page.mouse.move(5, 5)
// The button's tooltip closes, its fade included.
await page.waitForTimeout(400)
const typed = await page.screenshot({ clip })
await mkdir("test/shots", { recursive: true })
await writeFile(`test/shots/zoom-view-${engine}.png`, document)
await writeFile(`test/shots/zoom-field-${engine}.png`, typed)
const moved = await page.evaluate(
  async ([a, b]) => {
    // Runs in the page, so it cannot move out of this function.
    // oxlint-disable-next-line unicorn/consistent-function-scoping
    const pixels = async (data) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      const image = await createImageBitmap(new Blob([bytes]))
      const canvas = new OffscreenCanvas(image.width, image.height)
      const drawing = canvas.getContext("2d")
      drawing.drawImage(image, 0, 0)
      return drawing.getImageData(0, 0, image.width, image.height).data
    }
    const [x, y] = await Promise.all([pixels(a), pixels(b)])
    let differing = 0
    for (let i = 0; i < x.length; i += 4) {
      const d =
        Math.abs(x[i] - y[i]) +
        Math.abs(x[i + 1] - y[i + 1]) +
        Math.abs(x[i + 2] - y[i + 2])
      if (d > 24) differing++
    }
    return differing
  },
  [document.toString("base64"), typed.toString("base64")]
)
check(moved === 0, `zoomed, the text stays in place (${moved} pixels differ)`)
await page.reload()
await page
  .getByText(/Voice not downloaded|Loading voice|Heart/)
  .first()
  .waitFor()
check(
  (await field.evaluate((element) => getComputedStyle(element).fontSize)) ===
    "19px",
  "the text size is kept"
)
await page.evaluate(() => localStorage.removeItem("reader-text-size"))

if (errors.length > 0) fail(`errors: ${errors.join(" | ")}`)
await context.close()
own?.close()
