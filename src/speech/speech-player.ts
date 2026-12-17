import type { Device, FromWorker, ToWorker } from "./messages"

export type PlayerStatus =
  /** Looking for the model in this browser. */
  | "starting"
  /** The model is not downloaded, and nothing has asked for it yet. */
  | "idle"
  | "loading"
  | "ready"
  | "playing"
  | "paused"
  /** The model could not be loaded; reading again tries again. */
  | "error"

export type PlayerState = {
  status: PlayerStatus
  device: Device | null
  /** Model download progress from 0 to 1, when known. */
  loadProgress: number | null
  /** A reading is waiting for the model to load. */
  pending: boolean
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
  #worker: Worker | null = null
  #listeners = new Set<() => void>()
  #state: PlayerState = {
    status: "starting",
    device: null,
    loadProgress: null,
    pending: false,
    chunkIndex: 0,
    chunkCount: 0,
    buffering: false,
    error: null,
  }
  #context: AudioContext | null = null
  #pendingText: string | null = null
  #session = 0
  #chunks: string[] = []
  #requested = 0
  #played = 0
  #generating = false
  #nextStartTime = 0
  #sources = new Set<AudioBufferSourceNode>()
  #playback = new AbortController()

  constructor() {
    this.#startWorker()
  }

  #startWorker() {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    })
    worker.addEventListener("message", (event: MessageEvent<FromWorker>) =>
      this.#handle(event.data)
    )
    // An error the worker did not catch leaves it in no known state, so it is
    // ended, and the next reading starts another.
    worker.addEventListener("error", (event) => {
      worker.terminate()
      this.#worker = null
      this.#fail(event.message || "The speech engine stopped.")
    })
    this.#worker = worker
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  getSnapshot = () => this.#state

  /**
   * Starts reading the text from the beginning, first loading the model if it
   * is not loaded. Call from a user gesture.
   */
  read(text: string) {
    switch (this.#state.status) {
      case "starting":
        return
      case "idle":
      case "error":
      case "loading":
        this.stop()
        this.#unlockAudio()
        this.#pendingText = text
        this.#update({
          status: "loading",
          pending: true,
          loadProgress: null,
          error: null,
        })
        if (this.#worker === null) {
          this.#startWorker()
        }
        this.#post({ type: "load" })
        return
      default:
        this.stop()
        this.#unlockAudio()
        this.#start(text)
    }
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

  /** Ends the reading, or drops the one waiting for the model. */
  stop() {
    this.#pendingText = null
    this.#reset()
    // Releases the audio hardware while nothing is being read.
    void this.#context?.suspend()
    if (this.#state.status === "playing" || this.#state.status === "paused") {
      this.#update({
        status: "ready",
        chunkIndex: 0,
        chunkCount: 0,
        buffering: false,
      })
    } else if (this.#state.pending) {
      this.#update({ pending: false })
    }
  }

  #reset() {
    this.#session++
    // Removes the ended listeners first, so that stopping the sources does not
    // count as them finishing.
    this.#playback.abort()
    this.#playback = new AbortController()
    for (const source of this.#sources) {
      source.stop()
    }
    this.#sources.clear()
    this.#chunks = []
    this.#requested = 0
    this.#played = 0
    this.#generating = false
    this.#nextStartTime = 0
  }

  // Browsers only let audio start from a user gesture, so the context is
  // created and resumed then rather than when audio arrives. It stays running
  // while a reading waits for the model.
  #unlockAudio() {
    // Speech is what the page is for, so Safari treats it as playback, like a
    // podcast: on an iPhone it plays with the silent switch on.
    if ("audioSession" in navigator) {
      const session: unknown = navigator.audioSession
      if (
        typeof session === "object" &&
        session !== null &&
        "type" in session
      ) {
        session.type = "playback"
      }
    }
    this.#context ??= new AudioContext()
    void this.#context.resume()
  }

  #start(text: string) {
    this.#update({ status: "playing", buffering: true, error: null })
    this.#post({ type: "split", requestId: this.#session, text })
  }

  #handle(message: FromWorker) {
    switch (message.type) {
      case "idle":
        this.#update({ status: "idle", device: message.device })
        return
      case "loading":
        this.#update({
          status: "loading",
          device: message.device,
          loadProgress: message.progress,
        })
        return
      case "ready": {
        this.#update({
          status: "ready",
          device: message.device,
          loadProgress: null,
          pending: false,
        })
        const text = this.#pendingText
        this.#pendingText = null
        if (text !== null) {
          this.#reset()
          this.#start(text)
        }
        return
      }
      case "error":
        this.#fail(message.message)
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

  /** The model could not be loaded, or the worker stopped. */
  #fail(error: string) {
    this.#pendingText = null
    this.#reset()
    void this.#context?.suspend()
    this.#update({
      status: "error",
      error,
      pending: false,
      chunkIndex: 0,
      chunkCount: 0,
      buffering: false,
    })
  }

  #post(message: ToWorker) {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker.postMessage has no target origin.
    this.#worker?.postMessage(message)
  }

  #update(changes: Partial<PlayerState>) {
    this.#state = { ...this.#state, ...changes }
    for (const listener of this.#listeners) {
      listener()
    }
  }
}
