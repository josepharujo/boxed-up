import * as THREE from 'three'
import type { TwistBeats } from '../beats.ts'
import { between, overshoot, part, slowDown, smooth, squash, wobble } from '../ease.ts'
import type { PaidWords } from '../words/paid.ts'
import type { TwistWords } from '../words/twist.ts'
import { BOX } from './carton.ts'
import type { Mood } from './face.ts'
import { shelf, shelfView } from './paid.ts'
import { blinkAt } from './per-day.ts'
import { COLORS, corners, frame, type Room, type Scene } from './scene.ts'
import { FAR_AWAY, type Stage, type View } from './stage.ts'
import { Hole, Vine } from './vine.ts'

// The Vine twist: it looks as if the last slide were still there. Then something knocks. The box stands for what was
// paid and the vine for the Vine value, and the vine is exactly as much higher as the money is more.

const { wide: W, high: H, deep: D } = BOX
/** About how large a label is, in pixels. */
const LABEL = { high: 44, wide: ({ label, amount }: { label: string; amount: string }) => 20 + Math.max(label.length * 7, amount.length * 9.5) }

export function twistScene(stage: Stage, { ratio, tags }: Pick<TwistWords, 'ratio' | 'tags'>, { knocks, burst, grown, headline }: TwistBeats, receipt: PaidWords['receipt']): Scene {
  const { hero, front, edge } = shelf(stage), vine = new Vine(H * ratio), hole = new Hole(ratio < 0.35 ? 0.11 : ratio < 0.8 ? 0.17 : 0.21), plant = new THREE.Group().add(vine, hole)
  const props = new THREE.Group().add(hero, front, plant), high = H * (1 + ratio)
  let mood: Mood = {}, start: View | null = null, end: View | null = null, spots = {}

  /** The labels stand right next to what they're about, without covering any of it or any words, and above the round button. */
  const labels = ({ top: words, bottom: small, clear = Infinity }: Room) => {
    vine.pose(1)
    plant.position.y = H
    const box = corners(W, H, D).map((p) => stage.where(p)), green = vine.outline().map((p) => stage.where(p)), right = Math.max(...box.map((p) => p.x))
    const nextTo = (y: number) => ({ x: Math.max(...[...box, ...green].filter((p) => Math.abs(p.y - y) < LABEL.high / 2 + 4).map((p) => p.x), stage.where(new THREE.Vector3(0, H, 0)).x) + 12, y })
    const top = Math.min(...green.map((p) => p.y)), roof = Math.min(...box.map((p) => p.y))
    // A sprout has its label over the box. On a real vine, there's a bend with more room than anywhere else.
    const bends = Array.from({ length: 16 }, (_, i) => nextTo(between(roof, top, 0.25 + i * 0.03)))
    // If the box fills the screen, its label is stuck to its front, like on any other box. But never over an eye.
    const isRoomy = right + 12 + LABEL.wide(tags.paid) < stage.size.width - 10, front = (y: number) => stage.where(new THREE.Vector3(W * 0.13, y, D / 2))
    const paid = isRoomy ? { x: right + 12, y: stage.where(new THREE.Vector3(W / 2, H * 0.4, 0)).y } : { x: front(0).x, y: Math.max(Math.min(front(H * 0.2).y, front(0).y - LABEL.high / 2 - 6), front(hero.face!.mouthAt + 0.14).y + LABEL.high / 2 + 4) }
    paid.y = Math.min(paid.y, clear - LABEL.high / 2, small - LABEL.high / 4)
    if (ratio < 0.8) return { paid, vine: nextTo(Math.max(roof - LABEL.high / 2 - 4, words + LABEL.high / 2)) }
    // The two labels never touch, not even on a phone on its side.
    const free = bends.filter(({ y }) => paid.y - y > LABEL.high + 10)
    return { paid, vine: free.length ? free.reduce((a, b) => (b.x < a.x ? b : a)) : nextTo(between(roof, top, 0.88)) }
  }

  return {
    props, edge,
    colors: COLORS.pink,
    fit(room, before = room) {
      start = shelfView(stage, before, receipt, hero.face!.mouthAt)
      // The labels get their place on the right.
      const points = [...corners(W, H, D), new THREE.Vector3(-0.5, high, 0), new THREE.Vector3(0.5, high, 0)]
      end = frame(stage, points, room, { turn: 18, high: 9, most: 0.3, across: ratio > 1 ? 0.36 : 0.5, down: 0.85, reach: Math.max(2.4, high * 0.8 + 0.6), far: Math.max(11, high * 3.1) })
      stage.look(end)
      spots = labels(room)
    },
    pose(t) {
      const wave = part(t, burst, burst + 0.32), isOver = wave === 1, back = smooth(part(t, burst + 0.06, grown + 0.1))
      front.visible = !isOver
      stage.edge = isOver ? FAR_AWAY : edge
      if (start && end) {
        stage.look(mixed(start, end, back))
        stage.spread(stage.where(new THREE.Vector3(0, H, 0)), wave, COLORS.pink, COLORS.yellow)
      }

      // It knocks twice from inside, and then the box swells.
      const hop = Math.max(...knocks.map((at, i) => Math.sin(part(t, at, at + 0.2) * Math.PI) * (0.035 + i * 0.035)))
      const swell = smooth(part(t, knocks[1]! + 0.45, burst)), after = t > burst ? squash(t, burst, 0.12) : 1
      hero.position.y = hop
      hero.rotation.z = Math.sin(part(t, knocks[1]!, knocks[1]! + 0.24) * Math.PI) * 0.035
      const full = 1 + 0.035 * swell * (1 - part(t, burst, burst + 0.05))
      hero.scale.set(full * (1 + (1 - after) * 0.5), full * after, full)
      plant.position.y = H * full * after + hop

      hole.pose(t < burst ? 0 : overshoot(part(t, burst, burst + 0.22), 2.4))
      vine.pose(slowDown(part(t, burst + 0.02, grown)))
      vine.rotation.z = wobble(t, grown - 0.25, 7, 2.2) * 0.05 * (1 - part(t, grown + 1.2, grown + 1.6))

      const heard = part(t, knocks[0]!, knocks[0]! + 0.08), us = part(t, knocks[1]! + 0.5, knocks[1]! + 0.6) - part(t, burst, burst + 0.06), wow = part(t, burst, burst + 0.1), calm = part(t, headline + 0.5, headline + 0.65)
      mood = {
        look: [0, 1.2 * heard * (1 - us) * (1 - calm)],
        open: 1 - blinkAt(t, knocks[1]! + 0.62) - blinkAt(t, headline + 0.45),
        turn: [12 * wow + 5 * heard, -12 * wow - 5 * heard],
        lift: [0.7 * heard + 0.8 * wow, 0.7 * heard + 0.8 * wow],
        mouth: between(1, 0.24, smooth(part(t, knocks[0]!, knocks[0]! + 0.12))),
      }
      hero.face!.pose(mood)
    },
    blink(open) { hero.face!.pose({ ...mood, open }) },
    spots: () => spots,
  }
}

function mixed(a: View, b: View, p: number): View {
  const mix = (x: number, y: number) => between(x, y, p), far = mix(a.far ?? 11, b.far ?? 11)
  return {
    at: [mix(a.at[0], b.at[0]), mix(a.at[1], b.at[1]), mix(a.at[2], b.at[2])], turn: mix(a.turn, b.turn), high: mix(a.high, b.high), far,
    // Halving the size should feel as fast as halving it again.
    unit: a.unit * (b.unit / a.unit) ** p, x: mix(a.x, b.x), y: mix(a.y, b.y), reach: mix(a.reach, b.reach),
  }
}
