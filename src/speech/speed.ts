// The speeds a reading can play at. Speech is always generated at the model's
// own pace and sped up afterwards (`./stretch.ts`).

export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4] as const

const KEY = "reader-speed"

export function isSpeed(value: number): boolean {
  return SPEEDS.some((speed) => speed === value)
}

/** The speed chosen last in this browser, or normal speed. */
export function savedSpeed(): number {
  try {
    const saved = Number(localStorage.getItem(KEY))
    return isSpeed(saved) ? saved : 1
  } catch {
    return 1
  }
}

export function saveSpeed(speed: number) {
  try {
    localStorage.setItem(KEY, String(speed))
  } catch {
    // Storage can be off, as in some private windows; the speed then lasts
    // until the page closes.
  }
}

/** The next speed up or down from `speed`, or `speed` at either end. */
export function nextSpeed(speed: number, direction: 1 | -1): number {
  const index = SPEEDS.findIndex((each) => each === speed)
  return SPEEDS[index + direction] ?? speed
}

export function formatSpeed(speed: number): string {
  return `${speed}×`
}
