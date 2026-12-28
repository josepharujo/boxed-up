// How things move. Everything on a slide is worked out from the time alone, so it can be paused, played back, or shown
// finished at once. `part` says how far something is between two moments, from 0 to 1.

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
export const between = (a: number, b: number, part: number) => a + (b - a) * part
export const part = (t: number, from: number, to: number) => (to > from ? clamp((t - from) / (to - from)) : t >= to ? 1 : 0)

export const slowDown = (p: number) => 1 - (1 - p) ** 3
export const speedUp = (p: number) => p * p * p
export const smooth = (p: number) => p * p * (3 - 2 * p)
/** Goes a little too far and comes back. */
export const overshoot = (p: number, much = 1.7) => 1 + (much + 1) * (p - 1) ** 3 + much * (p - 1) ** 2

/** How high something still is on its way down. It lands at `at`, after falling for `takes` seconds. */
export const falling = (t: number, at: number, takes: number, from: number) => from * (1 - clamp((t - at + takes) / takes) ** 2)

/** A wobble that starts at `at` and dies down: -1 to 1, 0 before. */
export function wobble(t: number, at: number, speed: number, calm: number): number {
  const since = t - at
  return since > 0 ? Math.sin(since * speed) * Math.exp(-since * calm) : 0
}

/** How flat something soft gets when it lands at `at`: 1 is its own height. */
export const squash = (t: number, at: number, much = 0.16) => {
  const since = t - at
  return since > 0 && since < 1.5 ? 1 - much * Math.cos(since * 19) * Math.exp(-since * 8.5) : 1
}
