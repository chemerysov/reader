import type { Device, FromWorker, ToWorker } from "./messages"

export type PlayerStatus = "loading" | "ready" | "playing" | "paused" | "error"

export type PlayerState = {
  status: PlayerStatus
  device: Device | null
  /** Model download progress from 0 to 1, when known. */
  loadProgress: number | null
  /** Index of the chunk being spoken. */
  chunkIndex: number
  chunkCount: number
  /** Playing, but the next chunk is not generated yet. */
  buffering: boolean
  error: string | null
}

// Chunks generated ahead of the one being spoken. Generation is faster than
// speech, so a small lead keeps playback continuous without holding the audio
// of a long text in memory.
const LOOKAHEAD = 2

/**
 * Reads text aloud with the speech worker. Holds one reading at a time; every
 * new reading or stop starts a new session and ignores late replies from the
 * previous one.
 */
export class SpeechPlayer {
  #worker: Worker
  #listeners = new Set<() => void>()
  #state: PlayerState = {
    status: "loading",
    device: null,
    loadProgress: null,
    chunkIndex: 0,
    chunkCount: 0,
    buffering: false,
    error: null,
  }
  #context: AudioContext | null = null
  #session = 0
  #chunks: string[] = []
  #requested = 0
  #played = 0
  #generating = false
  #nextStartTime = 0
  #sources = new Set<AudioBufferSourceNode>()
  #playback = new AbortController()

  constructor() {
    this.#worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    })
    this.#worker.addEventListener(
      "message",
      (event: MessageEvent<FromWorker>) => this.#handle(event.data)
    )
    this.#worker.addEventListener("error", (event) =>
      this.#update({
        status: "error",
        error: event.message || "The speech engine failed to start.",
      })
    )
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  getSnapshot = () => this.#state

  /** Starts reading the text from the beginning. Call from a user gesture. */
  read(text: string) {
    if (this.#state.status === "loading" || this.#state.status === "error") {
      return
    }
    this.stop()
    // Browsers only let audio start from a user gesture, so the context is
    // created and resumed here rather than when audio arrives.
    this.#context ??= new AudioContext()
    void this.#context.resume()
    this.#update({ status: "playing", buffering: true, error: null })
    this.#post({ type: "split", requestId: this.#session, text })
  }

  pause() {
    if (this.#state.status !== "playing" || this.#context === null) {
      return
    }
    void this.#context.suspend()
    this.#update({ status: "paused" })
  }

  resume() {
    if (this.#state.status !== "paused" || this.#context === null) {
      return
    }
    void this.#context.resume()
    this.#update({ status: "playing" })
  }

  stop() {
    this.#session++
    // Removes the ended listeners first, so that stopping the sources does not
    // count as them finishing.
    this.#playback.abort()
    this.#playback = new AbortController()
    for (const source of this.#sources) {
      source.stop()
    }
    this.#sources.clear()
    // Releases the audio hardware while nothing is being read.
    void this.#context?.suspend()
    this.#chunks = []
    this.#requested = 0
    this.#played = 0
    this.#generating = false
    this.#nextStartTime = 0
    if (this.#state.status === "playing" || this.#state.status === "paused") {
      this.#update({
        status: "ready",
        chunkIndex: 0,
        chunkCount: 0,
        buffering: false,
      })
    }
  }

  #handle(message: FromWorker) {
    switch (message.type) {
      case "loading":
        this.#update({ device: message.device, loadProgress: message.progress })
        return
      case "ready":
        this.#update({
          status: "ready",
          device: message.device,
          loadProgress: null,
        })
        return
      case "error":
        this.#update({ status: "error", error: message.message })
        return
    }
    if (message.requestId !== this.#session) {
      return
    }
    switch (message.type) {
      case "chunks":
        if (message.chunks.length === 0) {
          this.stop()
          return
        }
        this.#chunks = message.chunks
        this.#update({ chunkIndex: 0, chunkCount: message.chunks.length })
        this.#fill()
        return
      case "audio":
        this.#generating = false
        this.#schedule(message.samples, message.sampleRate)
        this.#fill()
        return
      case "failed":
        this.stop()
        this.#update({ error: message.message })
        return
    }
  }

  #fill() {
    if (
      this.#generating ||
      this.#requested >= this.#chunks.length ||
      this.#requested - this.#played >= LOOKAHEAD
    ) {
      return
    }
    const index = this.#requested++
    this.#generating = true
    this.#post({
      type: "generate",
      requestId: this.#session,
      index,
      text: this.#chunks[index] ?? "",
    })
  }

  #schedule(samples: Float32Array<ArrayBuffer>, sampleRate: number) {
    const context = this.#context
    if (context === null) {
      return
    }
    const buffer = context.createBuffer(1, samples.length, sampleRate)
    buffer.copyToChannel(samples, 0)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    const startTime = Math.max(context.currentTime, this.#nextStartTime)
    source.start(startTime)
    this.#nextStartTime = startTime + buffer.duration
    this.#sources.add(source)
    source.addEventListener(
      "ended",
      () => {
        this.#sources.delete(source)
        this.#chunkEnded()
      },
      { signal: this.#playback.signal }
    )
    if (this.#state.buffering) {
      this.#update({ buffering: false })
    }
  }

  #chunkEnded() {
    this.#played++
    if (this.#played >= this.#chunks.length) {
      this.stop()
      return
    }
    this.#update({
      chunkIndex: this.#played,
      buffering: this.#sources.size === 0,
    })
    this.#fill()
  }

  #post(message: ToWorker) {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker.postMessage has no target origin.
    this.#worker.postMessage(message)
  }

  #update(changes: Partial<PlayerState>) {
    this.#state = { ...this.#state, ...changes }
    for (const listener of this.#listeners) {
      listener()
    }
  }
}
