// Screenshots of the build (pnpm build first) at phone, tablet and computer
// sizes in Chromium, WebKit and Firefox: empty, with text, and with the About
// dialog open. Reports sideways overflow and console errors, policy refusals
// included.
//   node test/shoot.mjs
import { mkdir } from "node:fs/promises"

import { chromium, firefox, webkit } from "playwright"

import { serve } from "../tools/serve.mjs"
import { muted, muteWebAudio } from "./silence.mjs"

// The build on a port of its own; BASE names another address instead.
const own = process.env.BASE ? null : await serve()
const base = process.env.BASE ?? own.url

const sizes = [
  ["phone", 390, 844],
  ["tablet", 820, 1180],
  ["computer", 1440, 900],
]
const engines = (process.env.ENGINES ?? "chromium,webkit,firefox").split(",")
const types = { chromium, webkit, firefox }
const text =
  "Reader reads text aloud in the browser. Paste an article, a chapter or a note, press the button, and listen while you do something else."
await mkdir("test/shots", { recursive: true })

for (const name of engines) {
  const browser = await types[name].launch(muted[name])
  for (const [size, width, height] of sizes) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: size === "computer" ? 1 : 2,
      reducedMotion: "reduce",
    })
    await context.addInitScript(muteWebAudio)
    const page = await context.newPage()
    const errors = []
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()))
    page.on("pageerror", (e) => errors.push(String(e)))
    await page.goto(base, { waitUntil: "load" })
    await page.evaluate(() => document.fonts.ready)
    // The status settles once the worker has looked for the model.
    await page
      .getByText(/Voice not downloaded|Loading voice|Heart/)
      .waitFor({ state: "attached" })
    // WebKit's screenshots add a style of their own, which the policy refuses,
    // so what a screenshot causes is dropped.
    const shot = async (state) => {
      // After React has drawn the last change and every animation has ended.
      await page.evaluate(async () => {
        await new Promise((done) => requestAnimationFrame(() => done()))
        await Promise.all(document.getAnimations().map((a) => a.finished))
      })
      await page.screenshot({ path: `test/shots/${state}-${size}-${name}.png` })
      await page.waitForTimeout(100)
      errors.length = 0
    }
    const over = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth
      )
    const logged = []
    logged.push(...errors.splice(0))
    const overflow = [await over()]
    await shot("empty")
    await page.getByLabel("Text to read aloud").fill(text)
    logged.push(...errors.splice(0))
    overflow.push(await over())
    await shot("text")
    await page.getByRole("button", { name: /^Speed/ }).click()
    await page.getByRole("menu").waitFor()
    logged.push(...errors.splice(0))
    overflow.push(await over())
    await shot("speed")
    await page.keyboard.press("Escape")
    await page.getByRole("menu").waitFor({ state: "hidden" })
    await page.getByRole("button", { name: "About Reader" }).click()
    await page.getByRole("dialog").waitFor()
    logged.push(...errors.splice(0))
    overflow.push(await over())
    await shot("about")
    console.log(
      `${size} ${name}: overflow ${overflow.join("/")}px${logged.length ? `, errors: ${logged.join(" | ")}` : ""}`
    )
    await context.close()
  }
  await browser.close()
}
own?.close()
