import { describe, expect, test } from "vitest"

import { zoomed } from "./text-size"

describe("zoomed", () => {
  test("steps through the sizes, and stops at either end", () => {
    expect(zoomed(15, 1, 0)).toBe(17)
    expect(zoomed(15, -1, 0)).toBe(13)
    expect(zoomed(13, -1, 0)).toBeNull()
    expect(zoomed(34, 1, 0)).toBeNull()
  })

  test("skips the sizes a smallest size hides", () => {
    expect(zoomed(15, -1, 16)).toBeNull()
    expect(zoomed(17, -1, 16)).toBe(15)
    expect(zoomed(13, 1, 16)).toBe(17)
  })
})
