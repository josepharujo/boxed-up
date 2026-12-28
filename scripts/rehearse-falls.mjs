// Works out how the boxes of the avalanche fall, and saves it to src/show/scene/falls.ts. The app only plays it back.
// Only needed again when the size of a box changes, or to try for a better avalanche:
//   npm install --no-save @dimforge/rapier3d-compat@0.21.0 && node scripts/rehearse-falls.mjs [seed] [tries]
//
// First, a tower of nine flies apart, all boxes at once. Then every further box is dropped on its own, onto the ones
// that already lie there. That way, the first 12 boxes lie right without the 13th, and one recording works for every
// number of boxes. For each box, many throws are tried, and the best one is kept.
import RAPIER from '@dimforge/rapier3d-compat'
import { fork } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { BOX } from '../src/show/scene/carton.ts'
import { dice } from '../src/show/scene/paper.ts'
import { FRAMES, LAYOUTS, TOWER } from '../src/show/scene/pile.ts'

const MOST = 40, STEPS = 240, GRAVITY = -36, ROUND = 0.06
const { wide: W, high: H, deep: D } = BOX, half = [W / 2, H / 2, D / 2]
const seed = Number(process.argv[2] ?? 1), tries = Number(process.argv[3] ?? 36), only = process.argv[4]
await RAPIER.init()

const add = (a, b, by = 1) => a.map((v, i) => v + b[i] * by)
const turned = ([x, y, z], { x: qx, y: qy, z: qz, w }) => {
  const a = 2 * (qy * z - qz * y), b = 2 * (qz * x - qx * z), c = 2 * (qx * y - qy * x)
  return [x + w * a + qy * c - qz * b, y + w * b + qz * a - qx * c, z + w * c + qx * b - qy * a]
}
const around = (y) => ({ x: 0, y: Math.sin(y / 2), z: 0, w: Math.cos(y / 2) })
function euler(x, y, z) {
  const [cx, cy, cz, sx, sy, sz] = [Math.cos(x / 2), Math.cos(y / 2), Math.cos(z / 2), Math.sin(x / 2), Math.sin(y / 2), Math.sin(z / 2)]
  return { x: sx * cy * cz + cx * sy * sz, y: cx * sy * cz - sx * cy * sz, z: cx * cy * sz + sx * sy * cz, w: cx * cy * cz - sx * sy * sz }
}

function room(layout, lying) {
  const world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 })
  world.timestep = 1 / STEPS
  const wall = (x, y, z, hx, hy, hz, rub) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(rub))
  wall(0, -1, 0, 40, 1, 40, 0.7)
  if (layout.isWalled) for (const side of [-1, 1]) wall(side * (layout.side + 1), 20, 0, 1, 40, 40, 0.25)
  wall(0, 20, -2.6 - 1, 40, 40, 1, 0.3)
  const shape = () => RAPIER.ColliderDesc.roundCuboid(half[0] - ROUND, half[1] - ROUND, half[2] - ROUND, ROUND).setFriction(0.5).setRestitution(0.12)
  const fixed = [{ p: [layout.hero.x, H / 2, layout.hero.z], r: around(layout.hero.turn) }, ...lying]
    .map(({ p, r }) => world.createCollider(shape().setTranslation(...p).setRotation(r)))
  return { world, shape, fixed }
}

/** Can the camera see the whole face, and is the place of the last piece free? */
function isGood(layout, boxes) {
  const { hero, late, turn, high, far, side } = layout, world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  for (const { p, r } of boxes) world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setTranslation(...p).setRotation(r))
  world.step()
  const a = (turn * Math.PI) / 180, e = (high * Math.PI) / 180, camera = [Math.sin(a) * Math.cos(e) * far, 1.2 + Math.sin(e) * far, Math.cos(a) * Math.cos(e) * far]
  const isFree = (from) => {
    const way = add(camera, from, -1), long = Math.hypot(...way)
    return !world.castRay(new RAPIER.Ray(...[from, way.map((v) => v / long)].map(([x, y, z]) => ({ x, y, z }))), long, true)
  }
  let good = true
  for (let x = -0.55; good && x <= 0.56; x += 0.1) for (let y = 0.16; good && y <= 0.94; y += 0.13) good = isFree(add([hero.x, 0, hero.z], turned([x, y, D / 2 + 0.03], around(hero.turn))))
  for (let x = -0.75; good && x <= 0.76; x += 0.25) for (const y of [0.1, 0.5, 0.95]) for (const z of [-0.5, 0, 0.5]) good &&= isFree([late.x + x, y, late.z + z])
  good &&= boxes.every(({ p }) => Math.abs(p[0]) < side && p[2] < 2.3 && p[2] > -2.6)
  world.free()
  return good
}

const poseOf = (body) => { const p = body.translation(), r = body.rotation(); return { p: [p.x, p.y, p.z], r: { x: r.x, y: r.y, z: r.z, w: r.w } } }
/** How crooked a box lies. A pile where everything lies flat isn't an avalanche. */
const crooked = ({ r }) => { const up = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => Math.abs(turned(v, r)[1])); return 1 - Math.max(...up) }

function play(layout, lying, bodies, seconds) {
  const { world, shape } = room(layout, lying)
  const all = bodies.map(({ p, r, v, w }) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...p).setRotation(r).setLinvel(...v).setAngvel({ x: w[0], y: w[1], z: w[2] }).setCcdEnabled(true))
    world.createCollider(shape(), body)
    return { body, way: [poseOf(body)] }
  })
  for (let frame = 1; frame <= seconds * FRAMES; frame++) {
    for (let i = 0; i < STEPS / FRAMES; i++) world.step()
    for (const one of all) one.way.push(poseOf(one.body))
  }
  const still = all.every(({ body }) => { const v = body.linvel(), w = body.angvel(); return Math.hypot(v.x, v.y, v.z) < 0.06 && Math.hypot(w.x, w.y, w.z) < 0.12 })
  world.free()
  return { ways: all.map(({ way }) => way), still }
}

