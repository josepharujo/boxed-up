import * as THREE from 'three'
import { rainAt, type PerDayBeats } from '../beats.ts'
import { between, clamp, falling, overshoot, part, slowDown, smooth, speedUp, squash, wobble } from '../ease.ts'
import type { PerDayPicture } from '../words/per-day.ts'
import { BOX, Carton, Cartons, TAPES } from './carton.ts'
import type { Mood } from './face.ts'
import { heap, Peanuts, type Place } from './peanuts.ts'
import { dice } from './paper.ts'
import { falls, LAYOUTS, poseAt, TOWER, type Pose } from './pile.ts'
import { above, COLORS, corners, frame, type Scene } from './scene.ts'
import type { Stage } from './stage.ts'

// Packages per day, drawn to match the real number. The box with the face is always there. Under one package a day, it
// loses the part you didn't order. From one up, it carries all the others.

const { wide: W, high: H, deep: D, wall: T } = BOX
const NUTS = ['#ffffff', '#ffffff', '#ff7fb0', '#ffd23f'], GLOW = 2.2

export function perDayScene(stage: Stage, picture: PerDayPicture, beats: PerDayBeats): Scene {
  return picture.kind === 'cut' ? cutBox(stage, picture.rest, beats)
    : picture.kind === 'slice' ? thinSlice(stage, picture.rest, beats)
    : picture.kind === 'pile' ? avalanche(stage, picture, beats)
    : picture.kind === 'photo' && picture.whole > 1 ? familyPhoto(stage, picture.whole, beats)
    : tower(stage, picture, beats)
}

/** Lets something soft land: it falls, gets flat for a moment, and finds its shape again. */
function land(thing: THREE.Object3D, t: number, at: number, y: number, from: number, much = 0.13): void {
  const flat = squash(t, at, much)
  thing.position.y = y + falling(t, at, 0.32, from)
  thing.scale.set(1 + (1 - flat) * 0.55, flat, 1 + (1 - flat) * 0.55)
}

/** Where the eyes are when the box is cut there. The cut never goes through an eye, and one always stays. */
export function eyesFor(share: number): { left: number[]; right: number[]; narrow: number } {
  const cut = W * (share - 0.5), near = 0.115, away = 0.25
  const clear = (x: number, keep: boolean) => (Math.abs(x - cut) >= near ? x : keep ? cut - near : cut + near)
  if (share < 0.4) return { left: [-W / 2 + (W * share) / 2 + 0.01], right: [clear(away, false)], narrow: Math.min(1, (W * share) / 0.24) }
  const right = clear(away, cut > away)
  return right < cut ? { left: [-away, right], right: [], narrow: 1 } : { left: [clear(-away, true)], right: [right], narrow: 1 }
}

