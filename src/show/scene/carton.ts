import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Face, type Features } from './face.ts'
import { cardboard, dice, grid, shapeFrom, shippingLabel, thisWayUp, waves } from './paper.ts'

// Cardboard boxes. One can be cut anywhere, and the cut is exact: 0.45 leaves 45% of its width.

export const BOX = { wide: 1.3, high: 0.94, deep: 1.02, round: 0.07, wall: 0.058 }
const { wide: W, high: H, deep: D, round: R, wall: T } = BOX
/** How far one can see in between the two sheets of a wall. */
const RIM = 0.05
const TAPE = { wide: 0.25, down: 0.14 }

export const CARDBOARD = '#f6bd7c'
const INSIDE = '#e8ae70'
export const TAPES = { orange: '#ff5a1f', pink: '#ff4f9a', yellow: '#ffcf33', blue: '#3f7bff' }

type Own = <M extends THREE.Material>(material: M, planes: THREE.Plane[]) => M

let made: ReturnType<typeof make> | null = null
/** What all boxes share. It's made once, when the first box needs it, and no slide may throw it away. */
const parts = () => (made ??= shared(make()))
function shared<T extends Record<string, THREE.Material | THREE.BufferGeometry | THREE.Texture>>(all: T): T {
  for (const one of Object.values(all)) for (const thing of [one, (one as THREE.MeshStandardMaterial).map]) if (thing) thing.userData.isShared = true
  return all
}
function make() {
  const paper = cardboard()
  return {
    paper,
    // Its shadow is made by the sides that face the light. The others touch the floor, and light would leak in there.
    board: new THREE.MeshStandardMaterial({ color: CARDBOARD, map: paper, bumpMap: paper, bumpScale: 0.6, roughness: 0.92, shadowSide: THREE.FrontSide }),
    inside: new THREE.MeshStandardMaterial({ color: INSIDE, map: paper, roughness: 0.96, side: THREE.BackSide }),
    rimBoard: new THREE.MeshStandardMaterial({ map: paper, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
    ends: new THREE.MeshStandardMaterial({ map: waves(9), roughness: 0.95 }),
    tape: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
    label: sheet(shippingLabel(), 0.75),
    print: sheet(thisWayUp(), 0.95),
    body: wrapped(new RoundedBoxGeometry(W, H, D, 4, R).translate(0, H / 2, 0)),
    hollow: wrapped(new RoundedBoxGeometry(W - T * 2, H - T * 2, D - T * 2, 3, R - T).translate(0, H / 2, 0)),
    rim: rim(),
    strip: tapeStrip(),
    flaps: mergeGeometries([flapEnds(1), flapEnds(-1)]),
    labelSheet: new THREE.PlaneGeometry(0.56, 0.37).rotateZ(-0.025).translate(-0.27, 0.36, D / 2 + 0.003),
    printSheet: new THREE.PlaneGeometry(0.26, 0.26).translate(0.42, 0.3, D / 2 + 0.003),
  }
}

const sheet = (map: THREE.Texture, roughness: number) =>
  new THREE.MeshStandardMaterial({ map, transparent: true, roughness, polygonOffset: true, polygonOffsetFactor: -2 })

export interface CartonLook {
  tape?: string
  /** With a face, there's no room for the label. */
  face?: Features
}

/** One box, or a part of one: `from` and `to` go from 0 (its left end) to 1 (its right end). */
export class Carton extends THREE.Group {
  readonly face: Face | null = null
  private readonly cuts: { plane: THREE.Plane; side: 1 | -1; x: number }[] = []

  constructor({ tape = TAPES.orange, face }: CartonLook, from = 0, to = 1) {
    super()
    const { board, inside, rimBoard, ends, label, print, body, hollow, rim, strip, labelSheet, printSheet, tape: shiny } = parts()
    const left = W * (from - 0.5), right = W * (to - 0.5), isCut = from > 0 || to < 1
    const cut = (inset: number) => [
      ...(from > 0 ? [this.cut(1, left + inset)] : []),
      ...(to < 1 ? [this.cut(-1, right - inset)] : []),
    ]
    // The walls end a little earlier, where the open edge takes over. A slice is too thin for that.
    const isThin = W * (to - from) < R + RIM, short = cut(isThin ? 0 : RIM), exact = cut(0)
    const own: Own = (material, planes) => (isCut ? Object.assign(material.clone(), { clippingPlanes: planes, clipShadows: true }) : material)
    const place = (geometry: THREE.BufferGeometry, material: THREE.Material, casts = false) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = casts
      mesh.receiveShadow = true
      this.add(mesh)
      return mesh
    }

    place(body, own(board, short), true)
    if (isCut) place(hollow, own(inside, short), true)
    for (const [on, x, turn] of [[from > 0, left, Math.PI], [to < 1, right, 0]] as const) if (on && !isThin) {
      const edge = place(rim, rimBoard, true)
      edge.position.set(x, H / 2, 0)
      edge.rotation.y = turn
    }
    if (from === 0) place(flapEnds(-1), ends)
    if (to === 1) place(flapEnds(1), ends)
    place(strip, own(Object.assign(shiny.clone(), { color: new THREE.Color(tape), side: isCut ? THREE.DoubleSide : THREE.FrontSide }), exact))
    if (face) this.add(this.face = new Face(tape, face, exact))
    else {
      place(labelSheet, own(label, exact))
      place(printSheet, own(print, exact))
    }
  }

  private cut(side: 1 | -1, x: number): THREE.Plane {
    const plane = new THREE.Plane()
    this.cuts.push({ plane, side, x })
    return plane
  }

  /** A cut moves along with its box. */
  override updateMatrixWorld(force?: boolean): void {
    super.updateMatrixWorld(force)
    for (const { plane, side, x } of this.cuts) {
      plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(side, 0, 0), new THREE.Vector3(x, 0, 0)).applyMatrix4(this.matrixWorld)
    }
  }
}

