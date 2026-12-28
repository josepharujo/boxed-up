// Boxes fall into the window from outside. With a fixed height, those of a wide picture would pop up in the middle of it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'

// The labels on the boxes are drawn on a canvas, and nobody looks at them here.
const pen = new Proxy({}, { get: (_, name) => (name === 'measureText' ? () => ({ width: 60 }) : /Gradient/.test(String(name)) ? () => ({ addColorStop() {} }) : () => {}), set: () => true })
globalThis.document = { createElement: () => ({ getContext: () => pen, addEventListener() {} }) }
const { Stage } = await import('../src/show/scene/stage.ts'), { perDayScene } = await import('../src/show/scene/per-day.ts'), { perDayBeats } = await import('../src/show/beats.ts'), { Cartons } = await import('../src/show/scene/carton.ts')

/** A stage without a graphics chip. The camera and the view are the real ones. */
function stageOf(width, height) {
  const stage = Object.create(Stage.prototype), parts = { size: { width, height }, camera: new THREE.PerspectiveCamera(20, 1, 0.5, 120), view: null, shades: new Set(), floor: new THREE.Object3D(), renderer: { getPixelRatio: () => 1 }, flood: { other: { value: new THREE.Color() }, from: { value: new THREE.Vector2() }, reach: { value: 0 } } }
  for (const [name, value] of Object.entries(parts)) Object.defineProperty(stage, name, { value, writable: true })
  return stage
}

test('no box can be seen before it falls, however small the picture is', () => {
  const pictures = [...[1, 3, 6, 9].map((whole) => ({ kind: 'stack', whole, rest: 0.5 })), ...[2, 3, 5, 7, 10].map((whole) => ({ kind: 'photo', whole, rest: 0 })), { kind: 'pile', whole: 12, rest: 0.4 }]
  const { put } = Cartons.prototype
  for (const [width, height] of [[390, 844], [320, 568], [844, 390], [1440, 900]]) for (const picture of pictures) {
    const stage = stageOf(width, height), beats = perDayBeats(picture), scene = perDayScene(stage, picture, beats), first = new Map()
    const see = (id, { x, y, z }) => { if (y > -20 && !first.has(id)) first.set(id, Math.round(stage.where(new THREE.Vector3(x, y, z)).y)) }
    Cartons.prototype.put = function (i, place) { see(i, place); return put.call(this, i, place) }
    let face = null
    scene.props.traverse((one) => { if (one.face) face ??= one })
    scene.fit(width < height ? { left: width * 0.06, top: height * 0.33, right: width * 0.94, bottom: height - 85 } : { left: width / 2, top: height * 0.14, right: width * 0.9, bottom: height * 0.9 })
    for (let t = 0; t < beats.end; t += 1 / 30) { scene.pose(t); scene.props.updateMatrixWorld(true); see('face', new THREE.Vector3().setFromMatrixPosition(face.matrixWorld)) }
    Cartons.prototype.put = put
    assert.deepEqual([...first].filter(([, y]) => y > 0), [], `${width} x ${height}, ${JSON.stringify(picture)}`)
  }
})
