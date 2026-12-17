import { describe, expect, it } from "vitest"

import { alignWords, spokenWords } from "./timing"

// Token ids: 0 pads, 16 a space, 4 a full stop, 3 a comma; anything above 16
// is a sound.
const A = 50
const B = 51

describe("spokenWords", () => {
  it("times the runs of sounds between spaces and punctuation", () => {
    const ids = [0, A, B, 16, A, 3, 16, B, B, 4, 0]
    const durations = [2, 1, 1, 1, 2, 3, 1, 1, 1, 2, 4]
    expect(spokenWords(ids, durations, 40)).toEqual([
      { from: 0.05, to: 0.1, letters: 2 },
      { from: 0.125, to: 0.175, letters: 1 },
      { from: 0.275, to: 0.325, letters: 2 },
    ])
  })

  it("finds no words in silence", () => {
    expect(spokenWords([0, 16, 4, 0], [5, 1, 2, 5], 40)).toEqual([])
  })
})

describe("alignWords", () => {
  const spoken = [
    { from: 0.1, to: 0.3, letters: 2 },
    { from: 0.5, to: 0.9, letters: 5 },
    { from: 1.2, to: 1.6, letters: 4 },
  ]

  it("pairs words in order when the counts agree", () => {
    expect(alignWords("It reads aloud.", spoken)).toEqual([
      { start: 0, end: 2, from: 0.1, to: 0.3 },
      { start: 3, end: 8, from: 0.5, to: 0.9 },
      { start: 9, end: 14, from: 1.2, to: 1.6 },
    ])
  })

  it("spreads words along the speech when the counts differ", () => {
    // "$5" is spoken as two words, "five dollars".
    const said = [
      { from: 0.1, to: 0.2, letters: 2 },
      { from: 0.3, to: 0.6, letters: 5 },
      { from: 0.7, to: 0.9, letters: 3 },
      { from: 1, to: 1.4, letters: 6 },
      { from: 1.6, to: 2, letters: 5 },
    ]
    const words = alignWords("It costs $5 today.", said)
    expect(words.map((word) => [word.start, word.end])).toEqual([
      [0, 2],
      [3, 8],
      [10, 11],
      [12, 17],
    ])
    for (const [i, word] of words.entries()) {
      expect(word.to).toBeGreaterThan(word.from)
      expect(word.from).toBeGreaterThanOrEqual(0.1)
      expect(word.to).toBeLessThanOrEqual(2)
      if (i > 0) {
        expect(word.from).toBeGreaterThanOrEqual(words[i - 1]!.to)
      }
    }
    expect(words[0]!.from).toBe(0.1)
    expect(words.at(-1)!.to).toBe(2)
  })

  it("gives nothing when there is nothing to pair", () => {
    expect(alignWords("…", spoken)).toEqual([])
    expect(alignWords("Words.", [])).toEqual([])
  })
})
