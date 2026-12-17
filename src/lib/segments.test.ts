import { describe, expect, it } from "vitest"

import { sentenceAt, wholeWords } from "./segments"

const text = "First one here.  Second, with a pause.\n\nThird line"

describe("sentenceAt", () => {
  it("finds the sentence around an offset, without the space after it", () => {
    expect(sentenceAt(text, 3)).toEqual({ start: 0, end: 15 })
    expect(sentenceAt(text, 20)).toEqual({ start: 17, end: 38 })
    expect(sentenceAt(text, text.length - 1)).toEqual({ start: 40, end: 50 })
  })

  it("finds nothing in the space between sentences", () => {
    expect(sentenceAt(text, 15)).toBeNull()
    expect(sentenceAt(text, 39)).toBeNull()
  })
})

describe("wholeWords", () => {
  it("widens a selection to the words it touches", () => {
    // "ne her" inside "First one here."
    expect(wholeWords(text, 7, 13)).toEqual({ start: 6, end: 15 })
    // "cond, wi"
    expect(wholeWords(text, 19, 27)).toEqual({ start: 17, end: 29 })
  })

  it("finds no words in a selection of space and punctuation", () => {
    expect(wholeWords(text, 14, 17)).toBeNull()
  })
})
