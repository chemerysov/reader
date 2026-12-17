import { cn } from "cn"
import { LocateFixed, Pause, Play, Square } from "lucide-react"
import type { RefObject } from "react"

import { Keys } from "@/components/keys"
import { SpeedMenu } from "@/components/speed-menu"
import { Button } from "@/components/ui/button"
import { KbdGroup } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { shortcuts } from "@/lib/keyboard"
import { DOWNLOAD_MB } from "@/speech/model"
import type { PlayerState } from "@/speech/speech-player"

type PlayerBarProps = {
  /** The bar and what floats above it. */
  ref: RefObject<HTMLDivElement | null>
  state: PlayerState
  hasText: boolean
  /** The view keeps what is being read in sight. */
  following: boolean
  onToggle: () => void
  onStop: () => void
  onSpeed: (speed: number) => void
  onFollow: () => void
}

export function PlayerBar({
  ref,
  state,
  hasText,
  following,
  onToggle,
  onStop,
  onSpeed,
  onFollow,
}: PlayerBarProps) {
  const reading = state.status === "playing" || state.status === "paused"
  const active = reading || state.pending
  const canToggle =
    reading ||
    (hasText &&
      !state.pending &&
      (state.status === "ready" ||
        state.status === "idle" ||
        state.status === "loading" ||
        state.status === "error"))
  const primary =
    state.status === "playing"
      ? { label: "Pause", Icon: Pause }
      : state.status === "paused"
        ? { label: "Resume", Icon: Play }
        : { label: "Read aloud", Icon: Play }

  const status = describe(state, hasText)
  const failed =
    state.error !== null &&
    (state.status === "ready" || state.status === "error")

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute inset-x-0 bottom-6 flex flex-col items-center gap-2 px-4"
    >
      {/* Once the reader has scrolled away from the reading. */}
      {reading && !following && (
        <Button
          variant="outline"
          onClick={onFollow}
          aria-keyshortcuts={shortcuts.follow.aria}
          className="pointer-events-auto h-8 animate-in gap-3 rounded-xl bg-popover/90 px-3 shadow-lg shadow-black/5 backdrop-blur-md duration-200 fade-in-0 slide-in-from-bottom-1 motion-reduce:animate-none dark:bg-popover/90 dark:shadow-black/40 pointer-fine:pr-1.5"
        >
          <span className="flex items-center gap-1.5">
            <LocateFixed aria-hidden="true" />
            Follow reading
          </span>
          <Keys shortcut={shortcuts.follow} className="pointer-coarse:hidden" />
        </Button>
      )}
      {/* On a phone the status takes a line of its own under the buttons. */}
      <div className="pointer-events-auto flex items-center gap-1 rounded-xl border bg-popover/90 p-1.5 shadow-lg shadow-black/5 backdrop-blur-md max-sm:grid max-sm:grid-cols-[repeat(3,auto)] max-sm:justify-items-center dark:shadow-black/40">
        <Button
          onClick={onToggle}
          disabled={!canToggle}
          aria-keyshortcuts={shortcuts.toggle.aria}
          className="min-w-26 justify-between gap-3 pointer-coarse:justify-center pointer-fine:min-w-39 pointer-fine:pr-1"
        >
          <span className="flex items-center gap-1.5">
            <primary.Icon className="fill-current" aria-hidden="true" />
            {primary.label}
          </span>
          {/* Touch screens have no keys to press. */}
          <KbdGroup className="pointer-coarse:hidden">
            <Keys
              shortcut={shortcuts.toggle}
              className="bg-primary-foreground/15 text-primary-foreground"
            />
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
                aria-keyshortcuts={shortcuts.stop.aria}
              />
            }
          >
            <Square className="fill-current" aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>
            Stop <Keys shortcut={shortcuts.stop} />
          </TooltipContent>
        </Tooltip>
        <SpeedMenu speed={state.speed} onChange={onSpeed} />
        <div
          aria-hidden="true"
          className="mx-1 h-4 w-px bg-border max-sm:hidden"
        />
        <p
          className={cn(
            "w-40 px-1 text-xs max-sm:col-span-3 max-sm:w-auto max-sm:pb-0.5",
            failed ? "text-destructive" : "text-muted-foreground tabular-nums"
          )}
        >
          {status}
        </p>
      </div>
    </div>
  )
}

function describe(state: PlayerState, hasText: boolean): string {
  switch (state.status) {
    case "starting":
      return hasText ? "" : "Paste text to begin"
    case "idle":
      if (!hasText) {
        return "Paste text to begin"
      }
      return state.device === null
        ? "Downloads the voice first"
        : `Downloads ${DOWNLOAD_MB[state.device]} MB first`
    case "loading":
      return state.pending && state.loadProgress !== null
        ? `Downloading voice ${Math.round(state.loadProgress * 100)}%`
        : "Preparing the voice"
    case "error":
      return "Could not load the voice"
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