function cutBox(stage: Stage, share: number, { lands: [landing = 0], leaves }: PerDayBeats): Scene {
  const { step, go, gone } = leaves!, eyes = eyesFor(share), cut = W * (share - 0.5)
  const face = (at: number[]) => ({ eyes: at, mouth: 0.3, narrow: eyes.narrow })
  const whole = new Carton({ face: face([...eyes.left, ...eyes.right]) })
  const stays = new Carton({ face: face(eyes.left) }, 0, share), leaver = new Carton({ face: face(eyes.right) }, share, 1)
  const lean = new THREE.Group(), inside = heap([Math.max(-0.56, -W * share + T), 0], T, H * 0.62, D - T * 2)
  const nuts = new Peanuts(inside.length, NUTS, GLOW), loose = new Peanuts(SPILL.length, NUTS)
  inside.forEach((place, i) => nuts.put(i, { ...place, x: cut + place.x }))
  // It leans over its bottom edge, right where the cut is.
  lean.position.x = cut
  stays.position.x = nuts.position.x = -cut
  lean.add(stays, nuts)
  const outline = missing(share), props = new THREE.Group().add(whole, lean, leaver, loose, outline)
  let mood: Mood = {}

  return {
    props,
    colors: COLORS.teal,
    fit(room) {
      // With a cut far to the right, the peanuts need some more room.
      stage.look(frame(stage, [...corners(W, H, D), new THREE.Vector3(W / 2, 0, D / 2 + 0.25), new THREE.Vector3(cut + 0.62, 0, 0.4), new THREE.Vector3(cut + 0.84 * rollsTo(cut), 0, -0.3)], room, { turn: 30, high: 17, most: 0.42, down: 0.75, reach: 2.6 }))
    },
    pose(t) {
      const isCut = t >= step, walk = part(t, go, gone)
      whole.visible = !isCut
      lean.visible = nuts.visible = isCut
      leaver.visible = isCut && t < gone
      land(whole, t, landing, 0, 5)

      // One small step. Did anybody notice? Then off it goes, from one corner to the other.
      const small = smooth(part(t, step, step + 0.16)), steps = walk * 7
      leaver.position.set(small * 0.13 + speedUp(walk) * 5 + walk * 0.9, Math.abs(Math.sin(part(t, step, step + 0.16) * Math.PI)) * 0.05 + Math.abs(Math.sin(steps * Math.PI)) * 0.07 * Math.min(1, walk * 6), 0)
      leaver.rotation.z = Math.sin(steps * Math.PI) * 0.1 * Math.min(1, walk * 5)
      leaver.face?.pose({ look: [walk > 0 ? 1.2 : -1.3 * small, 0], turn: [0, 10], lift: [0, 0.8] })

      // What stays leans after it, nearly falls over, and catches itself.
      const after = smooth(part(t, go + 0.35, gone - 0.05)) * (1 - speedUp(part(t, gone + 0.1, gone + 0.35)))
      lean.rotation.z = -0.13 * after + wobble(t, gone + 0.35, 24, 9) * 0.03

      spill(loose, t - step, cut, Infinity)
      const faded = part(t, go + 0.3, gone)
      outline.material.opacity = faded * 0.9
      outline.visible = faded > 0

      const looks = part(t, step + 0.15, step + 0.3) - part(t, gone + 0.55, gone + 0.7), hit = part(t, landing, landing + 0.06) - part(t, landing + 0.16, landing + 0.3)
      const blink = blinkAt(t, landing + 0.55), brow = overshoot(part(t, gone + 0.6, gone + 0.85))
      mood = { look: [1.3 * looks, 0], open: 1 - 0.75 * hit - blink, turn: [between(0, 9, brow), between(0, -9, brow)], lift: [1.1 * brow + 0.5 * looks, 0.5 * looks] }
      for (const box of [whole, stays]) box.face?.pose(mood)
    },
    // "The other half comes tomorrow." And it does.
    leave(p) {
      const back = slowDown(p), left = 1 - part(p, 0, 0.3)
      outline.material.opacity *= left
      outline.visible = left > 0
      leaver.visible = true
      leaver.position.set((1 - back) * 3.4, 0, 0)
      spill(loose, REST_OF_TIME, cut, cut + leaver.position.x)
      leaver.rotation.z = Math.sin(p * Math.PI * 4) * 0.05 * (1 - p)
      stays.face?.pose({ ...mood, look: [1.3, 0], lift: [1.4, 1.4] })
    },
    blink(open) { stays.face?.pose({ ...mood, open }) },
  }
}

