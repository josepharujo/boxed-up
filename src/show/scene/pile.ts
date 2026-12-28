import { FALLS } from './falls.ts'

// The avalanche for ten or more packages a day. Its falls were worked out ahead of time with real physics, by
// `scripts/rehearse-falls.mjs`, so every phone shows the same good one, and only has to play it back.

/** The first boxes are stacked. The last one of these is one too many, and everything flies apart. */
export const TOWER = 9
/** When the boxes after that come down: how long after the crash, and how long after each other. */
export const RAIN = { after: 0.42, every: 0.05 }
/** How long the last box needs until it lies still. */
export const SETTLE = 1.25
export const FRAMES = 30

export interface Layout {
  /** The box with the face stands here, a little turned toward us. Nothing ever covers its face. */
  hero: { x: number; z: number; turn: number }
  /** The last piece lands here, with its open side toward us. So this place on the floor stays free. */
  late: { x: number; z: number; turn: number }
  /** How far the boxes can roll to each side. On a phone, the edges of the screen stop them. */
  side: number
  isWalled: boolean
  /** Where the camera is. */
  turn: number
  high: number
  far: number
}

export const LAYOUTS: Record<'tall' | 'wide', Layout> = {
  tall: { hero: { x: -0.5, z: 0.7, turn: 0.12 }, late: { x: 1.15, z: 1.05, turn: -0.75 }, side: 2.3, isWalled: true, turn: 14, high: 12, far: 18 },
  wide: { hero: { x: -0.45, z: 0.9, turn: 0.12 }, late: { x: 1.25, z: 1.25, turn: -0.75 }, side: 3.7, isWalled: false, turn: 14, high: 12, far: 20 },
}

/** Where the middle of a box is, and how it's turned. */
export type Pose = [x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number]

/** The way of each box, one pose for every frame. */
export function falls(name: keyof typeof LAYOUTS): Pose[][] {
  const bytes = Uint8Array.from(atob(FALLS[name]), (c) => c.charCodeAt(0)), view = new DataView(bytes.buffer)
  let at = 0
  const next = () => view.getInt16((at += 2) - 2, true)
  return Array.from({ length: next() }, () => {
    const now = [0, 0, 0, 0, 0, 0]
    return Array.from({ length: next() }, () => {
      now.forEach((value, i) => { now[i] = value + next() })
      const [x, y, z, qx, qy, qz] = now.map((value, i) => value / (i < 3 ? 1500 : 16000)) as [number, number, number, number, number, number]
      return [x, y, z, qx, qy, qz, Math.sqrt(Math.max(0, 1 - qx * qx - qy * qy - qz * qz))]
    })
  })
}

/** The pose at a moment in between two frames. */
export function poseAt(way: Pose[], seconds: number): Pose {
  const at = Math.min(way.length - 1, Math.max(0, seconds * FRAMES)), i = Math.floor(at), a = way[i]!, b = way[Math.min(way.length - 1, i + 1)]!, p = at - i
  // The same turn can be written in two ways. Take the one that's closer.
  const flip = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1
  const mix = a.map((value, j) => value + (b[j]! * (j < 3 ? 1 : flip) - value) * p) as Pose, long = Math.hypot(mix[3], mix[4], mix[5], mix[6]) || 1
  return mix.map((value, j) => (j < 3 ? value : value / long)) as Pose
}