function rehearse(name) {
  const layout = LAYOUTS[name], random = dice(seed * 100 + (name === 'tall' ? 1 : 2)), spread = (by) => (random() - 0.5) * 2 * by
  let best = null
  for (let i = 0; i < tries * 4; i++) {
    // The last box hits the tower so hard that the others fly apart, one to the left and the next one to the right. Each
    // one gets just the push it needs to land somewhere else.
    const first = random() < 0.5 ? -1 : 1, reach = layout.isWalled ? layout.side - 0.6 : 2.3
    const { ways, still } = play(layout, [], Array.from({ length: TOWER - 1 }, (_, j) => {
      const p = [layout.hero.x + spread(0.07), H * (j + 1.5) + 0.002 * j, layout.hero.z + spread(0.05)], up = 1.6 + j * 0.4
      const long = (up + Math.sqrt(up * up - 2 * GRAVITY * (p[1] - H / 2))) / -GRAVITY
      const to = [(j % 2 ? first : -first) * (0.25 + random() * (reach - 0.25)), 0, -1.9 + random() * 2.5]
      return { p, r: around(layout.hero.turn + spread(0.13)), v: [(to[0] - p[0]) / long, up, (to[2] - p[2]) / long], w: [spread(4), spread(3), spread(4)] }
    }), 2.4)
    const ends = ways.map((way) => way.at(-1))
    if (!still || !isGood(layout, ends)) continue
    // Crooked is good, high up is not, and nothing may still stand there as if it had been stacked.
    const stacked = ends.filter((end) => end.p[1] > H && crooked(end) < 0.02).length
    const score = ends.reduce((sum, end) => sum + Math.min(0.2, crooked(end)) * 5 + (end.p[2] > 0.4 ? 0.25 : 0) - Math.max(0, end.p[1] - 1.3) * 2, 0) - stacked * 0.6
    if (!best || score > best.score) best = { score, ways, ends }
  }
  if (!best) throw new Error(`${name}: no good way for the tower to fall. Try another seed.`)
  console.log(name, 'tower', best.score.toFixed(2))
  const ways = [...best.ways], lying = [...best.ends]
  while (lying.length < MOST - 1) {
    let next = null
    for (let i = 0; i < tries * (next ? 1 : 4); i++) {
      if (next && i >= tries) break
      const x = layout.isWalled ? spread(layout.side - 0.8) : (spread(1) + spread(1) + spread(1)) * 0.85
      const { ways: [way], still } = play(layout, lying, [{ p: [x, 10.5, -0.7 + spread(1.2)], r: euler(spread(0.8), spread(1.6), spread(0.8)), v: [spread(1.2), -11, spread(1)], w: [spread(5), spread(4), spread(5)] }], 1.9)
      const end = way.at(-1)
      if (!still || !isGood(layout, [...lying, end])) continue
      const score = -end.p[1] - Math.abs(end.p[0]) * (layout.isWalled ? 0.05 : 0.4) - Math.abs(end.p[2] + 0.3) * 0.12 + Math.min(0.2, crooked(end)) * 5
      if (!next || score > next.score) next = { score, way, end }
    }
    if (!next) throw new Error(`${name}: found no place for box ${lying.length + 2}`)
    ways.push(next.way)
    lying.push(next.end)
  }
  console.log(name, 'highest for 12, 20, 31, 40:', [12, 20, 31, 40].map((n) => Math.max(...lying.slice(0, n - 1).map(({ p }) => p[1])).toFixed(1)).join(', '))
  return ways
}

/** Cuts off what doesn't move anymore, and writes every pose as the difference to the one before. */
function packed(ways) {
  const out = [ways.length]
  for (const way of ways) {
    const frames = way.map(({ p, r }) => { const flip = r.w < 0 ? -1 : 1; return [...p.map((v) => Math.round(v * 1500)), ...[r.x, r.y, r.z].map((v) => Math.round(v * flip * 16000))] })
    let long = frames.length
    while (long > 2 && frames[long - 2].every((v, i) => Math.abs(v - frames.at(-1)[i]) <= (i < 3 ? 6 : 60))) long--
    frames.splice(long - 1, frames.length - long)
    out.push(frames.length)
    let before = [0, 0, 0, 0, 0, 0]
    for (const frame of frames) { out.push(...frame.map((v, i) => v - before[i])); before = frame }
  }
  if (out.some((v) => Math.abs(v) > 32767)) throw new Error('A number is too large to save.')
  return Buffer.from(Int16Array.from(out).buffer).toString('base64')
}

if (only) {
  process.send(packed(rehearse(only)))
  process.exit()
}
// Each layout gets its own process, so both are done at the same time.
const done = await Promise.all(Object.keys(LAYOUTS).map((name) => new Promise((resolve, reject) => {
  const work = fork(fileURLToPath(import.meta.url), [seed, tries, name].map(String))
  work.on('message', (text) => resolve([name, text]))
  work.on('exit', (code) => code && reject(new Error(`${name} didn't work out. Try another seed.`)))
})))
writeFileSync(new URL('../src/show/scene/falls.ts', import.meta.url), `// Made by scripts/rehearse-falls.mjs. Every number is a pose of a box, as the difference to the one before.
export const FALLS = {
${done.map(([name, text]) => `  ${name}: '${text}',`).join('\n')}
}
`)
console.log(done.map(([name, text]) => `${name}: ${Math.round(text.length / 1024)} KB`).join(', '))