/** Where the peanuts that fall out come to rest: to the right of the cut, and to the front. */
const SPILL: Omit<Place, 'size'>[] = [
  { x: 0.3, y: 0.053, z: 0.31, rx: 0.2, ry: 1, rz: 0.1 }, { x: 0.49, y: 0.065, z: 0.02, rx: 1.5, ry: 0.3, rz: 0.2 }, { x: 0.8, y: 0.045, z: 0.14, rx: 0.1, ry: 2.2, rz: 0 },
  { x: 0.58, y: 0.053, z: 0.41, rx: 0.2, ry: 2, rz: 0.1 }, { x: 0.32, y: 0.043, z: 0.72, rx: 0.1, ry: 0.2, rz: 0 }, { x: 0.72, y: 0.056, z: -0.27, rx: 0.3, ry: 0.8, rz: 0.1 },
]
/** They don't roll as far if the cut is far to the right already. */
const rollsTo = (cut: number) => Math.min(1, (1.2 - cut) / 0.82)
const REST_OF_TIME = 99
/** When the other half comes back, its open end is at `mouth`, and it takes in what lies in its way. */
function spill(nuts: Peanuts, t: number, x: number, mouth: number): void {
  SPILL.forEach((end, i) => {
    const p = part(t, 0.12 + i * 0.13, 0.62 + i * 0.14), up = 0.34 - i * 0.03, turn = (1 - p) * 7
    // They roll out over the edge, fall, and hop once.
    const hop = p < 0.62 ? up * (1 - (p / 0.62) ** 2) : Math.sin(((p - 0.62) / 0.38) * Math.PI) * 0.07
    const at = x + between(-0.06, end.x * rollsTo(x), slowDown(p)), isInside = at > mouth && Math.abs(end.z) < D / 2
    nuts.put(i, { ...end, x: at, y: end.y + hop, rx: end.rx + turn, rz: end.rz - turn * 0.6, size: p > 0 && !isInside ? 1.1 : 0 })
  })
}

/** A dashed line on the floor where the rest of the box would stand. */
function missing(share: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const x = W * (share - 0.5) + 0.03, points: number[] = [], index: number[] = [], thick = 0.022
  const dash = (x0: number, z0: number, x1: number, z1: number) => {
    const long = Math.hypot(x1 - x0, z1 - z0), nx = ((z1 - z0) / long) * thick * 0.5, nz = (-(x1 - x0) / long) * thick * 0.5, k = points.length / 3
    points.push(x0 + nx, 0.003, z0 + nz, x0 - nx, 0.003, z0 - nz, x1 + nx, 0.003, z1 + nz, x1 - nx, 0.003, z1 - nz)
    index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k, k + 2, k + 1, k + 2, k + 3, k + 1)
  }
  const line = (x0: number, z0: number, x1: number, z1: number) => {
    const count = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.115))
    for (let i = 0; i < count; i++) dash(between(x0, x1, (i + 0.2) / count), between(z0, z1, (i + 0.2) / count), between(x0, x1, (i + 0.8) / count), between(z0, z1, (i + 0.8) / count))
  }
  if (W / 2 - x > 0.08) { line(x, D / 2, W / 2, D / 2); line(W / 2, -D / 2, x, -D / 2) }
  line(W / 2, D / 2, W / 2, -D / 2)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setIndex(index)
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: COLORS.teal.shadow, transparent: true, depthWrite: false }))
}

/** Closes the eyes for a moment. */
export const blinkAt = (t: number, at: number) => Math.sin(part(t, at, at + 0.18) * Math.PI)

