const isApple = /Mac|iPhone|iPad/.test(navigator.userAgent)

/** The key shortcuts combine with: Command on Apple devices, Control elsewhere. */
export const modifier = isApple
  ? { label: "⌘", aria: "Meta" }
  : { label: "Ctrl", aria: "Control" }

export function hasModifier(event: KeyboardEvent): boolean {
  return isApple ? event.metaKey : event.ctrlKey
}

/** A shortcut as shown, key by key, and as `aria-keyshortcuts` names it. */
export type Shortcut = { keys: string[]; aria: string }

export const shortcuts = {
  toggle: { keys: [modifier.label, "↵"], aria: `${modifier.aria}+Enter` },
  stop: { keys: ["Esc"], aria: "Escape" },
  readSelection: { keys: ["↵"], aria: "Enter" },
  follow: { keys: ["F"], aria: "F" },
  edit: { keys: ["E"], aria: "E" },
  done: { keys: ["Esc"], aria: "Escape" },
  speed: { keys: ["<", ">"], aria: "Shift+, Shift+." },
  smaller: { keys: ["-"], aria: "-" },
  larger: { keys: ["="], aria: "=" },
  about: { keys: ["?"], aria: "Shift+/" },
} satisfies Record<string, Shortcut>
