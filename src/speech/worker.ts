import { env, KokoroTTS, TextSplitterStream } from "kokoro-js"

import { splitLongSentence } from "./chunks"
import type { Device, FromWorker, ToWorker } from "./messages"

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX"
const VOICE = "af_heart"

// transformers.js points onnxruntime-web at a CDN copy of its WebAssembly
// files. Without a path, onnxruntime-web loads the copy bundled with the app.
// kokoro-js types the setting without undefined, which onnxruntime-web accepts.
;(env as { wasmPaths: unknown }).wasmPaths = undefined

function post(message: FromWorker, transfer: Transferable[] = []) {
  self.postMessage(message, transfer)
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function detectDevice(): Promise<Device> {
  try {
    return (await navigator.gpu?.requestAdapter()) ? "webgpu" : "wasm"
  } catch {
    return "wasm"
  }
}

async function load(): Promise<KokoroTTS> {
  const device = await detectDevice()
  post({ type: "loading", device, progress: null })
  const tts = await KokoroTTS.from_pretrained(MODEL_ID, {
    device,
    // Quantised weights are smaller and faster on the processor, but lose
    // quality on the graphics card.
    dtype: device === "webgpu" ? "fp32" : "q8",
    progress_callback: (info) => {
      if (info.status === "progress" && info.file.endsWith(".onnx")) {
        post({ type: "loading", device, progress: info.progress / 100 })
      }
    },
  })
  // The first run fetches the voice and compiles the model for the device.
  await tts.generate("Ready.", { voice: VOICE })
  post({ type: "ready", device })
  return tts
}

const tts = load()
tts.catch((error: unknown) => post({ type: "error", message: describe(error) }))

function splitIntoChunks(text: string): string[] {
  const splitter = new TextSplitterStream()
  splitter.push(text)
  splitter.close()
  return splitter.sentences.flatMap((sentence) => splitLongSentence(sentence))
}

self.addEventListener("message", (event: MessageEvent<ToWorker>) => {
  const message = event.data
  switch (message.type) {
    case "split":
      post({
        type: "chunks",
        requestId: message.requestId,
        chunks: splitIntoChunks(message.text),
      })
      break
    case "generate":
      void generate(message.requestId, message.index, message.text)
      break
  }
})

async function generate(requestId: number, index: number, text: string) {
  try {
    const audio = await (await tts).generate(text, { voice: VOICE })
    // A copy with a buffer of its own, which can be handed over to the page
    // whatever memory the runtime allocated the output in.
    const samples = audio.audio.slice()
    post(
      {
        type: "audio",
        requestId,
        index,
        samples,
        sampleRate: audio.sampling_rate,
      },
      [samples.buffer]
    )
  } catch (error) {
    post({ type: "failed", requestId, index, message: describe(error) })
  }
}