/** A tiny number leaves a slice that can barely stand. It keeps the whole face, because it's cut off the front. */
function thinSlice(stage: Stage, share: number, { lands: [landing = 0], leaves }: PerDayBeats): Scene {
  const { step, go, gone } = leaves!, face = { eyes: [-0.27, 0.27], mouth: 0.26, front: W / 2, isEnd: true }
  const whole = new Carton({ face }), slice = new Carton({ face }, 0, share), rest = new Carton({}, share, 1)
  const front = W / 2, stand = new THREE.Group(), turned = [whole, slice, rest].map((box) => { const g = new THREE.Group(); g.add(box); box.rotation.y = Math.PI / 2; return g }) as [THREE.Group, THREE.Group, THREE.Group]
  // The slice stands on its own thin foot, so that's what it sways on.
  stand.position.z = front - (W * share) / 2
  turned[1].position.z = -stand.position.z
  stand.add(turned[1])
  const outline = missing(share), props = new THREE.Group().add(turned[0], stand, turned[2], outline)
  outline.rotation.y = Math.PI / 2
  let mood: Mood = {}

  return {
    props,
    colors: COLORS.teal,
    fit(room) { stage.look(frame(stage, corners(D, H, W), room, { turn: 33, high: 17, most: 0.42, down: 0.75, reach: 2.6 })) },
    pose(t) {
      const isCut = t >= step, walk = part(t, go, gone), small = smooth(part(t, step, step + 0.16)), steps = walk * 7
      turned[0].visible = !isCut
      stand.visible = isCut
      turned[2].visible = isCut && t < gone
      land(turned[0], t, landing, 0, 5)
      turned[2].position.set(speedUp(walk) * 5 + walk * 0.9, Math.abs(Math.sin(steps * Math.PI)) * 0.07 * Math.min(1, walk * 6), -small * 0.13)
      turned[2].rotation.z = Math.sin(steps * Math.PI) * 0.08 * Math.min(1, walk * 5)
      const faded = part(t, go + 0.3, gone)
      outline.material.opacity = faded * 0.9
      outline.visible = faded > 0
      const sway = Math.sin((t - go) * 6.2) * Math.exp(-Math.max(0, t - go - 0.4) * 1.25) * smooth(part(t, go, go + 0.5)) * (1 - part(t, gone + 1, gone + 1.35))
      stand.rotation.x = sway * 0.16
      const worry = part(t, go, go + 0.2) - part(t, gone + 1.1, gone + 1.3), hit = part(t, landing, landing + 0.06) - part(t, landing + 0.16, landing + 0.3)
      mood = { look: [0.9 * (part(t, step + 0.15, step + 0.3) - part(t, go + 0.3, go + 0.45)), -0.6 * worry], open: 1 - 0.75 * hit - blinkAt(t, landing + 0.55) - blinkAt(t, gone + 1.2), turn: [12 * worry, -12 * worry], lift: [1.2 * worry, 1.2 * worry] }
      for (const box of [whole, slice]) box.face?.pose(mood)
    },
    // It falls flat on its back, with the same blank look.
    leave(p) {
      stand.rotation.x = -(Math.PI / 2) * speedUp(clamp(p * 1.15))
      slice.face?.pose({ open: 1, lift: [1.6, 1.6], turn: [14, -14] })
    },
    blink(open) { slice.face?.pose({ ...mood, open }) },
  }
}

/** The piece that's left over, with its open side to the right. It stands on its own middle. */
function leftover(share: number, tape: string): THREE.Group {
  const all = new THREE.Group(), piece = new Carton({ tape }, 0, share)
  piece.position.x = -W * (share / 2 - 0.5)
  all.add(piece)
  if (share > 0.15) {
    const inside = heap([Math.max(-0.56, -W * share + T), 0], T, H * 0.6, D - T * 2), nuts = new Peanuts(inside.length, NUTS, GLOW)
    inside.forEach((place, i) => nuts.put(i, { ...place, x: (W * share) / 2 + place.x }))
    all.add(nuts)
  }
  return all
}

