// Kokoro silently cuts off input beyond 510 phonemes, so sentences are kept
// well below that.
export const MAX_CHUNK_LENGTH = 300

const CLAUSE_BREAK = /[,;:)\]—–]\s/g

/** Splits a sentence that is too long to speak in one pass at natural breaks. */
export function splitLongSentence(
  sentence: string,
  maxLength = MAX_CHUNK_LENGTH
): string[] {
  const chunks: string[] = []
  let rest = sentence.trim()
  while (rest.length > maxLength) {
    const end = breakIndex(rest, maxLength)
    chunks.push(rest.slice(0, end).trim())
    rest = rest.slice(end).trim()
  }
  if (rest !== "") {
    chunks.push(rest)
  }
  return chunks
}

// Prefers the last clause break in the second half of the allowed length,
// then the last whitespace, and cuts mid-word only when there is neither.
function breakIndex(text: string, maxLength: number): number {
  const head = text.slice(0, maxLength + 1)
  let clauseEnd = -1
  for (const match of head.matchAll(CLAUSE_BREAK)) {
    clauseEnd = match.index + 1
  }
  if (clauseEnd >= maxLength / 2) {
    return clauseEnd
  }
  const lastSpace = head.search(/\s\S*$/)
  if (lastSpace > 0) {
    return lastSpace
  }
  return maxLength
}

/**
 * The chunks to speak, sentence by sentence, from a splitter of sentences.
 * kokoro-js's splitter ends a sentence at each line break, but never gets past
 * one that follows an email or web address, so it is given one line at a time.
 */
export function splitIntoChunks(
  text: string,
  sentences: (line: string) => string[]
): string[] {
  return text
    .split("\n")
    .flatMap((line) =>
      sentences(line).flatMap((sentence) => splitLongSentence(sentence))
    )
}

export type Chunk = { text: string; start: number }

/**
 * Where each chunk is in the text it was split from, starting at `from`.
 * Chunks are pieces of the text in order, trimmed, so each is found after
 * the one before.
 */
export function locateChunks(
  text: string,
  chunks: string[],
  from = 0
): Chunk[] {
  let cursor = from
  return chunks.map((chunk) => {
    const found = text.indexOf(chunk, cursor)
    const start = found === -1 ? cursor : found
    cursor = start + chunk.length
    return { text: chunk, start }
  })
}
