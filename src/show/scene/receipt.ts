import * as THREE from 'three'
import { drawing, grid, INK } from './paper.ts'

// The receipt that comes out of the box's mouth. What was printed last is on top, right below the mouth, like in a real
// printer. Everything on it is a real number.

/** One line on the paper. A `note` stands alone in the middle, and the `total` has a rule under it. */
export interface Line { left: string; right?: string; kind?: 'note' | 'refunds' | 'total' }

const WIDE = 768, SIDE = 60, ROW = 96, HEAD = 64, END = 120
const FONT = (size: number) => `500 ${size}px "DM Mono"`

const rowsOf = (lines: Line[]) => lines.map(({ kind }) => (kind === 'total' ? ROW + 40 : ROW))
const heightOf = (lines: Line[]) => HEAD + rowsOf(lines).reduce((a, b) => a + b, 0) + END
/** How long a receipt with these lines is. */
export const lengthOf = (lines: Line[], wide: number): number => (heightOf(lines) / WIDE) * wide

export class Receipt extends THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  /** How long the whole paper is. */
  readonly long: number
  /** How much paper is out when each line has just been printed, the first one first. */
  readonly stops: number[] = []
  private readonly wide: number
  private readonly front: number
  private readonly slot: number

  /** `front` and `slot` say where the mouth is: how far to the front, and how high up. */
  constructor(lines: Line[], wide: number, front: number, slot: number) {
    const rows = rowsOf(lines), high = heightOf(lines)
    const geometry = new THREE.BufferGeometry(), count = (STEPS + 1) * ACROSS
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
    // They are worked out later. But without them, the wrong program would be made ready.
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    geometry.setIndex(grid(STEPS + 1, ACROSS, 0, true))
    const map = print(lines, rows, high)
    super(geometry, new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.3, roughness: 0.95, side: THREE.DoubleSide }))
    this.long = lengthOf(lines, wide)
    let out = END
    // A little more, so the line that was printed last can be read.
    for (const row of rows) this.stops.push(((out += row) / WIDE) * wide + 0.04)
    this.stops[lines.length - 1] = this.long
    this.wide = wide
    this.front = front
    this.slot = slot
    this.castShadow = this.receiveShadow = true
    this.frustumCulled = false
  }

  /** `out` is how much paper has come out so far. `t` lets it sway a little. */
  pose(out: number, t = 0): void {
    const { wide, long, front, slot, geometry } = this, at = geometry.attributes.position!, uv = geometry.attributes.uv!
    this.visible = out > 0.01
    const length = Math.min(long, Math.max(0.002, out)) + INSIDE, tooth = (wide / (ACROSS - 1)) * 0.9
    for (let i = 0; i <= STEPS; i++) for (let j = 0; j < ACROSS; j++) {
      // The end is torn off in a zigzag.
      const cut = j % 2 ? tooth : 0, s = Math.max(0, Math.min((i / STEPS) * length, length - cut)), k = i * ACROSS + j
      const { y, z } = hang(s, length, t)
      at.setXYZ(k, (j / (ACROSS - 1) - 0.5) * wide * (1 + 0.05 * Math.min(1, s / 2)), slot + y, front + z)
      uv.setXY(k, j / (ACROSS - 1), Math.max(0, (length - s) / long))
    }
    at.needsUpdate = uv.needsUpdate = true
    geometry.computeVertexNormals()
  }
}

const STEPS = 90, ACROSS = 13, INSIDE = 0.12, BEND = 0.05

/** The way the paper goes: out of the slot, over the lip and straight down, and its end rolls toward us a little. */
function hang(s: number, length: number, t: number): { y: number; z: number } {
  const turn = (Math.PI / 2) * BEND
  if (s < INSIDE) return { y: 0, z: s - INSIDE + 0.02 }
  if (s < INSIDE + turn) {
    const a = (s - INSIDE) / BEND
    return { y: -(1 - Math.cos(a)) * BEND, z: 0.02 + Math.sin(a) * BEND }
  }
  const down = s - INSIDE - turn, curl = Math.max(0, 1 - (length - s) / 0.34) ** 2
  return { y: -BEND - down + curl * 0.07, z: 0.02 + BEND + Math.sin(down * 2.1 + t) * 0.012 + curl * 0.11 }
}

function print(lines: Line[], rows: number[], high: number): THREE.CanvasTexture {
  return drawing(WIDE, high, (pen) => {
    pen.fillStyle = '#fffefa'
    pen.fillRect(0, 0, WIDE, high)
    pen.fillStyle = INK
    pen.textBaseline = 'middle'
    const room = WIDE - SIDE * 2
    let y = high - END
    lines.forEach(({ left, right, kind }, i) => {
      y -= rows[i]!
      const middle = y + ROW / 2, text = right === undefined ? left : `${left}  ${right}`
      pen.font = FONT(100)
      // Long amounts get smaller letters, so they never run into each other.
      pen.font = FONT(Math.min(kind === 'note' ? 46 : 62, Math.floor((100 * room) / pen.measureText(text).width)))
      if (right === undefined) {
        pen.textAlign = 'center'
        pen.fillText(left, WIDE / 2, middle)
        return
      }
      pen.textAlign = 'left'
      pen.fillText(left, SIDE, middle)
      pen.textAlign = 'right'
      pen.fillText(right, WIDE - SIDE, middle)
      if (kind === 'total') pen.fillRect(SIDE, middle + 58, room, 6)
    })
  })
}
