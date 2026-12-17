// Speeds speech up or slows it down without changing its pitch, in the time
// domain (WSOLA): the audio is cut into overlapping frames, each taken from
// about where the new speed puts it, shifted to the offset where it best
// continues the frame before, and laid back down at the original spacing.

// The frame of ffmpeg's atempo, 1024 samples at 24 kHz: measured against it on
// Kokoro's speech, the result is as smooth from 2x to 4x.
const FRAME_SECONDS = 1024 / 24_000
const TOLERANCE_SECONDS = 0.01
// The coarse search compares every fourth sample at every fourth offset,
// then the best offset is refined sample by sample.
const COARSE = 4

/** The samples played at `speed` times their pace, pitch unchanged. */
export function stretch(
  input: Float32Array<ArrayBuffer>,
  speed: number,
  sampleRate: number
): Float32Array<ArrayBuffer> {
  if (speed === 1 || input.length === 0) {
    return input
  }
  const frame = Math.round(sampleRate * FRAME_SECONDS)
  const hop = frame >> 1
  const tolerance = Math.round(sampleRate * TOLERANCE_SECONDS)
  const window = hann(frame)
  const length = Math.ceil(input.length / speed)
  const output = new Float32Array(length + frame)
  const weight = new Float32Array(length + frame)
  const last = Math.max(0, input.length - frame)

  let previous = 0
  for (let at = 0; at < length; at += hop) {
    const nominal = Math.min(last, Math.round(at * speed))
    const position =
      at === 0
        ? 0
        : bestOffset(input, previous + hop, nominal, tolerance, frame, last)
    for (let i = 0; i < frame; i++) {
      const sample = input[position + i] ?? 0
      output[at + i]! += sample * window[i]!
      weight[at + i]! += window[i]!
    }
    previous = position
  }

  for (let i = 0; i < length; i++) {
    const total = weight[i]!
    if (total > 1e-6) {
      output[i]! /= total
    }
  }
  return output.subarray(0, length)
}

function hann(length: number): Float32Array {
  const window = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length)
  }
  return window
}

/**
 * The start near `nominal` whose frame best continues the audio that follows
 * the previous frame, at `target`.
 */
function bestOffset(
  input: Float32Array,
  target: number,
  nominal: number,
  tolerance: number,
  frame: number,
  last: number
): number {
  const low = Math.max(0, nominal - tolerance)
  const high = Math.min(last, nominal + tolerance)
  const span = Math.min(frame, input.length - target)
  if (span <= 0 || high <= low) {
    return nominal
  }
  let best = nominal
  let bestScore = similarity(input, target, nominal, span, COARSE)
  for (let p = low; p <= high; p += COARSE) {
    const score = similarity(input, target, p, span, COARSE)
    if (score > bestScore) {
      best = p
      bestScore = score
    }
  }
  const coarse = best
  bestScore = similarity(input, target, coarse, span, 1)
  for (
    let p = Math.max(low, coarse - COARSE + 1);
    p <= Math.min(high, coarse + COARSE - 1);
    p++
  ) {
    const score = similarity(input, target, p, span, 1)
    if (score > bestScore) {
      best = p
      bestScore = score
    }
  }
  return best
}

// Cross-correlation, normalised by the candidate's energy so that loud
// passages are not preferred for being loud.
function similarity(
  input: Float32Array,
  a: number,
  b: number,
  span: number,
  step: number
): number {
  let product = 0
  let energy = 0
  for (let i = 0; i < span; i += step) {
    const x = input[b + i] ?? 0
    product += (input[a + i] ?? 0) * x
    energy += x * x
  }
  return energy > 0 ? product / Math.sqrt(energy) : 0
}
