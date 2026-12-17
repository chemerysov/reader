import type { Device } from "./messages"

// The export that also gives each token's duration, from which the page
// knows when each word is spoken.
export const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX-timestamped"
export const VOICE = "af_heart"
// Where kokoro-js fetches the voice from, whatever the model.
export const VOICE_URL = `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices/${VOICE}.bin`

// Quantised weights are smaller and faster on the processor, but lose quality
// on the graphics card.
export const DTYPE = { webgpu: "fp32", wasm: "q8" } as const satisfies Record<
  Device,
  string
>

// Megabytes downloaded from Hugging Face the first time: the weights for the
// device and the voice.
export const DOWNLOAD_MB: Record<Device, number> = { webgpu: 326, wasm: 93 }
