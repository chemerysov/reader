import { cn } from "cn"
import { Pencil, ZoomIn, ZoomOut } from "lucide-react"
import {
  type ReactNode,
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
import { TextView } from "@/components/text-view"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { hasModifier } from "@/lib/keyboard"
import type { Span } from "@/lib/segments"
import { textSizes, zoomed } from "@/lib/text-size"
import { speeds } from "@/speech/speed"
import { useSpeechPlayer } from "@/speech/use-speech-player"

// The text field and the view of the text sit in the same place with the
// same type, so that the text does not move when one gives way to the other.
// The column is measured in the text's own size, so that it keeps its length
// of line as the text is zoomed; iOS zooms into a field with text under 16px,
// so there it is never smaller.
const TEXT =
  "size-full px-[max(1.5rem,calc((100%-45em)/2))] pt-12 pb-32 text-(length:--text-size) leading-[1.8667] outline-none [@supports(-webkit-touch-callout:none)]:text-[max(16px,var(--text-size))]"

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLInputElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

export function App() {
  const [text, setText] = useState("")
  // The text is written in the field and read in the view: pasting into the
  // empty field, leaving it or reading shows the view, and Edit the field.
  const [editing, setEditing] = useState(true)
  const [textSize, setTextSize] = useState(textSizes.saved)
  const { state, player } = useSpeechPlayer()
  const hasText = text.trim() !== ""
  const showView = !editing && hasText
  const reading = state.status === "playing" || state.status === "paused"
  const field = useRef<HTMLTextAreaElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const scrolled = useRef(0)
  const pasting = useRef(false)
  const focusField = useRef(false)

  // Whichever of the two is shown continues from where the other was. The
  // field is focused as soon as Edit shows it.
  useLayoutEffect(() => {
    const shown = showView ? view.current : field.current
    if (shown !== null) {
      shown.scrollTop = scrolled.current
    }
    if (!showView && focusField.current) {
      focusField.current = false
      field.current?.focus({ preventScroll: true })
    }
  }, [showView])

  function read(span?: Span) {
    setEditing(false)
    player.read(text, span)
  }

  function toggle() {
    switch (state.status) {
      case "idle":
      case "loading":
      case "ready":
      case "error":
        if (hasText && !state.pending) {
          read()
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

  function edit() {
    player.stop()
    focusField.current = true
    setEditing(true)
  }

  function zoom(direction: 1 | -1) {
    const size = zoomed(textSize, direction)
    if (size !== null) {
      textSizes.save(size)
      setTextSize(size)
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
      return
    }
    if (event.key === "Escape") {
      player.stop()
      return
    }
    // Single keys act only where they type nothing.
    if (
      isEditable(event.target) ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    ) {
      return
    }
    switch (event.key) {
      case ">":
      case "<":
        event.preventDefault()
        player.setSpeed(speeds.next(state.speed, event.key === ">" ? 1 : -1))
        return
      case "=":
      case "+":
      case "-":
        event.preventDefault()
        zoom(event.key === "-" ? -1 : 1)
        return
    }
  })

  useEffect(() => {
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const keepScroll = (event: { currentTarget: HTMLElement }) => {
    scrolled.current = event.currentTarget.scrollTop
  }

  return (
    <TooltipProvider>
      <div className="flex h-svh flex-col">
        <header className="flex h-11 shrink-0 items-center justify-between border-b px-3">
          <div className="flex items-center gap-2 px-1 text-[13px] font-medium">
            <Logo />
            Reader
          </div>
          <div className="flex items-center gap-1">
            {/* Kept in its place, first, while the field is shown, so that
                nothing moves when it appears. */}
            <HeaderButton label="Edit text" hidden={!showView} onClick={edit}>
              <Pencil aria-hidden="true" />
            </HeaderButton>
            {/* On a phone the bar says the same, and the header has no room. */}
            <div className="max-sm:hidden">
              <EngineStatus state={state} />
            </div>
            <HeaderButton
              label="Smaller text"
              shortcut="-"
              disabled={zoomed(textSize, -1) === null}
              onClick={() => zoom(-1)}
            >
              <ZoomOut aria-hidden="true" />
            </HeaderButton>
            <HeaderButton
              label="Larger text"
              shortcut="="
              disabled={zoomed(textSize, 1) === null}
              onClick={() => zoom(1)}
            >
              <ZoomIn aria-hidden="true" />
            </HeaderButton>
            <AboutDialog device={state.device} />
          </div>
        </header>
        <main
          className="relative min-h-0 flex-1"
          // Set through the CSSOM, which the content policy allows.
          style={{ "--text-size": `${textSize}px` }}
        >
          <textarea
            ref={field}
            hidden={showView}
            value={text}
            onPaste={() => {
              pasting.current = !hasText
            }}
            onChange={(event) => {
              setText(event.target.value)
              // Text pasted into the empty field is shown to be read at once.
              if (pasting.current && event.target.value.trim() !== "") {
                setEditing(false)
              }
              pasting.current = false
            }}
            onBlur={() => {
              // Not when the window itself lost focus, as on switching apps.
              setTimeout(() => {
                if (document.hasFocus() && field.current?.value.trim()) {
                  setEditing(false)
                }
              })
            }}
            onScroll={keepScroll}
            placeholder="Paste text to read aloud"
            aria-label="Text to read aloud"
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- The page exists to take pasted text.
            autoFocus
            className={cn(
              TEXT,
              "resize-none bg-transparent placeholder:text-muted-foreground/70"
            )}
          />
          <TextView
            ref={view}
            bar={bar}
            shown={showView}
            reading={reading}
            text={text}
            player={player}
            onScroll={keepScroll}
            onRead={read}
            className={cn(
              TEXT,
              "cursor-pointer overflow-y-auto wrap-break-word whitespace-pre-wrap"
            )}
          />
          <PlayerBar
            ref={bar}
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

type HeaderButtonProps = {
  label: string
  shortcut?: string
  disabled?: boolean
  /** Not seen and not reached, though it keeps its place. */
  hidden?: boolean
  onClick: () => void
  children: ReactNode
}

function HeaderButton({
  label,
  shortcut,
  disabled,
  hidden,
  onClick,
  children,
}: HeaderButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            {...(shortcut !== undefined && { "aria-keyshortcuts": shortcut })}
            disabled={disabled ?? false}
            onClick={onClick}
            className={hidden === true ? "invisible" : undefined}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {label}
        {shortcut !== undefined && <Kbd>{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  )
}

declare module "react" {
  interface CSSProperties {
    /** The size of the text, which the reader zooms. */
    "--text-size"?: string
  }
}
