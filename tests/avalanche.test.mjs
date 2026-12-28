// The avalanche was recorded ahead of time. This checks the recording with its own math: the boxes lie on the floor and
// not inside of each other, and the one with the face can always be seen.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { perDayBeats, rainAt } from '../src/show/beats.ts'
import { BOX } from '../src/show/scene/carton.ts'
import { heap, Peanuts } from '../src/show/scene/peanuts.ts'
import { falls, FRAMES, LAYOUTS, poseAt, TOWER } from '../src/show/scene/pile.ts'
import { MOST_BOXES } from '../src/show/words/per-day.ts'

const { wide: W, high: H, deep: D } = BOX, HALF = [W / 2, H / 2, D / 2]
const minus = (a, b) => a.map((v, i) => v - b[i])
/** Turns a point by a rotation, or back again. */
function turn([x, y, z], [qx, qy, qz, qw], way = 1) {
  const [a, b, c] = [qx * way, qy * way, qz * way], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x)
  return [x + qw * tx + b * tz - c * ty, y + qw * ty + c * tx - a * tz, z + qw * tz + a * ty - b * tx]
}
const cornersOf = ([x, y, z, ...q]) => [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => turn([a * HALF[0], b * HALF[1], c * HALF[2]], q).map((v, i) => v + [x, y, z][i]))))

/** Does the straight way from a point to the camera go through this box? */
function isInTheWay([x, y, z, ...q], from, to) {
  const a = turn(minus(from, [x, y, z]), q, -1), way = minus(turn(minus(to, [x, y, z]), q, -1), a)
  let first = 0, last = 1
  for (let i = 0; i < 3; i++) {
    if (Math.abs(way[i]) < 1e-9) { if (Math.abs(a[i]) > HALF[i]) return false; continue }
    const [one, two] = [(-HALF[i] - a[i]) / way[i], (HALF[i] - a[i]) / way[i]].sort((m, n) => m - n)
    first = Math.max(first, one)
    last = Math.min(last, two)
  }
  return first < last
}

for (const [name, layout] of Object.entries(LAYOUTS)) {
  const ways = falls(name), ends = ways.map((way) => way.at(-1)), hero = [layout.hero.x, H / 2, layout.hero.z, 0, Math.sin(layout.hero.turn / 2), 0, Math.cos(layout.hero.turn / 2)]

  test(`${name}: there's a way down for every box, and it starts where it should`, () => {
    assert.equal(ways.length, MOST_BOXES - 1)
    for (const pose of ways.flat()) assert.ok(pose.every(Number.isFinite) && Math.abs(Math.hypot(...pose.slice(3)) - 1) < 1e-3)
    // The first ones stand on top of each other, on the box with the face.
    ways.slice(0, TOWER - 1).forEach(([[x, y, z]], i) => assert.ok(Math.hypot(x - layout.hero.x, z - layout.hero.z) < 0.15 && Math.abs(y - H * (i + 1.5)) < 0.05))
    for (const [[, y]] of ways.slice(TOWER - 1)) assert.ok(y > 8, 'it would appear out of nowhere')
    // Nothing jumps. The fastest box needs a tenth of a second for its own height or so.
    for (const way of ways) way.forEach((pose, i) => { if (i) assert.ok(Math.hypot(...minus(pose, way[i - 1]).slice(0, 3)) < 0.9) })
  })

  test(`${name}: every box lies on the floor or on another one`, () => {
    for (const end of ends) assert.ok(Math.min(...cornersOf(end).map(([, y]) => y)) > -0.05, 'it sticks in the floor')
    // Two boxes may touch, but the middle of one is never inside of another one.
    for (const [i, a] of [hero, ...ends].entries()) for (const b of [hero, ...ends].slice(i + 1)) assert.ok(Math.hypot(...minus(a, b).slice(0, 3)) > H * 0.9, 'two boxes are in the same place')
    for (const [x, , z] of ends) assert.ok(Math.abs(x) < layout.side && z < 2.3)
  })

  test(`${name}: nothing ever covers the face, with 10 boxes or with 40`, () => {
    const a = (layout.turn * Math.PI) / 180, e = (layout.high * Math.PI) / 180, camera = [Math.sin(a) * Math.cos(e) * layout.far, 1.2 + Math.sin(e) * layout.far, Math.cos(a) * Math.cos(e) * layout.far]
    for (const x of [-0.4, -0.25, 0, 0.25, 0.4]) for (const y of [0.25, 0.45, 0.6, 0.8]) {
      const point = turn([x, y - H / 2, D / 2 + 0.04], hero.slice(3)).map((v, i) => v + hero[i])
      ends.forEach((end, i) => assert.ok(!isInTheWay(end, point, camera), `box ${i + 2} is in front of the face`))
    }
  })

  test(`${name}: everything has come to rest before the last piece arrives`, () => {
    for (let whole = 10; whole <= MOST_BOXES; whole++) for (const rest of [0, 0.4]) {
      const { lands, late } = perDayBeats({ kind: 'pile', whole, rest }), crash = lands.at(-1)
      ways.slice(0, whole - 1).forEach((way, i) => {
        const isLast = !rest && i === whole - 2, start = i < TOWER - 1 ? crash : rainAt(crash, i + 1)
        if (!isLast) assert.ok(start + (way.length - 1) / FRAMES < late, `box ${i + 2} of ${whole} still moves`)
      })
    }
  })
}

