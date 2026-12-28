import * as THREE from 'three'
import { clamp, overshoot } from '../ease.ts'
import { BOX, CARDBOARD, Cartons, TAPES } from './carton.ts'
import { dice, grid, shapeFrom } from './paper.ts'

// A soft, chunky vine. The slide decides from the real numbers how high it has to be, and it ends exactly there.

const RINGS = 150, SIDES = 12
const STEM = '#2fb863', LEAVES = ['#3ccb74', '#2fbd66', '#58d98a']
/** Anything lower than this is a sprout with two leaves. */
const SPROUT = 0.75

interface Bud { at: number; side: 1 | -1; size: number; turn: number; isParcel: boolean }

/** The way the stem goes, one point for every ring. */
function way(length: number, sway: number, isSprout: boolean): THREE.Vector3[] {
  const points: THREE.Vector3[] = [], step = length / (RINGS - 1), curl = isSprout ? 0 : Math.min(0.95, 0.35 + length * 0.22)
  let x = 0, y = 0
  for (let i = 0; i < RINGS; i++) {
    const s = i * step, left = length - s
    points.push(new THREE.Vector3(x, y, Math.sin(s * 1.3) * 0.1 * Math.min(1, s)))
    // It sways on the way up, and the young end rolls in.
    const lean = Math.sin(s * 1.9 + 0.4) * sway * Math.min(1, s * 1.6) + (left < curl ? (1 - left / curl) ** 1.9 * 5.6 : 0)
    x += Math.sin(lean) * step
    y += Math.cos(lean) * step
  }
  return points
}

export class Vine extends THREE.Group {
  private readonly sway: number
  private readonly isSprout: boolean
  private length: number
  private buds: Bud[] = []
  private readonly stem: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly leaves: THREE.InstancedMesh
  private readonly stalks: THREE.InstancedMesh
  private readonly parcels: Cartons

