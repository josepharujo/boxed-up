import type { Stage } from './scene/stage.ts'
import { makeSlides } from './slides.tsx'
import type { ShowData } from './words/index.ts'

/** The graphics chip needs some time before it can draw something for the first time. This gets the pictures of a year
 * ready, one after another, while nobody is waiting for them. */
export async function warmUp(stage: Stage, data: ShowData, isNeeded: () => boolean): Promise<void> {
  for (const { picture } of makeSlides(data, { isDrawn: true, isCalm: false })) {
    if (!isNeeded()) return
    const { props } = picture(stage)
    await stage.prepare(props)
    stage.forget(props)
  }
}
