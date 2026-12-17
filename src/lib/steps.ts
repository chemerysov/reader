// A setting chosen from fixed steps, such as the speed or the text size, and
// kept in this browser between visits.

export type Steps = {
  values: readonly number[]
  /** The value chosen last in this browser, or the default. */
  saved: () => number
  save: (value: number) => void
  has: (value: number) => boolean
  /** The next step up or down from `value`, or `value` at either end. */
  next: (value: number, direction: 1 | -1) => number
}

export function steps(
  key: string,
  values: readonly number[],
  fallback: number
): Steps {
  const has = (value: number) => values.includes(value)
  return {
    values,
    has,
    saved() {
      try {
        const saved = Number(localStorage.getItem(key))
        return has(saved) ? saved : fallback
      } catch {
        return fallback
      }
    },
    save(value) {
      try {
        localStorage.setItem(key, String(value))
      } catch {
        // Storage can be off, as in some private windows; the choice then
        // lasts until the page closes.
      }
    },
    next(value, direction) {
      return values[values.indexOf(value) + direction] ?? value
    },
  }
}
