import { Kbd } from "@/components/ui/kbd"
import type { Shortcut } from "@/lib/keyboard"

/** The keys of a shortcut, one after another. */
export function Keys({
  shortcut,
  className,
}: {
  shortcut: Shortcut
  className?: string
}) {
  return shortcut.keys.map((key) => (
    <Kbd key={key} className={className}>
      {key}
    </Kbd>
  ))
}