test('in between two frames, a box is in between two poses', () => {
  const [way] = falls('tall'), [a, b, middle] = [poseAt(way, 0), poseAt(way, 1 / FRAMES), poseAt(way, 0.5 / FRAMES)]
  a.slice(0, 3).forEach((value, i) => assert.ok(Math.abs(middle[i] - (value + b[i]) / 2) < 1e-6))
  assert.deepEqual(poseAt(way, 1000), way.at(-1))
  assert.deepEqual(poseAt(way, -1), way[0])
})

test('the packing peanuts in a cut box lie on the floor or on each other, and none sticks through a wall', () => {
  for (const share of [0.16, 0.2, 0.31, 0.5, 0.97]) {
    const left = Math.max(-0.56, -W * share + BOX.wall), all = heap([left, 0], BOX.wall, H * 0.62, D - BOX.wall * 2), nuts = new Peanuts(all.length, ['#ffffff'])
    all.forEach((place, i) => nuts.put(i, place))
    // Every fourth point of the real shape is enough.
    const { array, count } = nuts.geometry.attributes.position, places = nuts.instanceMatrix.array, points = all.map((_, i) => Array.from({ length: Math.ceil(count / 4) }, (_, j) => {
      const m = places.subarray(i * 16, i * 16 + 16), [x, y, z] = array.subarray(j * 12, j * 12 + 3)
      return [0, 1, 2].map((k) => m[k] * x + m[k + 4] * y + m[k + 8] * z + m[k + 12])
    }))
    points.forEach((mine, i) => {
      for (const [x, y, z] of mine) assert.ok(x > left - 0.02 && x < 0.08 && y > BOX.wall - 0.02 && y < H - BOX.wall && Math.abs(z) < D / 2 - BOX.wall + 0.02, `${share}: number ${i} is at ${[x, y, z]}`)
    })
    // From the floor up: whatever touches something that's held is held, too. A whole heap in the air can't hold itself.
    const apart = (i, j) => Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y, all[i].z - all[j].z)
    const touch = (i, j) => apart(i, j) < 0.3 && points[i].some((a) => points[j].some((b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.025))
    const held = points.flatMap((mine, i) => (mine.some(([, y]) => y < BOX.wall + 0.015) ? [i] : []))
    for (const one of held) points.forEach((_, i) => { if (!held.includes(i) && touch(one, i)) held.push(i) })
    assert.equal(held.length, all.length, `${share}: some hang in the air`)
    const closest = Math.min(...all.flatMap((_, i) => all.slice(0, i).map((_, j) => apart(i, j))))
    assert.ok(closest > 0.05, `${share}: two are in the same place, ${closest} apart`)
    assert.ok(all.length > Math.min(share, 0.5) * 80, `${share}: only ${all.length}`)
  }
})
