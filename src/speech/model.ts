import type { Device } from "./messages"

export const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX"
export const VOICE = "af_heart"

// Quantised weights are smaller and faster on the processor, but lose quality
// on the graphics card.
export const DTYPE = { webgpu: "fp32", wasm: "q8" } as const satisfies Record<
  Device,
  string
>

// Megabytes downloaded from Hugging Face the first time: the weights for the
// device and the voice.
export const DOWNLOAD_MB: Record<Device, number> = { webgpu: 326, wasm: 93 }
