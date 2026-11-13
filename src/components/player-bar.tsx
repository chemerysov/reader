import { Pause, Play, Square } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { modifier } from "@/lib/keyboard"
import type { PlayerState } from "@/speech/speech-player"

type PlayerBarProps = {
  state: PlayerState
  hasText: boolean
  onToggle: () => void
  onStop: () => void
}

export function PlayerBar({
  state,
  hasText,
  onToggle,
  onStop,
}: PlayerBarProps) {
  const active = state.status === "playing" || state.status === "paused"
  const canToggle = active || (state.status === "ready" && hasText)
  const primary =
    state.status === "playing"
      ? { label: "Pause", Icon: Pause }
      : state.status === "paused"
        ? { label: "Resume", Icon: Play }
        : { label: "Read aloud", Icon: Play }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4">
      <div className="pointer-events-auto flex items-center gap-1 rounded-xl border bg-popover/90 p-1.5 shadow-lg shadow-black/5 backdrop-blur-md dark:shadow-black/40">
        <Button
          onClick={onToggle}
          disabled={!canToggle}
          aria-keyshortcuts={`${modifier.aria}+Enter`}
          className="min-w-39 justify-between gap-3 pr-1"
        >
          <span className="flex items-center gap-1.5">
            <primary.Icon className="fill-current" aria-hidden="true" />
            {primary.label}
          </span>
          <KbdGroup>
            <Kbd className="bg-primary-foreground/15 text-primary-foreground">
              {modifier.label}
            </Kbd>
            <Kbd className="bg-primary-foreground/15 text-primary-foreground">
              ↵
            </Kbd>
          </KbdGroup>
        </Button>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                onClick={onStop}
                disabled={!active}
                aria-label="Stop"
                aria-keyshortcuts="Escape"
              />
            }
          >
            <Square className="fill-current" aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>
            Stop <Kbd>Esc</Kbd>
          </TooltipContent>
        </Tooltip>
        <div aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
        <p
          className={
            state.error !== null && state.status === "ready"
              ? "w-40 px-1 text-xs text-destructive"
              : "w-40 px-1 text-xs text-muted-foreground tabular-nums"
          }
        >
          {describe(state, hasText)}
        </p>
      </div>
    </div>
  )
}

function describe(state: PlayerState, hasText: boolean): string {
  switch (state.status) {
    case "loading":
      return "Preparing the voice"
    case "error":
      return "Voice unavailable"
    case "ready":
      if (state.error !== null) {
        return "Could not read the text"
      }
      return hasText ? "Ready" : "Paste text to begin"
  }
  return state.buffering || state.chunkCount === 0
    ? "Preparing speech"
    : `Part ${state.chunkIndex + 1} of ${state.chunkCount}`
}