  constructor(high: number) {
    super()
    const isSprout = high < SPROUT, wanted = isSprout ? SPROUT : high
    this.isSprout = isSprout
    this.sway = isSprout ? 0.12 : 0.5
    this.length = wanted
    const geometry = new THREE.BufferGeometry(), points = RINGS * (SIDES + 1)
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(points * 3), 3))
    geometry.setIndex(grid(RINGS, SIDES + 1, 0, true))
    this.stem = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: STEM, roughness: 0.85, emissive: STEM, emissiveIntensity: 0.16 }))
    const most = Math.ceil(wanted * 6) + 4
    // Light shines through leaves a little.
    this.leaves = new THREE.InstancedMesh(leaf(), new THREE.MeshStandardMaterial({ roughness: 0.8, emissive: STEM, emissiveIntensity: 0.16 }), most)
    this.stalks = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.014, 0.2, 4, 8).translate(0, -0.1, 0), new THREE.MeshStandardMaterial({ color: STEM, roughness: 0.85 }), most)
    for (let i = 0; i < most; i++) this.leaves.setColorAt(i, new THREE.Color(LEAVES[i % LEAVES.length]!))
    for (const mesh of [this.stem, this.leaves, this.stalks]) {
      mesh.castShadow = mesh.receiveShadow = true
      mesh.frustumCulled = false
    }
    this.parcels = new Cartons(isSprout ? 0 : most, [TAPES.orange, TAPES.blue, TAPES.pink])
    this.add(this.stem, this.leaves, this.stalks, this.parcels)

    // Neither the stem nor its leaves go straight up. So try how high it gets, and correct the length until it fits.
    for (let i = 0; i < 9; i++) {
      this.buds = isSprout ? [{ at: this.length * 0.5, side: 1, size: 0.95, turn: 0, isParcel: false }, { at: this.length * 0.5, side: -1, size: 0.86, turn: 0.4, isParcel: false }] : budsFor(this.length)
      this.pose(1)
      this.length *= clamp(wanted / this.top(), 0.5, 1.5)
    }
    this.pose(1)
    this.scale.setScalar(high / this.top())
  }

  /** `grown` goes from 0 to 1. */
  pose(grown: number): void {
    this.visible = grown > 0.002
    // The stem of a sprout ends where its two leaves begin, and they go on growing.
    const long = this.length * Math.max(0.0001, grown), stem = this.isSprout ? Math.min(long, this.length * 0.54) : long, points = way(stem, this.sway, this.isSprout)
    this.bend(points, stem)
    const helper = new THREE.Object3D()
    let leaf = 0, parcel = 0
    for (const { at, side, size, turn, isParcel } of this.buds) {
      const i = clamp(Math.round((at / stem) * (RINGS - 1)), 0, RINGS - 1), p = points[i]!
      const next = points[Math.min(RINGS - 1, i + 1)]!, before = points[Math.max(0, i - 1)]!, lean = Math.atan2(next.x - before.x, next.y - before.y)
      const open = at > long ? 0.0001 : Math.max(0.0001, overshoot(clamp((long - at) / 0.55), 2.2) * size)
      if (isParcel) {
        helper.position.set(p.x + side * 0.07, p.y - 0.02, p.z + 0.06)
        helper.rotation.set(0.12, 0, side)
        helper.scale.setScalar(open)
        helper.updateMatrix()
        this.stalks.setMatrixAt(parcel, helper.matrix)
        // It hangs from the end of its stalk by the middle of its top.
        const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.35 + turn, side * 0.14)), small = 0.24 * open
        const spot = new THREE.Vector3(0, -0.21 * open, 0).applyEuler(helper.rotation).add(helper.position)
          .add(new THREE.Vector3(0, -BOX.high * small, 0).applyQuaternion(tilt))
        this.parcels.put(parcel++, { x: spot.x, y: spot.y + 0.02 * open, z: spot.z, turn: tilt, wide: small, high: small, deep: small })
      } else {
        // It begins at the side of the stem. In the middle of it, the stem would cover half of the leaf.
        helper.position.set(p.x + side * 0.7 * this.thick(at, stem), p.y, p.z + 0.01)
        helper.rotation.set(0.35, side * -0.25, -lean * 0.5 - side * (1 + turn * 0.4), 'YXZ')
        helper.scale.setScalar(open)
        helper.updateMatrix()
        this.leaves.setMatrixAt(leaf++, helper.matrix)
      }
    }
    this.leaves.count = leaf
    this.stalks.count = parcel
    this.parcels.show(parcel)
    this.leaves.instanceMatrix.needsUpdate = this.stalks.instanceMatrix.needsUpdate = true
  }

  /** Enough points all over it to know where it is on the screen. */
  outline(): THREE.Vector3[] {
    const stem = this.stem.geometry.attributes.position!, leaf = this.leaves.geometry.attributes.position!, matrix = new THREE.Matrix4(), points: THREE.Vector3[] = []
    for (let i = 0; i < stem.count; i += 3) points.push(new THREE.Vector3().fromBufferAttribute(stem, i))
    for (let i = 0; i < this.leaves.count; i++) {
      this.leaves.getMatrixAt(i, matrix)
      for (let j = 0; j < leaf.count; j += 5) points.push(new THREE.Vector3().fromBufferAttribute(leaf, j).applyMatrix4(matrix))
    }
    points.push(...this.parcels.corners())
    this.updateWorldMatrix(true, false)
    return points.map((point) => point.applyMatrix4(this.matrixWorld))
  }

  /** How thick the stem is at this point, when it's this long: more above the ground, and less at the young end. */
  private thick(at: number, long: number): number {
    const full = this.isSprout ? 0.062 : 0.08 + 0.035 * Math.min(1, this.length / 3)
    return full * clamp(0.36 + (long - at) * 0.75) * (1 + 0.5 * Math.exp(-at * 9))
  }

  /** Wraps the stem around its points. */
  private bend(points: THREE.Vector3[], long: number): void {
    const { position, normal } = this.stem.geometry.attributes, along = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), out = new THREE.Vector3()
    points.forEach((p, i) => {
      along.subVectors(points[Math.min(RINGS - 1, i + 1)]!, points[Math.max(0, i - 1)]!).normalize()
      side.crossVectors(along, up.set(0, 0, 1)).normalize()
      up.crossVectors(side, along).normalize()
      const s = (i / (RINGS - 1)) * long, end = Math.sqrt(clamp((long - s) / 0.05))
      const r = Math.max(0.0005, this.thick(s, long) * end)
      for (let j = 0; j <= SIDES; j++) {
        const a = (j / SIDES) * Math.PI * 2, k = i * (SIDES + 1) + j
        out.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a))
        normal!.setXYZ(k, out.x, out.y, out.z)
        position!.setXYZ(k, p.x + out.x * r, p.y + out.y * r, p.z + out.z * r)
      }
    })
    position!.needsUpdate = normal!.needsUpdate = true
  }

  /** The highest point of all, leaves included. */
  private top(): number {
    const stem = this.stem.geometry.attributes.position!, leaf = this.leaves.geometry.attributes.position!
    const matrix = new THREE.Matrix4(), point = new THREE.Vector3()
    let top = 0
    for (let i = 0; i < stem.count; i += 3) top = Math.max(top, stem.getY(i))
    for (let i = 0; i < this.leaves.count; i++) {
      this.leaves.getMatrixAt(i, matrix)
      for (let j = 0; j < leaf.count; j += 3) top = Math.max(top, point.fromBufferAttribute(leaf, j).applyMatrix4(matrix).y)
    }
    return top
  }
}

