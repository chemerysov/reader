import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Kbd } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { formatSpeed, speeds } from "@/speech/speed"

type SpeedMenuProps = {
  speed: number
  onChange: (speed: number) => void
}

export function SpeedMenu({ speed, onChange }: SpeedMenuProps) {
  return (
    <DropdownMenu>
      <Tooltip>
        <DropdownMenuTrigger
          render={
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  aria-label={`Speed, ${formatSpeed(speed)}`}
                  aria-keyshortcuts="Shift+Period Shift+Comma"
                  className="w-11 px-0 tabular-nums"
                />
              }
            />
          }
        >
          {formatSpeed(speed)}
        </DropdownMenuTrigger>
        <TooltipContent>
          Speed <Kbd>&lt;</Kbd>
          <Kbd>&gt;</Kbd>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent side="top" align="center" className="min-w-24">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Speed</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={speed}
            onValueChange={(value: number) => onChange(value)}
          >
            {speeds.values.map((each) => (
              <DropdownMenuRadioItem
                key={each}
                value={each}
                closeOnClick
                className="tabular-nums"
              >
                {formatSpeed(each)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