/** Whole boxes on top of each other, and the piece that's left over arrives late. */
function tower(stage: Stage, { whole, rest }: PerDayPicture, { lands, late }: PerDayBeats): Scene {
  const random = dice(24), hero = new Carton({ face: { eyes: [-0.25, 0.25], mouth: 0.26 } }), count = whole - 1
  // Nobody stacks boxes all the same way around.
  const spots = Array.from({ length: count }, (_, i) => ({ x: (random() - 0.5) * 0.12, z: (random() - 0.5) * 0.08, turn: (random() - 0.5) * 0.24 + (Math.PI / 2) * [1, 0, 3, 2][i % 4]!, y: H * (i + 1) }))
  const others = new Cartons(count, [TAPES.pink, TAPES.yellow, TAPES.blue, TAPES.orange]), tilt = new THREE.Group(), top = new THREE.Group()
  tilt.add(hero, others, top)
  if (rest) top.add(leftover(rest, [TAPES.pink, TAPES.yellow, TAPES.blue, TAPES.orange][count % 4]!))
  const props = new THREE.Group().add(tilt)
  const spin = new THREE.Quaternion(), upright = new THREE.Vector3(0, 1, 0), all = whole + (rest ? 1 : 0), last = lands.at(-1)!, high = H * all
  let mood: Mood = {}, starts: number[] = []

  return {
    props,
    colors: COLORS.teal,
    fit(room) {
      stage.look(frame(stage, corners(W * 1.04, high, D), room, { turn: 30, high: Math.max(9, 17 - all), most: 0.42, down: all > 1 ? 1 : 0.75, reach: high * 0.75 + 1.4, far: Math.max(11, high * 3) }))
      starts = Array.from({ length: all }, (_, i) => above(stage, 0, H * i))
    },
    pose(t) {
      // Every landing goes through the whole tower, a little less with every box.
      const flat = (i: number) => lands.reduce((f, at, j) => (j < i || t < at ? f : f * (1 - (1 - squash(t, at, 0.13)) / (1 + (j - i) * 1.4))), 1) * (late && t > late ? 1 - (1 - squash(t, late, 0.07)) / (1 + (count - i)) : 1)
      let y = 0
      for (let i = 0; i <= count; i++) {
        const f = flat(i), wide = 1 + (1 - f) * 0.55, fall = falling(t, lands[i]!, 0.3, starts[i]!)
        if (i === 0) {
          // A single box lands a little crooked, and then it can't leave it like that.
          const crooked = all === 1 ? 0.16 * (1 - overshoot(part(t, 1.15, 1.6))) : 0
          hero.position.set(0, fall + (all === 1 ? Math.abs(Math.sin(part(t, 1.15, 1.6) * Math.PI * 2)) * 0.05 : 0), 0)
          hero.rotation.y = crooked
          hero.scale.set(wide, f, wide)
        } else {
          const { x, z, turn } = spots[i - 1]!, hidden = t < lands[i]! - 0.3
          others.put(i - 1, hidden ? { x: 0, y: -50, z: 0 } : { x, y: y + fall, z, turn: spin.setFromAxisAngle(upright, turn), wide, high: f, deep: wide })
        }
        y += H * f
      }
      if (late) {
        const since = t - late, settle = Math.exp(-Math.max(0, since) * 3.2)
        top.visible = since > -0.32
        // It lands at the edge, slips, and catches itself.
        top.position.set(between(0.16, 0.05, smooth(part(since, 0.05, 0.4))), y + falling(t, late, 0.32, starts[whole]!), 0)
        top.rotation.set(0, 0.1, since > 0 ? Math.sin(since * 11) * 0.12 * settle : (1 - part(since, -0.32, 0)) * 0.3)
      }
      // From four up, it sways once. Everybody holds their breath.
      const since = t - (late ?? last) - 0.45
      tilt.rotation.z = all >= 4 && since > 0 ? Math.sin(since * 3.6) * Math.exp(-since * 1.5) * 0.035 * (1 - part(since, 1.8, 2.4)) : 0

      const hits = [...lands, ...(late ? [late] : [])], hit = Math.max(...hits.map((at) => part(t, at, at + 0.05) - part(t, at + 0.12, at + 0.24)))
      const load = all === 1 ? 0 : part(t, lands[1] ?? late!, (lands[1] ?? late!) + 0.2), calm = all === 1 ? overshoot(part(t, 1.75, 1.95)) : 0
      mood = {
        look: [0, 1.1 * load * (1 - 0.9 * part(t, (late ?? last) + 1, (late ?? last) + 1.15))],
        open: Math.max(0, 1 - 0.8 * hit - blinkAt(t, (late ?? last) + (all === 1 ? 0.35 : 1.5))),
        turn: [between(0, 13, load) + 5 * calm, between(0, -13, load) - 5 * calm], lift: [0.9 * load + 0.4 * calm, 0.9 * load + 0.4 * calm],
      }
      hero.face?.pose(mood)
    },
    leave: whole >= 4 ? (p) => { tilt.rotation.z = -1.2 * speedUp(p); hero.face?.pose({ open: 1, lift: [1.7, 1.7], turn: [15, -15], look: [1, 1] }) }
      // It did its best. Now it slips over the edge and lands on its side. That begins when the finished picture has faded,
      // or the piece would be there twice for a moment.
      : rest ? (p) => {
        const slip = part(p, 0.24, 0.56), drop = part(p, 0.56, 1), wide = W * rest
        top.position.set(between(0.05, W / 2 + 0.12, slip * slip) + drop * 0.55, between(H * whole, wide / 2, drop * drop), 0)
        top.rotation.set(0, 0.1, -between(0.4 * slip * slip, Math.PI / 2, slowDown(drop)))
        hero.face?.pose({ open: 1, look: [1.2 * slip, between(0.8, -0.9, drop)], lift: [1.4, 1.4], turn: [13, -13] })
      } : undefined,
    blink(open) { hero.face?.pose({ ...mood, open }) },
  }
}

