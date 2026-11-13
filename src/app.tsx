import { useEffect, useEffectEvent, useState } from "react"

import { EngineStatus } from "@/components/engine-status"
import { Logo } from "@/components/logo"
import { PlayerBar } from "@/components/player-bar"
import { TooltipProvider } from "@/components/ui/tooltip"
import { hasModifier } from "@/lib/keyboard"
import { useSpeechPlayer } from "@/speech/use-speech-player"

export function App() {
  const [text, setText] = useState("")
  const { state, player } = useSpeechPlayer()
  const hasText = text.trim() !== ""

  function toggle() {
    switch (state.status) {
      case "ready":
        if (hasText) {
          player.read(text)
        }
        return
      case "playing":
        player.pause()
        return
      case "paused":
        player.resume()
        return
    }
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Enter" && hasModifier(event)) {
      event.preventDefault()
      toggle()
    } else if (event.key === "Escape") {
      player.stop()
    }
  })

  useEffect(() => {
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <TooltipProvider>
      <div className="flex h-svh flex-col">
        <header className="flex h-11 shrink-0 items-center justify-between border-b px-3">
          <div className="flex items-center gap-2 px-1 text-[13px] font-medium">
            <Logo />
            Reader
          </div>
          <EngineStatus state={state} />
        </header>
        <main className="relative min-h-0 flex-1">
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Paste text to read aloud"
            aria-label="Text to read aloud"
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- The page exists to take pasted text.
            autoFocus
            className="size-full resize-none bg-transparent px-[max(1.5rem,calc((100%-42rem)/2))] pt-12 pb-32 text-[15px] leading-7 outline-none placeholder:text-muted-foreground/70"
          />
          <PlayerBar
            state={state}
            hasText={hasText}
            onToggle={toggle}
            onStop={() => player.stop()}
          />
        </main>
      </div>
    </TooltipProvider>
  )
}
