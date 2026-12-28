import * as THREE from 'three'
import { between, falling, overshoot, part, squash } from '../ease.ts'
import type { MonthStacks, ShelfWords } from '../words/more.ts'
import { BOX, Carton, Cartons, TAPES } from './carton.ts'
import type { Mood } from './face.ts'
import { dice, drawing, INK } from './paper.ts'
import { blinkAt } from './per-day.ts'
import { above, corners, frame, heightOf, widthOf, type Scene } from './scene.ts'
import type { Colors, Stage } from './stage.ts'

// Many boxes at once: all packages of the year, the twelve months, and the shelf with the categories.

const { wide: W, high: H, deep: D } = BOX, COLUMN = W + 0.07
const COLORFUL = [TAPES.pink, TAPES.yellow, TAPES.blue, TAPES.orange], UP = new THREE.Vector3(0, 1, 0)
const FALL = 0.32

/** More than this don't fit on any screen. */
export const MOST_IN_RAIN = 60
export const rainOf = (packages: number): number[] => {
  const count = Math.min(MOST_IN_RAIN, packages - 1), long = Math.min(2.6, count * 0.16)
  return Array.from({ length: count }, (_, i) => 0.55 + long * ((i + 1) / count) ** 0.75)
}

/** Boxes come down until the screen is full of them. If there were fewer, there are exactly as many as there were. */
export function rainScene(stage: Stage, packages: number, colors: Colors, { headline }: { headline: number }): Scene {
  const lands = rainOf(packages), hero = new Carton({ face: { eyes: [-0.25, 0.25], mouth: 0.26 } }), others = new Cartons(lands.length, COLORFUL), props = new THREE.Group().add(hero, others), last = headline - 0.45
  let spots: { x: number; y: number; z: number; turn: THREE.Quaternion }[] = [], top = 0, from = 10, mood: Mood = {}
  return {
    props, colors,
    fit(room) {
      const { width, height } = stage.size, isTall = width < height, space = { ...room, bottom: Math.min(room.bottom, room.clear ?? Infinity), ...(isTall && { left: 0, right: width }) }
      const random = dice(31), across = isTall ? 3.7 : 4.6, columns = isTall ? 5 : 4, rows = Math.max(1, Math.floor((heightOf(space) / widthOf(space)) * ((across * COLUMN) / H) - 1.25))
      const count = Math.min(lands.length, columns * rows), middle = (columns - 1) / 2
      // Each row is filled from the middle, so the one with the face always has something to stand on.
      const order = Array.from({ length: columns }, (_, i) => i - middle).sort((a, b) => Math.abs(a) - Math.abs(b))
      spots = Array.from({ length: lands.length }, (_, i) => ({
        x: order[i % columns]! * COLUMN + (random() - 0.5) * 0.05, y: i < count ? Math.floor(i / columns) * H : -80, z: (random() - 0.5) * 0.14,
        turn: new THREE.Quaternion().setFromAxisAngle(UP, (random() - 0.5) * 0.12),
      }))
      // With an even number of columns, it needs the first two of them.
      top = Math.ceil(Math.max(0, count - (columns % 2 ? 0 : 1)) / columns) * H
      const wide = Math.min(across, Math.max(1.6, count)) * COLUMN
      stage.look(frame(stage, corners(isTall && count >= 3 ? across * COLUMN - 0.4 : wide, top + H, D), space, { turn: 0, high: 7, far: 16, most: 0.34, down: 1, reach: 6.5 }))
      from = above(stage, 0, top)
    },
    pose(t) {
      spots.forEach(({ x, y, z, turn }, i) => {
        const at = lands[i]!, flat = squash(t, at, 0.12), side = 1 + (1 - flat) * 0.4
        others.put(i, t < at - FALL ? { x: 0, y: -90, z: 0 } : { x, y: y + (y < 0 ? 0 : falling(t, at, FALL, from)), z, turn, high: flat, wide: side, deep: side })
      })
      const flat = squash(t, last, 0.14), side = 1 + (1 - flat) * 0.5, hit = part(t, last, last + 0.06) - part(t, last + 0.16, last + 0.3), up = overshoot(part(t, headline + 0.5, headline + 0.75))
      hero.position.set(0, top + falling(t, last, FALL, from), 0)
      hero.scale.set(side, flat, side)
      mood = { look: [0, -1.1 * part(t, last + 0.4, last + 0.55) * (1 - part(t, headline + 0.5, headline + 0.6))], open: 1 - 0.75 * hit - blinkAt(t, headline + 1.1), turn: [9 * up, -9 * up], lift: [0.9 * up, 0.9 * up] }
      hero.face!.pose(mood)
    },
    blink(open) { hero.face!.pose({ ...mood, open }) },
  }
}

