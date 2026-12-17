import { cn } from "cn"
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { AboutDialog } from "@/components/about-dialog"
import { EngineStatus } from "@/components/engine-status"
import { Logo } from "@/components/logo"
import { PlayerBar } from "@/components/player-bar"
import { ReadingView } from "@/components/reading-view"
import { TooltipProvider } from "@/components/ui/tooltip"
import { hasModifier } from "@/lib/keyboard"
import { nextSpeed } from "@/speech/speed"
import { useSpeechPlayer } from "@/speech/use-speech-player"

// The text field and the view of the text being read sit in the same place
// with the same type, so that the text does not move when one gives way to
// the other.
const TEXT =
  "size-full px-[max(1.5rem,calc((100%-42rem)/2))] pt-12 pb-32 text-[15px] leading-7 outline-none [@supports(-webkit-touch-callout:none)]:text-base"

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLInputElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

export function App() {
  const [text, setText] = useState("")
  const { state, player } = useSpeechPlayer()
  const hasText = text.trim() !== ""
  const reading = state.status === "playing" || state.status === "paused"
  const field = useRef<HTMLTextAreaElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const scrolled = useRef(0)

  // Whichever of the two is shown continues from where the other was.
  useLayoutEffect(() => {
    const shown = reading ? view.current : field.current
    if (shown !== null) {
      shown.scrollTop = scrolled.current
    }
  }, [reading])

  function toggle() {
    switch (state.status) {
      case "idle":
      case "loading":
      case "ready":
      case "error":
        if (hasText && !state.pending) {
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
    // Keys pressed in a dialog are its own: Escape closes it.
    if (
      event.target instanceof Element &&
      event.target.closest('[role="dialog"]') !== null
    ) {
      return
    }
    if (event.key === "Enter" && hasModifier(event)) {
      event.preventDefault()
      toggle()
    } else if (event.key === "Escape") {
      player.stop()
    } else if (
      (event.key === ">" || event.key === "<") &&
      !isEditable(event.target)
    ) {
      event.preventDefault()
      player.setSpeed(nextSpeed(state.speed, event.key === ">" ? 1 : -1))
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
          <div className="flex items-center gap-1">
            <EngineStatus state={state} />
            <AboutDialog device={state.device} />
          </div>
        </header>
        <main className="relative min-h-0 flex-1">
          <textarea
            ref={field}
            hidden={reading}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onScroll={(event) => {
              scrolled.current = event.currentTarget.scrollTop
            }}
            placeholder="Paste text to read aloud"
            aria-label="Text to read aloud"
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- The page exists to take pasted text.
            autoFocus
            className={cn(
              TEXT,
              "resize-none bg-transparent placeholder:text-muted-foreground/70"
            )}
          />
          <ReadingView
            ref={view}
            active={reading}
            text={text}
            player={player}
            onScroll={(event) => {
              scrolled.current = event.currentTarget.scrollTop
            }}
            className={cn(
              TEXT,
              "overflow-y-auto wrap-break-word whitespace-pre-wrap"
            )}
          />
          <PlayerBar
            state={state}
            hasText={hasText}
            onToggle={toggle}
            onStop={() => player.stop()}
            onSpeed={(speed) => player.setSpeed(speed)}
          />
        </main>
      </div>
    </TooltipProvider>
  )
}
