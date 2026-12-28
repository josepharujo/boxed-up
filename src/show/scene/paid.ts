import * as THREE from 'three'
import type { PaidBeats } from '../beats.ts'
import { between, falling, overshoot, part, slowDown, smooth, speedUp, squash } from '../ease.ts'
import type { PaidWords } from '../words/paid.ts'
import { BOX, Carton } from './carton.ts'
import type { Mood } from './face.ts'
import { blinkAt } from './per-day.ts'
import { lengthOf, Receipt } from './receipt.ts'
import { COLORS, corners, frame, type Room, type Scene } from './scene.ts'
import type { Colors, Stage, View } from './stage.ts'

// What you paid: the box reads out the whole year, and the receipt comes out of its mouth.

const { wide: W, high: H, deep: D } = BOX
const EDGE = D / 2 + 0.012, SHELF = '#f2589c', PAPER = 0.8
/** The receipt of a single day stands somewhere else. */
export const DAY = { colors: COLORS.blue, shelf: '#4db3ef' }

/** The box as it stands on its shelf. The Vine twist starts with exactly the same picture. */
export function shelf(stage: Stage, color = SHELF): { hero: Carton; front: THREE.Group; edge: number } {
  const hero = new Carton({ face: { eyes: [-0.27, 0.27], y: 0.61, mouth: 0.86 } }), front = new THREE.Group()
  const sheet = new THREE.PlaneGeometry(80, 40).translate(0, -20, EDGE), shade = new THREE.Mesh(sheet, stage.shade())
  shade.position.z = 0.002
  shade.receiveShadow = true
  front.add(new THREE.Mesh(sheet, stage.paint(color)), shade)
  return { hero, front, edge: EDGE }
}

/** The view leaves enough room for the whole receipt. */
export const shelfView = (stage: Stage, room: Room, receipt: PaidWords['receipt'], slot: number): View =>
  frame(stage, [...corners(W, H, D), new THREE.Vector3(0, slot - lengthOf(receipt, PAPER) - 0.05, D / 2)], room, { turn: 0, high: 13, most: 0.4, down: 0, reach: 2.7 })

export function paidScene(stage: Stage, { receipt: lines }: Pick<PaidWords, 'receipt'>, { prints, drama, headline }: PaidBeats, look = { colors: COLORS.pink as Colors, shelf: SHELF }): Scene {
  const { hero, front, edge } = shelf(stage, look.shelf), slot = hero.face!.mouthAt, paper = new Receipt(lines, PAPER, D / 2, slot)
  const props = new THREE.Group().add(hero, front, paper), landing = 0.42
  let mood: Mood = {}

  /** How much paper is out. */
  const printed = (t: number) => prints.reduce((out, { from, to }, i) => between(out, paper.stops[i]!, i === prints.length - 1 ? slowDown(part(t, from, to)) : part(t, from, to)), 0)

  return {
    props, edge,
    colors: look.colors,
    fit(room) { stage.look(shelfView(stage, room, lines, slot)) },
    pose(t) {
      const busy = prints.some(({ from, to }) => t > from && t < to), rattle = busy ? Math.sin(t * 95) : 0
      front.position.y = (1 - slowDown(part(t, 0, 0.3))) * -5
      const flat = squash(t, landing), done = squash(t, prints.at(-1)!.to, 0.09)
      hero.position.y = falling(t, landing, 0.32, 5)
      hero.scale.set((1 + (1 - flat * done) * 0.5) * (1 + rattle * 0.004), flat * done * (1 - Math.abs(rattle) * 0.012), 1)
      paper.pose(printed(t), t < headline + 1 ? t * 5 : (headline + 1) * 5)

      const hit = part(t, landing, landing + 0.06) - part(t, landing + 0.16, landing + 0.3), work = part(t, 0.7, 0.9) - part(t, headline, headline + 0.12)
      const gasp = drama ? part(t, drama.from, drama.from + 0.14) : 0, up = overshoot(part(t, headline, headline + 0.22))
      const down = work * (1 - (drama ? part(t, drama.from, drama.from + 0.1) - part(t, drama.to, drama.to + 0.1) : 0))
      mood = {
        look: [0, -1.1 * down],
        open: 1 - 0.8 * hit - blinkAt(t, drama ? drama.from + 0.75 : 0.6) - blinkAt(t, headline + 0.95),
        turn: [between(-7 * work, 9, up) + 6 * gasp * (1 - up), between(7 * work, -9, up) - 6 * gasp * (1 - up)],
        lift: [between(0.8 * gasp, 0.7, up), between(0.8 * gasp, 0.7, up)],
      }
      hero.face!.pose(mood)
    },
    // It takes the whole receipt back in, as if nothing had happened.
    leave(p) {
      paper.pose(paper.long * (1 - speedUp(part(p, 0, 0.85))), 0)
      const gulp = Math.sin(part(p, 0.6, 1) * Math.PI)
      hero.scale.set(1 + gulp * 0.05, 1 - gulp * 0.06, 1)
      hero.face!.pose({ look: [0, 0], open: 1, turn: [9 * (1 - smooth(p)), -9 * (1 - smooth(p))], lift: [0.7 * (1 - smooth(p)), 0.7 * (1 - smooth(p))] })
    },
    blink(open) { hero.face!.pose({ ...mood, open }) },
    spots: () => ({ edge: stage.where(new THREE.Vector3(0, 0, EDGE)) }),
  }
}
