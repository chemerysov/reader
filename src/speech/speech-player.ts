import type { Span } from "@/lib/segments"

import type { Chunk } from "./chunks"
import type { Device, FromWorker, ToWorker } from "./messages"
import { speeds } from "./speed"
import { stretch } from "./stretch"
import type { WordTiming } from "./timing"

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
  speed: number
}

/** What is being heard: the chunk, and the word in it once there is one. */
export type Position = { chunk: Chunk; word: WordTiming | null }

// Chunks generated ahead of the one being spoken. Generation is faster than
// speech, so a small lead keeps playback continuous without holding the audio
// of a long text in memory.
const LOOKAHEAD = 2

// Audio that starts now is started a moment later, so that its first sound is
// never cut off, as a slow device could do to audio meant to start at once.
const START_LEAD = 0.05

type Generated = {
  samples: Float32Array<ArrayBuffer>
  sampleRate: number
}

type Scheduled = {
  index: number
  source: AudioBufferSourceNode
  /** When it starts, on the audio clock. */
  at: number
  /** Where in the chunk's audio it starts, in seconds. */
  offset: number
  /** How long it plays, in seconds of the audio clock. */
  length: number
  speed: number
}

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
    speed: speeds.saved(),
  }
  #context: AudioContext | null = null
  #pending: { text: string; span: Span | undefined } | null = null
  #session = 0
  #chunks: Chunk[] = []
  #words = new Map<number, WordTiming[]>()
  #audio = new Map<number, Generated>()
  #scheduled: Scheduled[] = []
  /** The audio that ended last, which may still be heard. */
  #ended: Scheduled | null = null
  #requested = 0
  #played = 0
  #generating = false
  #nextStartTime = 0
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
   * Starts reading the text, or the span of it given, first loading the model
   * if it is not loaded. Call from a user gesture.
   */
  read(text: string, span?: Span) {
    switch (this.#state.status) {
      // Asked for while the worker still looks for the model in this browser,
      // the reading waits for it like one asked for while it loads.
      case "starting":
      case "idle":
      case "error":
      case "loading":
        this.stop()
        this.#unlockAudio()
        this.#pending = { text, span }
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
        this.#start(text, span)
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
    this.#pending = null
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

  /**
   * Plays at `speed` from now on, the audio already scheduled included: it is
   * scheduled again from the point being heard.
   */
  setSpeed(speed: number) {
    if (!speeds.has(speed) || speed === this.#state.speed) {
      return
    }
    speeds.save(speed)
    this.#update({ speed })
    const context = this.#context
    const current = this.#scheduled[0]
    if (context === null || current === undefined) {
      return
    }
    const offset =
      current.offset +
      Math.max(0, context.currentTime - current.at) * current.speed
    const indices = this.#scheduled.map((scheduled) => scheduled.index)
    this.#unschedule()
    for (const [i, index] of indices.entries()) {
      this.#schedule(index, i === 0 ? offset : 0)
    }
  }

  /** What is being heard now, while a reading plays or is paused. */
  position(): Position | null {
    const context = this.#context
    const { status } = this.#state
    if (context === null || (status !== "playing" && status !== "paused")) {
      return null
    }
    // The audio clock runs ahead of the speaker by the time audio takes to
    // get out, which can be a fifth of a second with wireless headphones.
    const heard =
      context.currentTime -
      (context.outputLatency || 0) -
      (context.baseLatency || 0)
    const playing = [this.#ended, ...this.#scheduled].find(
      (scheduled) =>
        scheduled !== null && heard < scheduled.at + scheduled.length
    )
    if (playing === undefined || playing === null) {
      // Between chunks, the one coming next.
      const chunk = this.#chunks[this.#played]
      return chunk === undefined ? null : { chunk, word: null }
    }
    const chunk = this.#chunks[playing.index]
    if (chunk === undefined) {
      return null
    }
    const time =
      playing.offset + Math.max(0, heard - playing.at) * playing.speed
    // The word last begun, which stays through the pause after it.
    const words = this.#words.get(playing.index) ?? []
    const word = words.findLast((each) => each.from <= time) ?? null
    return { chunk, word }
  }

  #reset() {
    this.#session++
    this.#unschedule()
    this.#ended = null
    this.#chunks = []
    this.#words.clear()
    this.#audio.clear()
    this.#requested = 0
    this.#played = 0
    this.#generating = false
  }

  /** Stops the scheduled audio without counting it as finished. */
  #unschedule() {
    // Removes the ended listeners first, so that stopping the sources does not
    // count as them finishing.
    this.#playback.abort()
    this.#playback = new AbortController()
    for (const scheduled of this.#scheduled) {
      scheduled.source.stop()
    }
    this.#scheduled = []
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

  #start(text: string, span: Span | undefined) {
    this.#update({ status: "playing", buffering: true, error: null })
    this.#post({
      type: "split",
      requestId: this.#session,
      text,
      from: span?.start ?? 0,
      to: span?.end ?? text.length,
    })
  }

  #handle(message: FromWorker) {
    switch (message.type) {
      case "idle":
        // A reading asked for meanwhile has already started the loading.
        this.#update(
          this.#pending === null
            ? { status: "idle", device: message.device }
            : { device: message.device }
        )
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
        const pending = this.#pending
        this.#pending = null
        if (pending !== null) {
          this.#reset()
          this.#start(pending.text, pending.span)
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
        this.#words.set(message.index, message.words)
        this.#audio.set(message.index, {
          samples: message.samples,
          sampleRate: message.sampleRate,
        })
        this.#schedule(message.index, 0)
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
      text: this.#chunks[index]?.text ?? "",
    })
  }

  /** Schedules a chunk's audio from `offset` seconds into it, at the speed. */
  #schedule(index: number, offset: number) {
    const context = this.#context
    const audio = this.#audio.get(index)
    if (context === null || audio === undefined) {
      return
    }
    const from = Math.min(
      audio.samples.length,
      Math.round(offset * audio.sampleRate)
    )
    const samples = stretch(
      audio.samples.subarray(from),
      this.#state.speed,
      audio.sampleRate
    )
    if (samples.length === 0) {
      // Rescheduled at its very end: nothing is left to play.
      queueMicrotask(() => this.#chunkEnded(index))
      return
    }
    const buffer = context.createBuffer(1, samples.length, audio.sampleRate)
    buffer.copyToChannel(samples, 0)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    const at = Math.max(context.currentTime + START_LEAD, this.#nextStartTime)
    source.start(at)
    this.#nextStartTime = at + buffer.duration
    const scheduled: Scheduled = {
      index,
      source,
      at,
      offset,
      length: buffer.duration,
      speed: this.#state.speed,
    }
    this.#scheduled.push(scheduled)
    source.addEventListener(
      "ended",
      () => {
        this.#scheduled = this.#scheduled.filter((each) => each !== scheduled)
        this.#ended = scheduled
        this.#chunkEnded(index)
      },
      { signal: this.#playback.signal }
    )
    if (this.#state.buffering) {
      this.#update({ buffering: false })
    }
  }

  #chunkEnded(index: number) {
    // Its audio is not needed again.
    this.#audio.delete(index)
    this.#played++
    if (this.#played >= this.#chunks.length) {
      this.stop()
      return
    }
    this.#update({
      chunkIndex: this.#played,
      buffering: this.#scheduled.length === 0,
    })
    this.#fill()
  }

  /** The model could not be loaded, or the worker stopped. */
  #fail(error: string) {
    this.#pending = null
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
