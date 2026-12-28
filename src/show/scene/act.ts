import * as THREE from 'three'
import { between, falling, overshoot, part, slowDown, squash } from '../ease.ts'
import { BOX, Carton, Cartons, TAPES } from './carton.ts'
import type { Mood } from './face.ts'
import { dice, drawing, INK } from './paper.ts'
import { blinkAt } from './per-day.ts'
import { corners, frame, type Scene } from './scene.ts'
import type { Colors, Stage } from './stage.ts'
import { Hole, Vine } from './vine.ts'

// The box on its own. On most slides, the words say it all, and the box only makes a face or has something next to it.

const { wide: W, high: H, deep: D } = BOX

export type Role = 'hello' | 'ask' | 'vine' | 'letter' | 'clap' | 'asleep' | 'innocent' | 'secret' | 'stare' | 'proud' | 'awake' | 'twins' | 'crowd' | 'tiny'

/** Its face once the sentence is there. */
const MOODS: Record<Role, Mood> = {
  hello: { turn: [8, 2], lift: [1.2, 0] }, ask: { turn: [10, 10], lift: [0.3, 1.5], look: [0, 0.9] }, vine: { turn: [6, -6], lift: [0.8, 0.8], look: [0, 1.2] },
  letter: { turn: [-9, 12], lift: [0.2, 1.1], look: [1.3, 0] }, clap: { turn: [9, -9], lift: [1.2, 1.2] }, asleep: { open: 0, lift: [-0.3, -0.3] }, innocent: { look: [-1.3, 0.8], lift: [1.3, 1.3] },
  secret: { look: [-1.3, 0.3], lift: [1.2, 0.6], turn: [6, 0] }, stare: { turn: [12, -12], lift: [1.6, 1.6] }, proud: { turn: [5, -5], lift: [0.8, 0.8] }, awake: { open: 1.18, lift: [1.5, 1.5] },
  twins: { look: [1.2, 0], lift: [0, 1.1], turn: [0, 8] }, crowd: { turn: [13, -13], lift: [0.9, 0.9], look: [0, 1] }, tiny: { turn: [-6, 6], lift: [0.4, 0.4] },
}

interface Prop { thing: THREE.Object3D; points: THREE.Vector3[]; pose(t: number): void; hero?: { x?: number; size?: number } }