export interface Spot { x: number; y: number; z: number; turn?: THREE.Quaternion; wide?: number; high?: number; deep?: number }

/** Any number of whole boxes, drawn in one go. Each has its own size and its own tape. */
export class Cartons extends THREE.Group {
  private readonly meshes: THREE.InstancedMesh[]
  private readonly helper = new THREE.Object3D()

  constructor(count: number, tapes: string[]) {
    super()
    const { board, ends, label, print, body, strip, flaps, labelSheet, printSheet, tape } = parts(), random = dice(11)
    const colors = [new THREE.Color('#ffffff'), new THREE.Color('#e2bf98')] as const
    this.meshes = ([[body, board], [flaps, ends], [strip, tape], [labelSheet, label], [printSheet, print]] as const)
      .map(([geometry, material]) => new THREE.InstancedMesh(geometry, material, count))
    for (const mesh of this.meshes) {
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      this.add(mesh)
    }
    const [boards, , strips] = this.meshes as [THREE.InstancedMesh, THREE.InstancedMesh, THREE.InstancedMesh]
    boards.castShadow = true
    for (let i = 0; i < count; i++) {
      boards.setColorAt(i, colors[0].clone().lerp(colors[1], random() * 0.5))
      strips.setColorAt(i, new THREE.Color(tapes[i % tapes.length]!))
    }
  }

  /** Where the corners of all the boxes are. */
  corners(): THREE.Vector3[] {
    const matrix = new THREE.Matrix4(), boards = this.meshes[0]!
    return Array.from({ length: boards.count }, (_, i) => {
      boards.getMatrixAt(i, matrix)
      return [-1, 1].flatMap((x) => [0, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3((x * W) / 2, y * H, (z * D) / 2).applyMatrix4(matrix))))
    }).flat()
  }

  /** Shows only the first ones. */
  show(count: number): void { for (const mesh of this.meshes) mesh.count = count }

  put(i: number, { x, y, z, turn, wide = 1, high = 1, deep = 1 }: Spot): void {
    const { helper } = this, least = (size: number) => Math.max(0.0001, size)
    helper.position.set(x, y, z)
    helper.scale.set(least(wide), least(high), least(deep))
    if (turn) helper.quaternion.copy(turn)
    else helper.quaternion.identity()
    helper.updateMatrix()
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(i, helper.matrix)
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}

/** The cut ends of the two long flaps, on one side of a box. */
function flapEnds(side: 1 | -1): THREE.BufferGeometry {
  return mergeGeometries([1, -1].map((half) => new THREE.PlaneGeometry(D / 2 - R * 0.9 - 0.008, T * 0.8)
    .rotateY((side * Math.PI) / 2)
    .translate(side * (W / 2 + 0.0015), H - R - T * 0.25, half * (D / 4 - R * 0.45 + 0.004))))
}

/** Lays the paper around the box, so its fibers have the same size everywhere. */
function wrapped(geometry: THREE.BufferGeometry, scale = 0.62): THREE.BufferGeometry {
  const at = geometry.attributes.position!, normal = geometry.attributes.normal!, uv = new Float32Array(at.count * 2)
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i), nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i))
    const [u, v] = nx > ny && nx > nz ? [z, y - H / 2] : ny > nz ? [x, z] : [x, y - H / 2]
    // The middle of the drawing goes to the middle of each side, so its edge never shows.
    uv.set([u * scale + 0.5, v * scale + 0.5], i * 2)
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geometry
}

