import { actScene, type Role } from '../show/scene/act.ts'
import type { Colors, Stage } from '../show/scene/stage.ts'

/** A finished picture of the box, for a page or a card. The stage has to be free, so not while the show is on. */
export function portrait(stage: Stage, role: Role, colors: Colors, width: number, height: number): HTMLCanvasElement {
  const scene = actScene(stage, role, colors, { headline: 1 }), picture = Object.assign(document.createElement('canvas'), { width, height })
  stage.again = () => {}
  stage.resize(width, height, 1)
  stage.set(scene)
  scene.fit({ left: width * 0.08, top: height * 0.06, right: width * 0.92, bottom: height * 0.94 })
  scene.pose(99)
  stage.draw()
  while (stage.refine()) { /* until it's as good as it gets */ }
  picture.getContext('2d')!.drawImage(stage.picture, 0, 0, width, height)
  stage.forget(scene.props)
  return picture
}
