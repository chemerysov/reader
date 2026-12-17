// When each word of a chunk is spoken, from the duration Kokoro gives each
// token of the chunk's phonemes, so that the page can follow along.

export type WordTiming = {
  /** Where the word is in the chunk's text. */
  start: number
  end: number
  /** When it is spoken, in seconds from the start of the chunk's audio. */
  from: number
  to: number
}

export type SpokenWord = { from: number; to: number; letters: number }

// Kokoro's tokens: 0 pads the ends, 16 is a space and 1 to 15 are
// punctuation; every other token is a sound of a word.
const PAD = 0
const SPACE = 16
const isSound = (id: number) => id !== PAD && id !== SPACE && id > 15

/** The words as spoken: runs of sounds between spaces and punctuation. */
export function spokenWords(
  ids: ArrayLike<number>,
  durations: ArrayLike<number>,
  durationsPerSecond: number
): SpokenWord[] {
  // Counted in whole durations, and turned into seconds at the end, so that
  // no rounding builds up.
  const words: SpokenWord[] = []
  let units = 0
  let word: SpokenWord | null = null
  for (let i = 0; i < ids.length; i++) {
    const length = durations[i] ?? 0
    if (isSound(ids[i] ?? PAD)) {
      if (word === null) {
        word = { from: units, to: units, letters: 0 }
        words.push(word)
      }
      word.letters++
      word.to = units + length
    } else {
      word = null
    }
    units += length
  }
  return words.map((spoken) => ({
    from: spoken.from / durationsPerSecond,
    to: spoken.to / durationsPerSecond,
    letters: spoken.letters,
  }))
}

type WrittenWord = { start: number; end: number; letters: number }

const segmenter = new Intl.Segmenter("en", { granularity: "word" })

function writtenWords(text: string): WrittenWord[] {
  return [...segmenter.segment(text)]
    .filter((segment) => segment.isWordLike)
    .map((segment) => ({
      start: segment.index,
      end: segment.index + segment.segment.length,
      letters: segment.segment.length,
    }))
}

/**
 * Pairs the words of the text with the words as spoken. When there are as
 * many of each, they pair in order. Otherwise, as when "$5" is spoken as
 * "five dollars", each written word takes the share of the speech that its
 * letters are of the text's, measured along the spoken letters, so that
 * pauses stay where Kokoro put them.
 */
export function alignWords(text: string, spoken: SpokenWord[]): WordTiming[] {
  const written = writtenWords(text)
  if (written.length === 0 || spoken.length === 0) {
    return []
  }
  if (written.length === spoken.length) {
    return written.map((word, i) => ({
      start: word.start,
      end: word.end,
      from: spoken[i]!.from,
      to: spoken[i]!.to,
    }))
  }

  const writtenLetters = written.reduce((sum, word) => sum + word.letters, 0)
  const spokenLetters = spoken.reduce((sum, word) => sum + word.letters, 0)
  // The time at which the given number of spoken letters has been said. At a
  // boundary between words a start takes the next word's beginning and an
  // end the previous word's end, so that neither covers the pause.
  const timeAt = (letters: number, edge: "start" | "end") => {
    let counted = 0
    for (const word of spoken) {
      const inWord = letters - counted
      if (edge === "start" ? inWord < word.letters : inWord <= word.letters) {
        return (
          word.from +
          (Math.max(0, inWord) / word.letters) * (word.to - word.from)
        )
      }
      counted += word.letters
    }
    return spoken.at(-1)!.to
  }

  let done = 0
  return written.map((word) => {
    const from = timeAt((done / writtenLetters) * spokenLetters, "start")
    done += word.letters
    const to = timeAt((done / writtenLetters) * spokenLetters, "end")
    return { start: word.start, end: word.end, from, to }
  })
}
