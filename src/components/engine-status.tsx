import { LoaderCircle } from "lucide-react"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { Device } from "@/speech/messages"
import type { PlayerState } from "@/speech/speech-player"

const devices: Record<Device, { label: string; description: string }> = {
  webgpu: {
    label: "GPU",
    description: "Runs in this browser on the graphics card (WebGPU).",
  },
  wasm: {
    label: "CPU",
    description: "Runs in this browser on the processor (WebAssembly).",
  },
}

const trigger =
  "flex h-6 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30"

export function EngineStatus({ state }: { state: PlayerState }) {
  if (state.status === "loading") {
    return (
      <div className="flex h-6 items-center gap-1.5 px-2 text-xs text-muted-foreground tabular-nums">
        <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
        {state.loadProgress === null
          ? "Loading voice"
          : `Downloading voice ${Math.round(state.loadProgress * 100)}%`}
      </div>
    )
  }

  if (state.status === "error") {
    return (
      <Tooltip>
        <TooltipTrigger className={trigger}>
          <span className="size-1.5 rounded-full bg-destructive" />
          Voice unavailable
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end">
          {state.error}
        </TooltipContent>
      </Tooltip>
    )
  }

  const device = state.device === null ? null : devices[state.device]
  return (
    <Tooltip>
      <TooltipTrigger className={trigger}>
        <span className="size-1.5 rounded-full bg-emerald-500" />
        Heart
        {device !== null && (
          <>
            <span aria-hidden="true" className="text-muted-foreground/50">
              ·
            </span>
            {device.label}
          </>
        )}
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end">
        Kokoro voice Heart. {device?.description}
      </TooltipContent>
    </Tooltip>
  )
}