/** A point of a wall, seen at the cut: how far along the way around, and how deep below the outside. */
function wallPoint(along: number, deep: number): { y: number; z: number } {
  const flatZ = D - R * 2, flatY = H - R * 2, bend = (Math.PI / 2) * R
  let s = ((along % 1) + 1) % 1 * (2 * (flatZ + flatY) + 4 * bend)
  // Top, front, bottom, back: how long, where it starts, and which way it goes. Then the corner after it.
  const sides = [
    { long: flatZ, z: -flatZ / 2, y: H / 2, dz: 1, dy: 0, corner: [flatZ / 2, flatY / 2, Math.PI / 2] },
    { long: flatY, z: D / 2, y: flatY / 2, dz: 0, dy: -1, corner: [flatZ / 2, -flatY / 2, 0] },
    { long: flatZ, z: flatZ / 2, y: -H / 2, dz: -1, dy: 0, corner: [-flatZ / 2, -flatY / 2, -Math.PI / 2] },
    { long: flatY, z: -D / 2, y: -flatY / 2, dz: 0, dy: 1, corner: [-flatZ / 2, flatY / 2, Math.PI] },
  ] as const
  for (const { long, z, y, dz, dy, corner: [cz, cy, start] } of sides) {
    if (s <= long) return { z: z + dz * s + dy * deep, y: y + dy * s - dz * deep }
    s -= long
    if (s <= bend) return { z: cz + Math.cos(start - s / R) * (R - deep), y: cy + Math.sin(start - s / R) * (R - deep) }
    s -= bend
  }
  return wallPoint(0, deep)
}

/** The fresh cut all the way around: an outer sheet, an inner sheet, and the wave between them. */
function rim(): THREE.BufferGeometry {
  const light = new THREE.Color('#ffdcae'), dark = new THREE.Color('#6b4220'), outside = new THREE.Color(CARDBOARD), inside = new THREE.Color(INSIDE)
  const steps = 920, count = 46, sheet = 0.0115, line = 0.011, at: number[] = [], color: number[] = [], uv: number[] = [], index: number[] = []
  type Depth = (s: number) => number
  const ribbon = (a: Depth, xa: number, b: Depth, xb: number, tone: THREE.Color) => {
    index.push(...grid(steps + 1, 2, at.length / 3))
    for (let i = 0; i <= steps; i++) {
      const s = i / steps, p = wallPoint(s, a(s)), q = wallPoint(s, b(s))
      at.push(xa, p.y, p.z, xb, q.y, q.z)
      color.push(...tone.toArray(), ...tone.toArray())
      // The grain runs the same way as on the wall it belongs to.
      const isTop = Math.abs(p.y) > H / 2 - R * 0.3
      uv.push(xa * 0.62 + 0.5, (isTop ? p.z : p.y) * 0.62 + 0.5, xb * 0.62 + 0.5, (isTop ? q.z : q.y) * 0.62 + 0.5)
    }
  }
  const band = (low: Depth, high: Depth, front: number, back: number, tone: THREE.Color, side: THREE.Color) => {
    ribbon(low, front, high, front, tone)
    ribbon(high, front, high, back, side)
    ribbon(low, back, low, front, side)
  }
  const wave: Depth = (s) => T / 2 + Math.sin(s * count * Math.PI * 2) * (T / 2 - sheet - line * 0.2)
  band(() => sheet, () => 0, 0, -RIM - 0.004, light, outside)
  band(() => T, () => T - sheet, 0, -RIM - 0.004, light, inside)
  band((s) => wave(s) + line / 2, (s) => wave(s) - line / 2, -0.004, -RIM, light, light)
  ribbon(() => T - sheet / 2, -RIM + 0.002, () => sheet / 2, -RIM + 0.002, dark)
  return shapeFrom(at, index, { color: [color, 3], uv: [uv, 2] })
}

/** A strip of tape over the top and a little down both ends, torn off in a zigzag. */
function tapeStrip(): THREE.BufferGeometry {
  const lift = 0.005, r = R + lift, x0 = W / 2 - R, y0 = H - R, path: [x: number, y: number, nx: number, ny: number][] = []
  const corner = (x: number, start: number, i: number) => {
    const a = start - (i / 10) * (Math.PI / 2)
    path.push([x + Math.cos(a) * r, y0 + Math.sin(a) * r, Math.cos(a), Math.sin(a)])
  }
  for (let i = 0; i <= 6; i++) path.push([-W / 2 - lift, y0 - TAPE.down * (1 - i / 6), -1, 0])
  for (let i = 1; i <= 10; i++) corner(-x0, Math.PI, i)
  for (let i = 1; i <= 40; i++) path.push([-x0 + (i / 20) * x0, H + lift, 0, 1])
  for (let i = 1; i <= 10; i++) corner(x0, Math.PI / 2, i)
  for (let i = 1; i <= 6; i++) path.push([W / 2 + lift, y0 - TAPE.down * (i / 6), 1, 0])

  const across = 14, at: number[] = [], normal: number[] = []
  path.forEach(([x, y, nx, ny], i) => {
    const isEnd = i === 0 || i === path.length - 1
    for (let j = 0; j <= across; j++) {
      at.push(x, y + (isEnd && j % 2 ? 0.022 : 0), (j / across - 0.5) * TAPE.wide)
      normal.push(nx, ny, 0)
    }
  })
  return shapeFrom(at, grid(path.length, across + 1), { normal: [normal, 3] })
}