/** So few that they all fit into one photo, in two rows like at school. The back row stands on a step this high. */
const STEP = H * 0.72
function familyPhoto(stage: Stage, whole: number, { lands, flash = 0 }: PerDayBeats): Scene {
  const hero = new Carton({ face: { eyes: [-0.25, 0.25], mouth: 0.26 } }), others = new Cartons(whole - 1, [TAPES.pink, TAPES.yellow, TAPES.blue, TAPES.orange]), props = new THREE.Group().add(hero, others)
  const front = whole <= 3 ? whole : Math.floor(whole / 2), random = dice(6), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  const all = Array.from({ length: whole }, (_, i) => {
    const isFront = i < front, row = isFront ? front : whole - front, at = isFront ? i : i - front
    return { x: (at - (row - 1) / 2) * (W + 0.1), y: isFront ? 0 : STEP, z: isFront ? 0 : -D - 0.12, turn: (random() - 0.5) * 0.12 }
  })
  // The one with the face stands in front, in the middle, and comes last.
  const middle = Math.floor(front / 2), order = [...all.keys()].filter((i) => i !== middle), wide = Math.max(front, whole - front) * (W + 0.1), back = (whole - front) * (W + 0.1)
  // Behind a front row that's just as wide, the step can only be seen through the gaps, and there it has to look like shade.
  // But as long as the front row isn't complete, everybody can see it.
  const isHidden = whole === front * 2, under = new THREE.BoxGeometry(isHidden ? back - 0.3 : back + 0.1, STEP, D + 0.1).translate(0, STEP / 2, -D - 0.12)
  const step = new THREE.Mesh(under, new THREE.MeshStandardMaterial({ color: '#22cdbb', roughness: 0.95 })), shade = new THREE.Mesh(under, new THREE.MeshBasicMaterial({ color: '#139a8f' }))
  step.castShadow = step.receiveShadow = true
  if (back) props.add(step, shade)
  let mood: Mood = {}, starts: number[] = []

  return {
    props, colors: COLORS.teal,
    fit(room) {
      stage.look(frame(stage, [...corners(wide, H, D), ...(back ? corners(back * 0.95, H, D, 0, STEP, -D - 0.12) : [])], room, { turn: 0, high: 14, far: 14, most: 0.27, down: 0.7, reach: wide * 0.6 + 1.4 }))
      starts = all.map(({ x, y, z }) => above(stage, x, y, z))
    },
    pose(t) {
      order.forEach((spot, i) => {
        const { x, y, z, turn: a } = all[spot]!, at = lands[i]!, flat = squash(t, at, 0.12), side = 1 + (1 - flat) * 0.55
        others.put(i, { x, y: y + falling(t, at, 0.3, starts[spot]!), z, turn: turn.setFromAxisAngle(up, a), wide: side, high: flat, deep: side })
      })
      const { x, z } = all[middle]!, last = lands.at(-1)!, flat = squash(t, last, 0.12), side = 1 + (1 - flat) * 0.55, stretch = overshoot(part(t, flash - 0.6, flash - 0.4))
      hero.position.set(x, falling(t, last, 0.3, starts[middle]!), z)
      // This is when the last box is at its widest, so nobody sees the change.
      shade.visible = isHidden && t >= last + 0.04
      step.visible = !shade.visible
      hero.scale.set(side * (1 - 0.02 * stretch), flat * (1 + 0.035 * stretch), side)
      const white = part(t, flash, flash + 0.05) - part(t, flash + 0.13, flash + 0.14)
      stage.spread({ x: stage.size.width / 2, y: stage.size.height / 2 }, white, COLORS.teal, { ...COLORS.teal, ground: '#ffffff' })
      // Of course it blinks right then.
      const hit = part(t, last, last + 0.06) - part(t, last + 0.16, last + 0.3), shut = part(t, flash - 0.04, flash) - part(t, flash + 0.95, flash + 1.07)
      mood = { look: [0, 0.2], open: 1 - 0.75 * hit - shut, turn: [4 * stretch, -4 * stretch], lift: [0.6 * stretch, 0.6 * stretch] }
      hero.face?.pose(mood)
    },
    blink(open) { hero.face?.pose({ ...mood, open }) },
  }
}

