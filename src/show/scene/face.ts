import * as THREE from 'three'
import { BOX } from './carton.ts'
import { INK } from './paper.ts'
import { LIVE } from './stage.ts'

// The box's face: two glossy eyes, eyebrows made of tape, and a slot for a mouth. It never smiles. A smile on a
// cardboard box belongs to somebody else.

/** Where the parts of a face are. Eyes can be squeezed together, so a cut never goes through one. */
export interface Features {
  eyes: number[]
  size?: number
  /** How wide the eyes are, compared to normal. */
  narrow?: number
  y?: number
  mouth?: number
  /** How far the face is in front of the middle of the box. */
  front?: number
  /** True if it's on the left end of the box instead of the long side. */
  isEnd?: boolean
}

export interface Mood {
  /** How far each eyebrow is turned, in degrees, and how far up it is. */
  turn?: [number, number]
  lift?: [number, number]
  look?: [number, number]
  /** 1 is open, 0 is closed. */
  open?: number
  /** How wide the mouth is, compared to normal. */
  mouth?: number
}

export class Face extends THREE.Group {
  private readonly sides: { eye: THREE.Mesh; spark: THREE.Mesh; brow: THREE.Mesh; x: number }[]
  private readonly size: number
  private readonly narrow: number
  private readonly y: number
  private readonly front: number
  private readonly slot: THREE.Mesh | null = null

  constructor(tape: string, { eyes, size = 1.15, narrow = 1, y = 0.52, mouth = 0.3, front = BOX.deep / 2, isEnd = false }: Features, planes: THREE.Plane[] = []) {
    super()
    this.size = size
    this.narrow = narrow
    this.y = y
    this.front = front
    if (isEnd) this.rotation.y = -Math.PI / 2
    const clip = planes.length ? { clippingPlanes: planes, clipShadows: true } : {}
    const black = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.5, ...clip })
    const white = new THREE.MeshBasicMaterial({ color: '#ffffff', ...clip })
    const strip = new THREE.MeshStandardMaterial({ color: tape, roughness: 0.55, side: THREE.DoubleSide, ...clip })
    const ball = new THREE.SphereGeometry(1, 36, 24), torn = tornStrip(0.2 * size * Math.min(1, narrow * 1.15), 0.068 * size)
    this.sides = eyes.map((x) => ({ x, eye: new THREE.Mesh(ball, black), spark: new THREE.Mesh(ball, white), brow: new THREE.Mesh(torn, strip) }))
    for (const side of this.sides) for (const one of [side.eye, side.spark, side.brow]) {
      one.layers.set(LIVE)
      one.receiveShadow = one === side.brow
      this.add(one)
    }
    if (mouth) {
      this.slot = new THREE.Mesh(roundedSlot(mouth, 0.03), new THREE.MeshStandardMaterial({ color: '#3b2412', roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, ...clip }))
      this.slot.position.set(0, this.mouthAt, front + 0.003)
      this.add(this.slot)
    }
    this.pose({})
  }

  get mouthAt(): number { return this.y - 0.215 * this.size }

  pose({ turn = [0, 0], lift = [0, 0], look = [0, 0], open = 1, mouth = 1 }: Mood): void {
    this.slot?.scale.setX(mouth)
    const { size, narrow, y, front } = this, [lookX, lookY] = look, high = Math.max(0.06, open)
    this.sides.forEach(({ eye, spark, brow, x }, i) => {
      const side = this.sides.length === 1 ? 0 : i, dx = lookX * 0.03 * narrow, dy = lookY * 0.03
      eye.scale.set(0.066 * size * narrow, 0.092 * size * high, 0.034)
      eye.position.set(x + dx, y + dy, front + 0.004)
      spark.visible = open > 0.4
      spark.scale.set(0.019 * size * narrow, 0.023 * size * high, 0.008)
      spark.position.set(x + dx * 1.35 - 0.018 * size * narrow, y + dy * 1.35 + 0.038 * size * high, front + 0.033)
      brow.position.set(x + dx * 0.4, y + 0.175 * size + lift[side]! * 0.05 + dy * 0.3 - (1 - high) * 0.02, front + 0.006)
      brow.rotation.z = THREE.MathUtils.degToRad(turn[side]!)
    })
  }
}

function roundedSlot(width: number, high: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape(), r = high / 2, w = width / 2 - r
  shape.moveTo(-w, -r)
  shape.lineTo(w, -r)
  shape.absarc(w, 0, r, -Math.PI / 2, Math.PI / 2, false)
  shape.lineTo(-w, r)
  shape.absarc(-w, 0, r, Math.PI / 2, Math.PI * 1.5, false)
  return new THREE.ShapeGeometry(shape, 12)
}

/** A short piece of tape, torn off at both ends. */
function tornStrip(width: number, high: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape(), teeth = 3, w = width / 2, h = high / 2, step = high / teeth, deep = Math.min(0.012, w / 3)
  shape.moveTo(-w, -h)
  shape.lineTo(w, -h)
  for (let i = 0; i < teeth; i++) { shape.lineTo(w - deep, step * (i + 0.5) - h); shape.lineTo(w, step * (i + 1) - h) }
  shape.lineTo(-w, h)
  for (let i = teeth - 1; i >= 0; i--) { shape.lineTo(-w + deep, step * (i + 0.5) - h); shape.lineTo(-w, step * i - h) }
  return new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: false })
}
