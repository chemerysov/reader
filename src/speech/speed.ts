// The speeds a reading can play at. Speech is always generated at the model's
// own pace and sped up afterwards (`./stretch.ts`).

import { steps } from "@/lib/steps"

export const speeds = steps(
  "reader-speed",
  [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4],
  1
)

export function formatSpeed(speed: number): string {
  return `${speed}×`
}
