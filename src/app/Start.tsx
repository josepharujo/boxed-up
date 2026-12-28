import { useEffect, useRef } from 'react'
import { APP_NAME } from '../config.ts'
import { helloScene } from '../show/scene/hello.ts'
import { densityFor, type Stage } from '../show/scene/stage.ts'
import { warmUp } from '../show/warm-up.ts'
import type { ShowData } from '../show/words/index.ts'
import type { Own } from './own-files.ts'
import { Privacy } from './Privacy.tsx'

// The way in.

/** The show that will probably be next. */
type Next = ShowData | (() => ShowData)

interface Props {
  stage: Stage | null
  isCalm: boolean
  own: Own | null
  /** The year that would be shown. */
  year: number | undefined
  says: string
  warm: Next
  onMine: () => void
  onDemo: () => void
  /** The button that was pressed last. After the show, that's where the keyboard goes on. */
  last: string
}

export function Start({ stage, isCalm, own, year, says, warm, onMine, onDemo, last }: Props) {
  const place = useRef<HTMLDivElement>(null)
  useHello(stage, isCalm, place, warm)
  return (
    <main className="start">
      <header>
        <h1>{APP_NAME}</h1>
        <p>Your Amazon year, told by a cardboard box.</p>
      </header>
      <div className="place" ref={place} />
      <div className="ways">
        <button type="button" className="pill" autoFocus={last === 'mine'} onClick={onMine}>{own ? `Open my ${year}` : 'Make mine'}</button>
        <button type="button" className="pill light" autoFocus={last === 'demo'} onClick={onDemo}>Try the demo</button>
        <p className="says" role="status">{says}</p>
      </div>
      <footer><b>Your files never leave this device.</b> No upload and no account. Not affiliated with Amazon. <Privacy /></footer>
    </main>
  )
}

/** Draws the box, and lets it look at the pointer. As soon as it rests, it gets the show ready that will probably be next. */
function useHello(stage: Stage | null, isCalm: boolean, place: { current: HTMLElement | null }, next: Next) {
  const warm = useRef<Next>(undefined), likely = useRef(next)
  likely.current = next
  useEffect(() => {
    document.body.style.backgroundColor = '#8fd6ff'
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#8fd6ff')
    if (!stage) return
    const scene = helloScene(stage)
    let frame = 0, t = isCalm ? 99 : 0, last = performance.now(), point: { x: number; y: number } | null = null, isStill = false, blink = 5, isHere = true
    const fit = () => {
      const { left, top, right, bottom } = place.current!.getBoundingClientRect(), page = place.current!.parentElement!.getBoundingClientRect()
      // As large as the page, not only as the window. Or the box would be cut off where a small one ends.
      stage.resize(page.width, page.height, densityFor(page.width, page.height))
      stage.set(scene)
      scene.fit({ left, top: top + scrollY, right, bottom: bottom + scrollY })
      isStill = false
      // A new size empties the picture. Without this, it would be gone for a moment.
      scene.pose(t)
      stage.draw()
    }
    const watch = new ResizeObserver(fit)
    for (const one of [place.current!, place.current!.parentElement!]) watch.observe(one)
    stage.again = fit
    fit()
    void stage.prepare(scene.props)
    const tick = (at: number) => {
      frame = requestAnimationFrame(tick)
      t += Math.min(0.05, (at - last) / 1000)
      last = at
      if (t < 2.2) { scene.pose(t); stage.draw() }
      else if (!isStill) { scene.pose(99); stage.draw(); isStill = true }
      else if (!stage.refine()) {
        if (warm.current !== likely.current) {
          const year = warm.current = likely.current
          void warmUp(stage, typeof year === 'function' ? year() : year, () => isHere && warm.current === year)
        }
        const since = t - blink, isBlinking = !isCalm && since > 0 && since < 0.18
        if (point) scene.look(point.x, point.y)
        if (isBlinking) scene.blink(1 - Math.sin((since / 0.18) * Math.PI))
        if (point || isBlinking || (since >= 0.18 && since < 0.3)) stage.show()
        if (since >= 0.3) blink = t + 2.4 + ((t * 7.3) % 3)
        point = null
      }
    }
    const see = (event: PointerEvent) => { point = { x: event.pageX, y: event.pageY } }
    addEventListener('pointermove', see)
    frame = requestAnimationFrame(tick)
    return () => {
      isHere = false
      cancelAnimationFrame(frame)
      watch.disconnect()
      removeEventListener('pointermove', see)
      stage.forget(scene.props)
    }
  }, [stage, isCalm, place])
}
