import "./stream-iteration"

import { env, KokoroTTS, TextSplitterStream } from "kokoro-js"

import { locateChunks, splitLongSentence } from "./chunks"
import type { Device, FromWorker, ToWorker } from "./messages"
import { DTYPE, MODEL_ID, VOICE, VOICE_URL } from "./model"
import { alignWords, spokenWords, type WordTiming } from "./timing"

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
  { cache: "transformers-cache", url: `${remote}config.json` },
  { cache: "transformers-cache", url: `${remote}tokenizer.json` },
  { cache: "transformers-cache", url: `${remote}tokenizer_config.json` },
  { cache: "kokoro-voices", url: VOICE_URL },
]

/** Whether every file the model needs is already in this browser. */
async function isCached(device: Device): Promise<boolean> {
  const weights =
    DTYPE[device] === "fp32" ? "onnx/model.onnx" : "onnx/model_quantized.onnx"
  try {
    const found = await Promise.all(
      [...cached, { cache: "transformers-cache", url: remote + weights }].map(
        async ({ cache, url }) =>
          (await (await caches.open(cache)).match(url)) !== undefined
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
  keepDurations(tts)
  // The first run fetches the voice and compiles the model for the device.
  await tts.generate("Ready.", { voice: VOICE })
  post({ type: "ready", device })
  return tts
}

let tts: Promise<KokoroTTS> | null = null

type Tensor = { data: ArrayLike<number | bigint> }
type Run = (inputs: { input_ids: Tensor }) => Promise<{ durations?: Tensor }>

// kokoro-js keeps only the waveform of what the model returns. The
// timestamped model also returns how long each token is spoken, which is kept
// here, with the tokens, from the latest run.
let timing: { ids: number[]; durations: number[] } | null = null

function keepDurations(model: KokoroTTS) {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- kokoro-js calls model(inputs) and reads only the waveform.
  const holder = model as unknown as { model: Run }
  const run = holder.model
  holder.model = async (inputs) => {
    const outputs = await run(inputs)
    timing =
      outputs.durations === undefined
        ? null
        : {
            ids: Array.from(inputs.input_ids.data, Number),
            durations: Array.from(outputs.durations.data, Number),
          }
    return outputs
  }
}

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

// One run at a time: ONNX Runtime refuses a second run of a session while one
// is going, and the durations kept are those of the run that just ended.
let queue: Promise<void> = Promise.resolve()

function generate(requestId: number, index: number, text: string) {
  queue = queue.then(() => speak(requestId, index, text))
}

async function speak(requestId: number, index: number, text: string) {
  try {
    if (tts === null) {
      throw new Error("The voice is not loaded.")
    }
    const model = await tts
    timing = null
    const audio = await model.generate(text, { voice: VOICE })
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
        words: timeWords(text, samples.length / audio.sampling_rate),
      },
      [samples.buffer]
    )
  } catch (error) {
    post({ type: "failed", requestId, index, message: describe(error) })
  }
}

/** When each word of the text is spoken, from the run that just ended. */
function timeWords(text: string, seconds: number): WordTiming[] {
  if (timing === null || seconds <= 0) {
    return []
  }
  // The durations add up to the length of the audio, so they are measured
  // against it.
  const total = timing.durations.reduce((sum, duration) => sum + duration, 0)
  if (total <= 0) {
    return []
  }
  return alignWords(
    text,
    spokenWords(timing.ids, timing.durations, total / seconds)
  )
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
          chunks: locateChunks(
            message.text,
            splitIntoChunks(message.text.slice(message.from, message.to)),
            message.from
          ),
        })
        break
      case "generate":
        generate(message.requestId, message.index, message.text)
        break
    }
  })
}