/** A board with something written on its front. */
function board(wide: number, high: number, deep: number, color: string, write: (pen: CanvasRenderingContext2D, width: number, height: number) => void): THREE.Group {
  const width = 1536, height = Math.round((width * high) / wide)
  const map = drawing(width, height, (pen) => { pen.fillStyle = color; pen.fillRect(0, 0, width, height); pen.fillStyle = INK; pen.textBaseline = 'middle'; write(pen, width, height) })
  const body = new THREE.Mesh(new THREE.BoxGeometry(wide, high, deep), new THREE.MeshStandardMaterial({ color, roughness: 0.95 })), front = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }))
  front.position.z = deep / 2 + 0.004
  for (const one of [body, front]) { one.receiveShadow = true; one.castShadow = one === body }
  return new THREE.Group().add(body, front)
}

export const monthLands = (stacks: (MonthStacks | null)[]) => stacks.map((_, i) => 0.5 + i * 0.13)
/** The box with the face is larger than the others, or nobody could see its face up there. */
const GIANT = 1.9

export function monthsScene(stage: Stage, stacks: (MonthStacks | null)[], busiest: number, colors: Colors, { headline }: { headline: number }): Scene {
  const step = W + 0.28, sideways = (i: number) => (i - 5.5) * step, all = stacks.flatMap((stack, i) => Array.from({ length: stack?.boxes ?? 0 }, (_, j) => ({ i, j }))), random = dice(9)
  const boxes = new Cartons(all.length, COLORFUL), turns = all.map(() => new THREE.Quaternion().setFromAxisAngle(UP, (random() - 0.5) * 0.12)), hero = new Carton({ face: { eyes: [-0.25, 0.25], mouth: 0.26 } })
  const most = Math.max(...stacks.map((s) => s?.boxes ?? 0)), top = (stacks[busiest - 1]?.boxes ?? 0) * H, x = sideways(busiest - 1), starts = monthLands(stacks), last = headline - 0.35
  const plinth = board(step * 12 + 0.2, 1.5, D + 0.5, '#fffefa', (pen, width, height) => {
    pen.textAlign = 'center'
    'JFMAMJJASOND'.split('').forEach((letter, i) => { pen.font = `${i === busiest - 1 ? 900 : 600} 84px "DM Sans"`; pen.globalAlpha = stacks[i] ? 1 : 0.35; pen.fillText(letter, ((i + 0.5) / 12) * (width - 20) + 10, height * 0.54) })
  })
  plinth.position.y = -0.75
  const props = new THREE.Group().add(plinth, boxes, hero)
  props.position.y = 1.5
  let mood: Mood = {}, from = 12
  return {
    props, colors,
    fit(room) {
      const wide = step * 12 + 0.3
      stage.look(frame(stage, [...corners(wide, 1.5 + (most + 0.2) * H, D), ...corners(W * GIANT, H * GIANT, D, x, 1.5 + top)], room, { turn: 0, high: 8, far: 40, most: 0.2, down: 0.85, reach: 12 }))
      from = above(stage, 0, 1.5 + top)
    },
    pose(t) {
      all.forEach(({ i, j }, k) => {
        const at = starts[i]! + j * 0.07, flat = squash(t, at, 0.1)
        boxes.put(k, t < at - FALL ? { x: 0, y: -90, z: 0 } : { x: sideways(i), y: j * H + falling(t, at, FALL, from), z: 0, turn: turns[k]!, high: flat })
      })
      const flat = squash(t, last, 0.13), hit = part(t, last, last + 0.06) - part(t, last + 0.16, last + 0.3), up = overshoot(part(t, headline + 0.4, headline + 0.65)), side = 1 + (1 - flat) * 0.5
      hero.position.set(x, top + falling(t, last, FALL, from), 0)
      hero.scale.set(GIANT * side, GIANT * flat, side)
      mood = { look: [busiest > 6 ? -0.9 * up : 0.9 * up, -0.5 * up], open: 1 - 0.75 * hit - blinkAt(t, headline + 1), turn: [6 * up, -6 * up], lift: [0.8 * up, 0.8 * up] }
      hero.face!.pose(mood)
    },
    blink(open) { hero.face!.pose({ ...mood, open }) },
  }
}

