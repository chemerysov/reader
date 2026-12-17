// Messages between the page and the speech worker.

import type { Chunk } from "./chunks"
import type { WordTiming } from "./timing"

export type Device = "webgpu" | "wasm"

export type ToWorker =
  | { type: "load" }
  | { type: "split"; requestId: number; text: string }
  | { type: "generate"; requestId: number; index: number; text: string }

export type FromWorker =
  | { type: "idle"; device: Device }
  | { type: "loading"; device: Device; progress: number | null }
  | { type: "ready"; device: Device }
  | { type: "error"; message: string }
  | { type: "chunks"; requestId: number; chunks: Chunk[] }
  | {
      type: "audio"
      requestId: number
      index: number
      samples: Float32Array<ArrayBuffer>
      sampleRate: number
      words: WordTiming[]
    }
  | { type: "failed"; requestId: number; index: number; message: string }
