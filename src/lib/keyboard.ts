const isApple = /Mac|iPhone|iPad/.test(navigator.userAgent)

/** The key shortcuts combine with: Command on Apple devices, Control elsewhere. */
export const modifier = isApple
  ? { label: "⌘", aria: "Meta" }
  : { label: "Ctrl", aria: "Control" }

export function hasModifier(event: KeyboardEvent): boolean {
  return isApple ? event.metaKey : event.ctrlKey
}
