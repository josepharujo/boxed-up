import * as THREE from 'three'
import { between, falling, overshoot, part, squash } from '../ease.ts'
import { BOX, Carton } from './carton.ts'
import type { Mood } from './face.ts'
import { blinkAt } from './per-day.ts'
import { COLORS, corners, frame, type Scene } from './scene.ts'
import type { Stage } from './stage.ts'

/** The start page: the box drops in, and then it looks wherever you point. */
export function helloScene(stage: Stage): Scene & { look(x: number, y: number): void } {
  const hero = new Carton({ face: { eyes: [-0.25, 0.25], mouth: 0.26 } }), props = new THREE.Group().add(hero), landing = 0.6
  let mood: Mood = {}, gaze: [number, number] = [0, 0], face = { x: 0, y: 0 }

  return {
    props, colors: COLORS.blue,
    fit(room) {
      stage.look(frame(stage, corners(BOX.wide, BOX.high, BOX.deep), room, { turn: 24, high: 14, most: 0.4, reach: 2.6 }))
      face = stage.where(new THREE.Vector3(0, BOX.high * 0.55, BOX.deep / 2))
    },
    pose(t) {
      const flat = squash(t, landing, 0.14), hit = part(t, landing, landing + 0.06) - part(t, landing + 0.16, landing + 0.3), up = overshoot(part(t, landing + 0.55, landing + 0.8))
      hero.position.y = falling(t, landing, 0.34, 5)
      hero.scale.set(1 + (1 - flat) * 0.55, flat, 1 + (1 - flat) * 0.55)
      mood = { look: gaze, open: 1 - 0.75 * hit - blinkAt(t, landing + 0.4), turn: [between(0, 8, up), between(0, 2, up)], lift: [1.2 * up, 0] }
      hero.face!.pose(mood)
    },
    look(x, y) {
      const dx = x - face.x, dy = face.y - y, far = Math.max(140, Math.hypot(dx, dy))
      gaze = [(dx / far) * 1.3, (dy / far) * 1.1]
      hero.face!.pose((mood = { ...mood, look: gaze, open: 1 }))
    },
    blink(open) { hero.face!.pose({ ...mood, open }) },
  }
}
