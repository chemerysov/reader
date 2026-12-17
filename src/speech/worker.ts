import "./stream-iteration"

import { env, KokoroTTS, TextSplitterStream } from "kokoro-js"

import { splitLongSentence } from "./chunks"
import type { Device, FromWorker, ToWorker } from "./messages"
import { DTYPE, MODEL_ID, VOICE } from "./model"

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

let detection: Promise<Device> | null = null

/** The device, asked for once. */
function detected(): Promise<Device> {
  detection ??= detectDevice()
  return detection
}

// Where transformers.js and kokoro-js keep what they download, under the
// address it was downloaded from.
const remote = `https://huggingface.co/${MODEL_ID}/resolve/main/`
const cached = [
  { cache: "transformers-cache", file: "config.json" },
  { cache: "transformers-cache", file: "tokenizer.json" },
  { cache: "transformers-cache", file: "tokenizer_config.json" },
  { cache: "kokoro-voices", file: `voices/${VOICE}.bin` },
]

/** Whether every file the model needs is already in this browser. */
async function isCached(device: Device): Promise<boolean> {
  const weights =
    DTYPE[device] === "fp32" ? "onnx/model.onnx" : "onnx/model_quantized.onnx"
  try {
    const found = await Promise.all(
      [...cached, { cache: "transformers-cache", file: weights }].map(
        async ({ cache, file }) =>
          (await (await caches.open(cache)).match(remote + file)) !== undefined
      )
    )
    return found.every(Boolean)
  } catch {
    return false
  }
}

async function load(device: Device): Promise<KokoroTTS> {
  post({ type: "loading", device, progress: null })
  // transformers.js reports progress for files it reads from the browser's
  // cache too, which would read as a download.
  const downloading = !(await isCached(device))
  const tts = await KokoroTTS.from_pretrained(MODEL_ID, {
    device,
    dtype: DTYPE[device],
    progress_callback: (info) => {
      if (
        downloading &&
        info.status === "progress" &&
        info.file.endsWith(".onnx")
      ) {
        post({ type: "loading", device, progress: info.progress / 100 })
      }
    },
  })
  // The first run fetches the voice and compiles the model for the device.
  await tts.generate("Ready.", { voice: VOICE })
  post({ type: "ready", device })
  return tts
}

let tts: Promise<KokoroTTS> | null = null

/** Loads the model once; after a failure, the next call tries again. */
function ensureLoaded() {
  if (tts !== null) {
    return
  }
  const loading = detected().then(load)
  tts = loading
  loading.catch((error: unknown) => {
    tts = null
    post({ type: "error", message: describe(error) })
  })
}

function splitIntoChunks(text: string): string[] {
  const splitter = new TextSplitterStream()
  splitter.push(text)
  splitter.close()
  return splitter.sentences.flatMap((sentence) => splitLongSentence(sentence))
}

async function generate(requestId: number, index: number, text: string) {
  try {
    if (tts === null) {
      throw new Error("The voice is not loaded.")
    }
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

// ONNX Runtime starts its threads from this file too, named em-pthread. They
// run only its code: here they would each look for the model and load it.
if (!self.name.startsWith("em-pthread")) {
  // Nothing is downloaded until the page asks: a model already in the browser
  // loads at once, and one that is not waits for the first reading.
  void detected().then(async (found) => {
    if (await isCached(found)) {
      ensureLoaded()
    } else if (tts === null) {
      post({ type: "idle", device: found })
    }
  })

  self.addEventListener("message", (event: MessageEvent<ToWorker>) => {
    const message = event.data
    switch (message.type) {
      case "load":
        ensureLoaded()
        break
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
}
