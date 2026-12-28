import * as THREE from 'three'
import type { Colors, Stage, View } from './stage.ts'

/** What every slide's picture can do. Everything in it depends only on the time, so it can stop or jump anywhere. */
export interface Scene {
  props: THREE.Group
  colors: Colors
  /** Where the floor ends toward us, if it does. */
  edge?: number
  /** Makes the picture fit into its place on the screen. `before` is the place that the slide before had. */
  fit(room: Room, before?: Room): void
  pose(t: number): void
  /** The way out, from 0 to 1. */
  leave?: ((part: number) => void) | undefined
  /** 1 is open, 0 is closed. */
  blink(open: number): void
  /** Where on the screen things are that get a label, once everything has come to rest. `edge` is the edge of the floor. */
  spots?(): Record<string, { x: number; y: number }>
}

/** The place the words leave for the picture, in pixels. Only above `clear`, nothing lies over it at the right edge. */
export interface Room { left: number; top: number; right: number; bottom: number; clear?: number }

export const widthOf = (room: Room) => room.right - room.left
export const heightOf = (room: Room) => room.bottom - room.top

/** The colors of the slides. A shadow is always a deeper shade of the ground, never gray. */
export const COLORS = {
  teal: { ground: '#2ad9c7', shadow: '#08857d' },
  pink: { ground: '#ff9ccb', shadow: '#cf4a86' },
  yellow: { ground: '#ffd338', shadow: '#d08f00' },
  blue: { ground: '#8fd6ff', shadow: '#2c86c9' },
  green: { ground: '#a4e66c', shadow: '#4f9a22' },
  lilac: { ground: '#c4b8ff', shadow: '#7663d6' },
  night: { ground: '#93a5ff', shadow: '#4456cf' },
} satisfies Record<string, Colors>

/** The corners of a box that stands on the floor. */
export function corners(wide: number, high: number, deep: number, x = 0, y = 0, z = 0): THREE.Vector3[] {
  return [-1, 1].flatMap((a) => [0, 1].flatMap((b) => [-1, 1].map((c) => new THREE.Vector3(x + (a * wide) / 2, y + b * high, z + (c * deep) / 2))))
}

/** How far above its place a box starts to fall. That's always outside the window, or it would pop up in the middle of it. */
export function above(stage: Stage, x = 0, y = 0, z = 0): number {
  let high = 5
  while (high < 60 && corners(1.5, 0, 1.5, x, y + high, z).some((corner) => stage.where(corner).y > -10)) high += 0.5
  return high
}

export interface Framing {
  turn: number
  high: number
  far?: number
  /** The largest a box may get: how much of the screen's height one unit may take up. */
  most?: number
  /** Where in its room the picture sits, from 0 (left, top) to 1 (right, bottom). */
  across?: number
  down?: number
  reach?: number
}

/** Finds the view in which all these points are as large as they can be in the room. */
export function frame(stage: Stage, points: THREE.Vector3[], room: Room, { turn, high, far = 11, most = 0.36, across = 0.5, down = 0.5, reach }: Framing): View {
  const middle = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3()), at = middle.toArray()
  const size = new THREE.Box3().setFromPoints(points).getSize(new THREE.Vector3()).length()
  stage.look({ at, turn, high, far, unit: 100, x: 0, y: 0, reach: 1 })
  const seen = new THREE.Box2().setFromPoints(points.map((p) => { const { x, y } = stage.where(p); return new THREE.Vector2(x, y) }))
  const wide = (seen.max.x - seen.min.x) / 100, tall = (seen.max.y - seen.min.y) / 100
  const unit = Math.min(widthOf(room) / wide, heightOf(room) / tall, most * stage.size.height)
  const x = room.left + (widthOf(room) - wide * unit) * across - (seen.min.x / 100) * unit
  const y = room.top + (heightOf(room) - tall * unit) * down - (seen.min.y / 100) * unit
  return { at, turn, high, far, unit, x, y, reach: reach ?? size * 0.75 + 0.6 }
}