/** Leaves on both sides, and a parcel for every third one. */
function budsFor(length: number): Bud[] {
  const random = dice(17), buds: Bud[] = [], size = 1.1 + 0.3 * Math.min(1, length / 2.4)
  // None on the young end, so everybody can see it roll in.
  for (let at = 0.3; at < length - 0.8; at += 0.43 + random() * 0.04) {
    const i = buds.length
    buds.push({ at, side: i % 2 ? 1 : -1, size: size * (0.88 + random() * 0.24), turn: (random() - 0.5) * 0.5, isParcel: i % 3 === 2 })
  }
  // On a short vine, a second leaf would only hide the tip.
  return buds.length === 2 ? buds.slice(0, 1) : buds
}

/** A soft leaf with a fold in the middle and a short stalk. */
function leaf(): THREE.BufferGeometry {
  const long = 18, across = 14, at: number[] = []
  // Two sides that meet at the edge, like a flat pillow.
  for (const face of [1, -1]) for (let i = 0; i <= long; i++) for (let j = 0; j <= across; j++) {
    // The rows stand closer together at both ends, where it bends the most.
    const u = 0.5 - 0.5 * Math.cos((i / long) * Math.PI), v = -Math.cos((j / across) * Math.PI)
    const wide = 0.165 * Math.sin(Math.PI * clamp((u - 0.07) / 0.93) ** 0.74) ** 0.62 + 0.012 * (1 - u)
    const puff = 0.042 * Math.sqrt(Math.max(0, 1 - v * v)) * Math.sin(Math.PI * clamp(u, 0.01, 0.99)) ** 0.5
    const fold = face > 0 ? -0.02 * Math.exp(-v * v * 30) * Math.sin(Math.PI * u) : 0
    at.push(v * wide, u * 0.46, face * puff + fold - 0.13 * u * u + 0.03 * v * v)
  }
  const sheet = (long + 1) * (across + 1)
  return shapeFrom(at, [...grid(long + 1, across + 1), ...grid(long + 1, across + 1, sheet, true)])
}

/** The hole the vine makes: cardboard points that bend up and outward. */
export class Hole extends THREE.Group {
  private readonly points: { point: THREE.Object3D; open: number }[] = []

  constructor(radius = 0.17) {
    super()
    const random = dice(9), count = 9, board = new THREE.MeshStandardMaterial({ color: CARDBOARD, roughness: 0.95 })
    const dark = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.02, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4a2f18', roughness: 1, polygonOffset: true, polygonOffsetFactor: -4 }))
    dark.position.y = 0.007
    this.add(dark)
    for (let i = 0; i < count; i++) {
      const turn = (i / count) * Math.PI * 2 + random() * 0.2, wide = ((radius * Math.PI * 2) / count) * 0.54
      const shape = new THREE.Shape()
      shape.moveTo(-wide, 0)
      shape.lineTo(wide, 0)
      shape.lineTo((random() - 0.5) * 0.03, radius * (0.75 + random() * 0.4))
      shape.closePath()
      const point = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: false }), board), hinge = new THREE.Group()
      point.castShadow = point.receiveShadow = true
      hinge.position.set(Math.sin(turn) * radius, 0, Math.cos(turn) * radius)
      hinge.rotation.y = turn
      hinge.add(point)
      this.add(hinge)
      this.points.push({ point, open: 0.5 + random() * 0.45 })
    }
  }

  /** `part` goes from 0 (closed) to 1 (wide open). */
  pose(part: number): void {
    this.visible = part > 0
    for (const { point, open } of this.points) point.rotation.x = -Math.PI / 2 + (open + Math.PI / 2) * part
  }
}