const IN_A_ROW = 6, PLANK = 0.62, GAP = 0.22
export const shelfLands = (shelves: ShelfWords['shelves']): number[][] => {
  let at = 0.75
  // From the bottom up, so the winner comes last.
  return [...shelves].reverse().map(({ part: much }) => { const row = Array.from({ length: Math.max(1, Math.round(much * IN_A_ROW)) }, (_, i) => at + i * 0.1); at = row.at(-1)! + 0.24; return row }).reverse()
}

export function categoryScene(stage: Stage, shelves: ShelfWords['shelves'], colors: Colors, { headline }: { headline: number }): Scene {
  const wide = IN_A_ROW * COLUMN + 0.1, step = H + PLANK + GAP, lands = shelfLands(shelves), levels = shelves.map((_, i) => PLANK + (shelves.length - 1 - i) * step)
  const all = lands.flatMap((row, i) => row.map((at, j) => ({ at, x: -wide / 2 + (j + 0.5) * COLUMN + 0.05, y: levels[i]!, isHero: i === 0 && j === 0 }))), plain = all.filter((one) => !one.isHero), first = all.find((one) => one.isHero)!
  const boxes = new Cartons(plain.length, COLORFUL), hero = new Carton({ face: { eyes: [-0.25, 0.25], mouth: 0.26 } }), props = new THREE.Group().add(boxes, hero), random = dice(13), turns = plain.map(() => new THREE.Quaternion().setFromAxisAngle(UP, (random() - 0.5) * 0.14))
  shelves.forEach(({ name, amount }, i) => {
    const plank = board(wide + 0.2, PLANK, D + 0.3, '#fffefa', (pen, width, height) => {
      pen.font = '800 66px "DM Sans"'
      pen.textAlign = 'left'
      pen.fillText(name, 34, height * 0.54)
      pen.font = '600 66px "DM Sans"'
      pen.textAlign = 'right'
      pen.fillText(amount, width - 34, height * 0.54)
    })
    plank.position.y = levels[i]! - PLANK / 2
    props.add(plank)
  })
  const high = levels[0]! + H
  let mood: Mood = {}, from = 12
  return {
    props, colors,
    fit(room) {
      stage.look(frame(stage, corners(wide + 0.2, high, D + 0.3), room, { turn: 0, high: 6, far: 26, most: 0.2, down: 0.6, reach: 8 }))
      from = above(stage, 0, high)
    },
    pose(t) {
      // They slide in from the side. From above, they would fall through the shelves.
      const slide = (at: number) => (1 - overshoot(part(t, at - FALL, at), 0.6)) * from
      plain.forEach(({ at, x, y }, i) => { const flat = squash(t, at, 0.06); boxes.put(i, t < at - FALL ? { x: 0, y: -90, z: 0 } : { x: x + slide(at), y, z: 0, turn: turns[i]!, high: flat }) })
      const up = overshoot(part(t, headline + 0.3, headline + 0.55))
      hero.visible = t >= first.at - FALL
      hero.position.set(first.x + slide(first.at), first.y, 0)
      mood = { look: [between(0, 1.2, part(t, first.at + 0.1, first.at + 0.3)) * (1 - up), 0], open: 1 - blinkAt(t, headline + 0.9), turn: [7 * up, -7 * up], lift: [0.9 * up, 0.9 * up] }
      hero.face!.pose(mood)
    },
    blink(open) { hero.face!.pose({ ...mood, open }) },
  }
}
