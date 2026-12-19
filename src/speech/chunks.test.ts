import { describe, expect, it } from "vitest"

import { locateChunks, splitIntoChunks, splitLongSentence } from "./chunks"

const words = (text: string) => text.split(/\s+/).filter(Boolean)

describe("splitLongSentence", () => {
  it("keeps a short sentence whole", () => {
    expect(splitLongSentence("  A short sentence.  ", 50)).toEqual([
      "A short sentence.",
    ])
  })

  it("returns nothing for blank input", () => {
    expect(splitLongSentence(" \n\t ", 50)).toEqual([])
  })

  it("breaks at the last clause boundary in the second half", () => {
    const sentence =
      "First part runs on for a while, second part keeps going; third part ends here."
    expect(splitLongSentence(sentence, 60)).toEqual([
      "First part runs on for a while, second part keeps going;",
      "third part ends here.",
    ])
  })

  it("breaks at whitespace when there is no clause boundary", () => {
    const sentence = "one two three four five six seven eight nine ten"
    const chunks = splitLongSentence(sentence, 20)
    expect(chunks).toEqual([
      "one two three four",
      "five six seven eight",
      "nine ten",
    ])
  })

  it("ignores a clause boundary too early in the text", () => {
    const sentence = "Well, this sentence has only one early comma and goes on"
    expect(splitLongSentence(sentence, 40)).toEqual([
      "Well, this sentence has only one early",
      "comma and goes on",
    ])
  })

  it("cuts inside a word only when it has no whitespace", () => {
    expect(splitLongSentence("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"])
  })

  it("never exceeds the limit and never loses words", () => {
    const sentence = Array.from(
      { length: 200 },
      (_, i) => `word${i}${i % 7 === 0 ? "," : ""}`
    ).join(" ")
    const chunks = splitLongSentence(sentence, 80)
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(80)
    }
    expect(words(chunks.join(" "))).toEqual(words(sentence))
  })
})

describe("locateChunks", () => {
  it("finds each chunk after the one before", () => {
    const text = "  One. Two, again.\n\nOne. Last"
    expect(locateChunks(text, ["One.", "Two, again.", "One.", "Last"])).toEqual(
      [
        { text: "One.", start: 2 },
        { text: "Two, again.", start: 7 },
        { text: "One.", start: 20 },
        { text: "Last", start: 25 },
      ]
    )
  })

  it("finds chunks from a given place in the text", () => {
    expect(locateChunks("One. Two. One.", ["One."], 5)).toEqual([
      { text: "One.", start: 10 },
    ])
  })
})

describe("splitIntoChunks", () => {
  it("gives the splitter one line at a time, and splits long sentences", () => {
    const lines: string[] = []
    const sentences = (line: string) => {
      lines.push(line)
      return line.split(/(?<=\.) /)
    }
    const long = "word ".repeat(80).trim()
    expect(
      splitIntoChunks(`To: ada@example.com\nOne. Two.\n\n${long}`, sentences)
    ).toEqual([
      "To: ada@example.com",
      "One.",
      "Two.",
      ...splitLongSentence(long),
    ])
    expect(lines.every((line) => !line.includes("\n"))).toBe(true)
  })
})