/** What stands next to the box, or grows out of it. It comes at `at`. */
function propFor(role: Role, at: number): Prop | null {
  if (role === 'vine') {
    const vine = new Vine(H * 1.15), hole = new Hole(0.17), thing = new THREE.Group().add(vine, hole)
    thing.position.y = H
    return { thing, points: corners(1, H * 1.15, 0.6, 0, H), pose(t) { hole.pose(overshoot(part(t, at, at + 0.22), 2.4)); vine.pose(slowDown(part(t, at + 0.02, at + 0.7))) } }
  }
  if (role === 'letter') {
    const map = drawing(768, 512, (pen) => {
      pen.fillStyle = '#fffefa'
      pen.fillRect(0, 0, 768, 512)
      pen.strokeStyle = '#d8d2c6'
      pen.lineWidth = 6
      pen.beginPath()
      pen.moveTo(0, 0); pen.lineTo(384, 250); pen.lineTo(768, 0)
      pen.stroke()
      pen.fillStyle = INK
      pen.font = '800 92px "DM Sans"'
      pen.textAlign = 'center'
      pen.fillText('To: you', 384, 362)
      pen.font = '500 50px "DM Sans"'
      pen.fillText('From: taxes', 384, 438)
    })
    const thing = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.7, 0.025).translate(0, 0.35, 0), new THREE.MeshStandardMaterial({ map, roughness: 0.9 }))
    thing.castShadow = thing.receiveShadow = true
    return { thing, points: corners(1.1, 0.75, 0.4, 1.25, 0, 0.35), hero: { x: -0.35 }, pose(t) { const p = overshoot(part(t, at, at + 0.4), 1.1); thing.position.set(between(4.5, 1.25, p), 0, 0.35); thing.rotation.set(-0.16, -0.2, 0) } }
  }
  if (role === 'secret') {
    // So blurred that nobody can tell what's on it.
    const map = drawing(20, 14, (pen) => {
      const random = dice(5)
      for (let x = 0; x < 20; x++) for (let y = 0; y < 14; y++) { pen.fillStyle = ['#f0c48c', '#e2ad70', '#d79c5c', '#f7d9ae', '#c98d50', '#e9b97e'][Math.floor(random() * 6)]!; pen.fillRect(x, y, 1, 1) }
    })
    map.magFilter = map.minFilter = THREE.NearestFilter
    map.generateMipmaps = false
    const thing = new THREE.Mesh(new THREE.BoxGeometry(W, H, D).translate(0, H / 2, 0), new THREE.MeshStandardMaterial({ map, roughness: 1 }))
    thing.castShadow = thing.receiveShadow = true
    return { thing, points: corners(W, H, D, 0.85), hero: { x: -0.8 }, pose(t) { const flat = squash(t, at, 0.12); thing.position.set(0.85, falling(t, at, 0.32, 9), 0); thing.scale.set(1 + (1 - flat) * 0.5, flat, 1); thing.visible = t > at - 0.32 } }
  }
  if (role === 'twins' || role === 'crowd') {
    const spots = role === 'twins' ? [[-1.45, 0, -0.5, 0], [1.45, 0, -0.5, 0]] : [[-1.5, 0, -0.4, 0.3], [1.5, 0, -0.5, -0.35], [-0.8, 0, -1.5, 0.1], [0.75, 0, -1.6, -0.2], [-1.2, H, -0.8, 0.5], [1.1, H, -0.9, -0.3], [0, H, -1.4, 0.15], [0.1, H * 2, -1.2, -0.4]] as const
    const thing = new Cartons(spots.length, role === 'twins' ? [TAPES.orange] : [TAPES.pink, TAPES.yellow, TAPES.blue]), up = new THREE.Vector3(0, 1, 0)
    return {
      thing, points: spots.flatMap(([x, y, z]) => corners(W, H, D, x, y, z)),
      pose(t) { spots.forEach(([x, y, z, turn], i) => { const lands = at + i * 0.12, flat = squash(t, lands, 0.12); thing.put(i, { x: x!, y: t < lands - 0.32 ? -60 : y! + falling(t, lands, 0.32, 10), z: z!, turn: new THREE.Quaternion().setFromAxisAngle(up, turn!), high: flat, wide: 1 + (1 - flat) * 0.5 }) }) },
    }
  }
  return role === 'tiny' ? { thing: new THREE.Group(), points: corners(W * 1.5, H * 1.6, D), hero: { size: 0.42 }, pose() {} } : null
}

export function actScene(stage: Stage, role: Role, colors: Colors, { headline }: { headline: number }): Scene {
  const hero = new Carton({ face: { eyes: [-0.25, 0.25], mouth: 0.26 } }), landing = 0.5, prop = propFor(role, headline + 0.25), { x = 0, size = 1 } = prop?.hero ?? {}
  const props = new THREE.Group().add(hero, ...(prop ? [prop.thing] : [])), end = MOODS[role]
  let mood: Mood = {}

  return {
    props, colors,
    fit(room) { stage.look(frame(stage, [...corners(W, H, D, x), ...(prop?.points ?? [])], room, { turn: role === 'secret' || role === 'twins' ? 8 : 24, high: 14, most: 0.34, down: 0.6, reach: 4 })) },
    pose(t) {
      const flat = squash(t, landing, 0.14), hit = part(t, landing, landing + 0.06) - part(t, landing + 0.16, landing + 0.3), at = headline + (prop && size === 1 ? 0.35 : 0.1), p = overshoot(part(t, at, at + 0.26)), calm = part(t, at, at + 0.2)
      const wide = 1 + (1 - flat) * 0.55, clap = role === 'clap' ? Math.abs(Math.sin(part(t, at, at + 0.9) * Math.PI * 3)) * 0.07 : 0
      hero.position.set(x, falling(t, landing, 0.34, 8) + clap, 0)
      hero.scale.set(wide * size, flat * size, wide * size)
      const { look = [0, 0], turn = [0, 0], lift = [0, 0], open = 1 } = end
      mood = {
        look: [look[0] * calm, look[1] * calm], turn: [turn[0] * p, turn[1] * p], lift: [lift[0] * p, lift[1] * p],
        open: Math.max(0, between(1, open, calm) - 0.75 * hit - (open ? blinkAt(t, landing + 0.45) : 0)),
      }
      hero.face!.pose(mood)
      prop?.pose(t)
    },
    // Whoever sleeps doesn't blink.
    blink(open) { hero.face!.pose({ ...mood, open: Math.min(mood.open ?? 1, open * (mood.open ?? 1)) }) },
  }
}