/** Ten and more. One box too many lands on the tower, and then there's no stopping them. */
function avalanche(stage: Stage, { whole, rest }: PerDayPicture, { lands, late, headline }: PerDayBeats): Scene {
  const hero = new Carton({ face: { eyes: [-0.25, 0.25], mouth: 0.26 } }), others = new Cartons(whole - 1, [TAPES.pink, TAPES.yellow, TAPES.blue, TAPES.orange])
  const piece = rest ? leftover(rest, TAPES.yellow) : new THREE.Group(), props = new THREE.Group().add(hero, others, piece)
  const crash = lands.at(-1)!, spin = new THREE.Quaternion(), up = new THREE.Vector3()
  let layout = LAYOUTS.tall, ways: Pose[][] = [], mood: Mood = {}, starts: number[] = []

  /** Puts a box where it is at this moment, or far below the floor if it hasn't come yet. */
  const put = (i: number, pose: Pose | null, above = 0, flat = 1) => {
    if (!pose) return others.put(i, { x: 0, y: -90, z: 0 })
    const [x, y, z, qx, qy, qz, qw] = pose
    spin.set(qx, qy, qz, qw)
    up.set(0, -H / 2, 0).applyQuaternion(spin)
    const wide = 1 + (1 - flat) * 0.55
    others.put(i, { x: x + up.x, y: y + up.y + above, z: z + up.z, turn: spin.clone(), wide, high: flat, deep: wide })
  }

  return {
    props,
    colors: COLORS.teal,
    fit(room) {
      const { width, height } = stage.size, name = width < 700 && width < height ? 'tall' : 'wide'
      layout = LAYOUTS[name]
      ways = falls(name)
      hero.position.set(layout.hero.x, 0, layout.hero.z)
      hero.rotation.y = layout.hero.turn
      piece.position.set(layout.late.x, 0, layout.late.z)
      piece.rotation.y = layout.late.turn
      const ends = ways.slice(0, whole - 1).map((way) => way.at(-1)!), { side, isWalled, late: last } = layout, box = corners(W, H, D, 0, -H / 2)
      const points = [
        ...ends.flatMap(([x, y, z, ...turn]) => box.map((corner) => corner.clone().applyQuaternion(spin.set(...turn)).add(up.set(x, y, z)))),
        ...corners(W, H, D, layout.hero.x, 0, layout.hero.z), ...(rest ? corners(W * rest, H, D, last.x, 0, last.z) : []),
      ]
      // On a phone, the edges of the screen hold the pile together. So it's as wide as the screen, and only its height counts.
      if (isWalled) for (const point of points) point.x = clamp(point.x, -side * 0.85, side * 0.85)
      const space = { ...room, bottom: Math.min(room.bottom, room.clear ?? Infinity), ...(isWalled && { left: 0, right: stage.size.width }) }
      stage.look(frame(stage, [...points, ...(isWalled ? corners(side * 2, 0.5, 0.2) : [])], space, { turn: layout.turn, high: layout.high, far: layout.far, most: 0.2, down: 1, reach: Math.max(5.6, side + 1.6) }))
      const { x, z } = layout.hero
      starts = [above(stage, x, 0, z), ...ways.slice(0, TOWER - 1).map((way) => above(stage, way[0]![0], way[0]![1] - H / 2, way[0]![2])), above(stage, last.x, 0, last.z)]
    },
    pose(t) {
      let y = 0
      for (let i = 0; i < whole - 1; i++) {
        const way = ways[i]!
        if (i >= TOWER - 1) {
          // Without a leftover piece, the last whole box is the one that comes late.
          const since = t - (!rest && i === whole - 2 ? late! - 0.62 : rainAt(crash, i + 1))
          put(i, since < 0 ? null : poseAt(way, since))
        } else if (t >= crash) put(i, poseAt(way, t - crash))
        else {
          const at = lands[i + 1]!, flat = lands.reduce((f, one, j) => (j <= i || t < one || j === lands.length - 1 ? f : f * (1 - (1 - squash(t, one, 0.12)) / (1 + (j - i - 1) * 1.4))), 1)
          put(i, t < at - 0.3 ? null : way[0]!, falling(t, at, 0.3, starts[i + 1]!) + y, flat)
          y -= H * (1 - flat)
        }
      }
      piece.visible = rest > 0 && t > late! - 0.32
      if (late && rest) {
        const since = t - late, flat = squash(t, late, 0.1)
        piece.position.y = falling(t, late, 0.32, starts.at(-1)!)
        piece.scale.set(1 + (1 - flat) * 0.4, flat, 1 + (1 - flat) * 0.4)
        piece.rotation.z = since > 0 ? Math.sin(since * 12) * 0.1 * Math.exp(-since * 3.4) : 0.2
      }

      const busy = part(t, crash, crash + 0.04) - part(t, headline - 0.35, headline), hit = Math.max(...lands.slice(0, -1).map((at) => part(t, at, at + 0.05) - part(t, at + 0.1, at + 0.18)))
      const load = part(t, lands[1]!, lands[1]! + 0.2), freeze = part(t, crash - 0.7, crash - 0.6) - part(t, crash - 0.3, crash - 0.22)
      const flat = squash(t, lands[0]!, 0.13) * (1 - 0.035 * busy * Math.abs(Math.sin(t * 31)))
      hero.position.y = falling(t, lands[0]!, 0.32, starts[0]!)
      hero.scale.set(1 + (1 - flat) * 0.5, flat, 1 + (1 - flat) * 0.5)
      const wake = headline + 0.15, look = late ? part(t, late - 0.1, late) - part(t, late + 0.7, late + 0.82) : 0
      mood = {
        look: [1.25 * look, 1.1 * load * (1 - freeze) * (1 - part(t, wake + 0.35, wake + 0.45))],
        open: Math.max(0, 1 - 0.75 * hit * (1 - busy) - busy - blinkAt(t, wake + 0.1) - (late ? blinkAt(t, late + 0.95) : 0)),
        turn: [between(0, 13, load), between(0, -13, load)], lift: [0.9 * load - 0.9 * busy, 0.9 * load - 0.9 * busy],
      }
      hero.face?.pose(mood)
    },
    blink(open) { hero.face?.pose({ ...mood, open }) },
  }
}
