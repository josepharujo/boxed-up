import * as THREE from 'three'
import { between } from '../ease.ts'
import { dice, grid, shapeFrom } from './paper.ts'

// Packing peanuts: soft, bright and no use to anybody.

export interface Place { x: number; y: number; z: number; rx: number; ry: number; rz: number; size: number }

export class Peanuts extends THREE.InstancedMesh {
  private readonly helper = new THREE.Object3D()

  /** `glow` makes up for the shade inside a box. Foam lets light through. */
  constructor(count: number, colors: string[], glow = 1) {
    // Normally the far side casts the shadow, and that leaves a bright line where something round touches the floor.
    super(peanut(), new THREE.MeshStandardMaterial({ roughness: 0.8, shadowSide: THREE.FrontSide }), count)
    const random = dice(5)
    for (let i = 0; i < count; i++) this.setColorAt(i, new THREE.Color(colors[Math.floor(random() * colors.length)]!).multiplyScalar(glow))
    this.castShadow = this.receiveShadow = true
    this.frustumCulled = false
  }

  put(i: number, { x, y, z, rx, ry, rz, size }: Place): void {
    const { helper } = this
    helper.position.set(x, y, z)
    helper.rotation.set(rx, ry, rz)
    helper.scale.setScalar(Math.max(0.0001, size))
    helper.updateMatrix()
    this.setMatrixAt(i, helper.matrix)
    this.instanceMatrix.needsUpdate = true
  }
}

/** One peanut: a bent sausage with soft bulges. */
function peanut(): THREE.BufferGeometry {
  const long = 28, around = 18, at: number[] = []
  for (let i = 0; i <= long; i++) {
    const u = i / long, angle = (u - 0.5) * 2.3, cap = Math.sqrt(Math.max(0, 1 - Math.abs(u * 2 - 1) ** 5))
    const fat = (0.05 + 0.007 * Math.cos(u * Math.PI * 4)) * cap, cx = Math.sin(angle) * 0.082, cy = (Math.cos(angle) - 0.75) * 0.082
    for (let j = 0; j <= around; j++) {
      const turn = (j / around) * Math.PI * 2, out = Math.cos(turn) * fat
      at.push(cx + Math.sin(angle) * out, cy + Math.cos(angle) * out, Math.sin(turn) * fat * 0.92)
    }
  }
  const shape = shapeFrom(at, grid(long + 1, around + 1)), normal = shape.attributes.normal!, sum = new THREE.Vector3(), other = new THREE.Vector3()
  // It's rolled up from a sheet. The light has to be the same on both sides of the seam.
  for (let i = 0; i <= long; i++) {
    const a = i * (around + 1), b = a + around
    sum.fromBufferAttribute(normal, a).add(other.fromBufferAttribute(normal, b)).normalize()
    for (const k of [a, b]) normal.setXYZ(k, sum.x, sum.y, sum.z)
  }
  return shape
}

/** Three balls in a row are about as large as a peanut, and easier to stack. */
const BALLS = [new THREE.Vector3(-0.052, 0.002, 0), new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(0.052, 0.002, 0)], BALL = 0.049

/** A heap in a box, from the closed end at `x[0]` to the open one at `x[1]`. `deep` is how far it is from the front wall to
 * the back one, `floor` is where the bottom is, and `top` is how high they lie at the closed end. */
export function heap(...box: Parameters<typeof pour>): readonly Place[] {
  // Pouring takes a slow phone a moment. The start page does it ahead of time, and then the show has it already.
  const key = box.join()
  if (!poured.has(key)) poured.set(key, pour(...box))
  return poured.get(key)!
}
const poured = new Map<string, Place[]>()

function pour(x: [number, number], floor: number, top: number, deep: number): Place[] {
  const random = dice(3), some = (much: number) => (random() - 0.5) * much, all: Place[] = [], lying: THREE.Vector3[] = [], near = (BALL * 2) ** 2, turn = new THREE.Euler()
  /** Lets one fall there: down to the floor, or onto the others. Null if a wall is in the way. */
  const drop = (one: Omit<Place, 'y'>) => {
    const balls = BALLS.map((ball) => ball.clone().applyEuler(turn.set(one.rx, one.ry, one.rz)).add(new THREE.Vector3(one.x, 0, one.z)))
    if (balls.some((ball) => ball.x < x[0] + BALL || ball.x > x[1] - 0.02 || Math.abs(ball.z) > deep / 2 - BALL)) return null
    const y = balls.reduce((most, ball) => lying.reduce((least, { x, y, z }) => {
      const far = (x - ball.x) ** 2 + (z - ball.z) ** 2
      return far < near ? Math.max(least, y + Math.sqrt(near - far) - ball.y) : least
    }, Math.max(most, floor + BALL - ball.y)), -Infinity)
    return { place: { ...one, y }, balls }
  }
  for (let misses = 0; misses < 50 && all.length < 90; misses++) {
    let best = drop({ x: between(x[0], x[1], random()), z: some(deep), rx: random() * 6.3, ry: random() * 6.3, rz: some(1), size: 0.97 + random() * 0.12 })
    // It rolls and turns until it doesn't get any lower.
    for (let i = 0; best && i < 36; i++) {
      const { place: { y, ...at } } = best, next = drop({ ...at, x: at.x + some(0.07), z: at.z + some(0.07), rx: at.rx + some(1), ry: at.ry + some(1), rz: at.rz + some(0.5) })
      if (next && next.place.y < y) best = next
    }
    // The heap gets lower toward the open end.
    if (!best || best.place.y > between(top, floor + (top - floor) * 0.34, (best.place.x - x[0]) / (x[1] - x[0]))) continue
    for (const ball of best.balls) lying.push(ball.setY(ball.y + best.place.y))
    all.push(best.place)
    misses = 0
  }
  return all
}
