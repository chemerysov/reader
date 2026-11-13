import { useSyncExternalStore } from "react"

import { SpeechPlayer } from "./speech-player"

let player: SpeechPlayer | null = null

// One player for the whole app, created on first use so the model starts
// downloading as soon as the page renders.
function getPlayer(): SpeechPlayer {
  player ??= new SpeechPlayer()
  return player
}

export function useSpeechPlayer() {
  const speechPlayer = getPlayer()
  const state = useSyncExternalStore(
    speechPlayer.subscribe,
    speechPlayer.getSnapshot
  )
  return { state, player: speechPlayer }
}
