// Sentences and words of the text, for reading from where the reader points.

const sentences = new Intl.Segmenter("en", { granularity: "sentence" })
const words = new Intl.Segmenter("en", { granularity: "word" })

export type Span = { start: number; end: number }

/**
 * The sentence at `offset`, without the space after it, or null where there
 * is nothing to read, as in the blank lines between paragraphs.
 */
export function sentenceAt(text: string, offset: number): Span | null {
  const segment = sentences.segment(text).containing(offset)
  if (segment === undefined) {
    return null
  }
  const start =
    segment.index +
    (segment.segment.length - segment.segment.trimStart().length)
  const end = segment.index + segment.segment.trimEnd().length
  return end > start && offset < end ? { start, end } : null
}

/**
 * The selection from `from` to `to` widened to whole words, so that no word
 * is read in part, or null when it holds no word.
 */
export function wholeWords(
  text: string,
  from: number,
  to: number
): Span | null {
  let start = -1
  let end = -1
  for (const segment of words.segment(text)) {
    const segmentEnd = segment.index + segment.segment.length
    if (segmentEnd <= from) {
      continue
    }
    if (segment.index >= to) {
      break
    }
    if (segment.isWordLike) {
      if (start === -1) {
        start = segment.index
      }
      end = segmentEnd
    }
  }
  if (start === -1) {
    return null
  }
  // Punctuation right after the last word, such as its full stop, goes with
  // it, so that the reading ends as the sentence does.
  while (end < text.length && /[.,;:!?…"”’)\]]/.test(text[end] ?? "")) {
    end++
  }
  return { start, end }
}
