import { motion, useMotionValue, useTransform, type MotionStyle, type MotionValue } from 'motion/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { timingsOf } from './beats.ts'
import { part, slowDown } from './ease.ts'
import { Icon } from './Icon.tsx'
import { Player, WIPE } from './player.ts'
import { Projector, REST } from './projector.ts'
import type { Room } from './scene/scene.ts'
import type { Stage } from './scene/stage.ts'
import { makeSlides, type Slide } from './slides.tsx'
import type { Choices, ShowData } from './words/index.ts'
import './show.css'

// The show: slides one after another, full screen. The words are web text, and the pictures are drawn on the stage
// behind them. Tap, click, swipe or use the keys.

/** A finger that rests for this long stops the time. Some people tap slowly, so it can still be a tap for a moment. */
const HOLD = 260, SLOW = 500
/** How far a swipe goes, and how wide the left edge is that goes back. */
const SWIPE = 44, EDGE = 110
/** In a high window this small, such as a phone at 200 percent, there's only room for the words. */
const LOW = 300
/** A picture needs at least this much height. The words don't always leave it, such as on a phone at 150 percent. */
const LEAST = 100

interface Props {
  data: ShowData
  /** Null if the browser can't draw in 3D. Then there are only words. */
  stage: Stage | null
  isCalm: boolean
  choices: Choices
  onChoose: (change: Partial<Choices>) => void
  /** Only these slides. */
  only?: string[] | undefined
  onClose: () => void
  /** The last slide is over. */
  onFinish: () => void
}

export function Show({ data, stage, isCalm, choices, onChoose, only, onClose, onFinish }: Props) {
  const slides = useMemo(() => makeSlides(data, { isDrawn: stage !== null, isCalm, choices, only }), [data, stage, isCalm, choices, only])
  // What they say when there's no room for the picture. Then they don't talk about it either.
  const plain = useMemo(() => makeSlides(data, { isDrawn: false, isCalm, choices, only }), [data, isCalm, choices, only])
  // Whoever turns off movement in the middle of the show stays on the same slide.
  const latest = useRef(0), player = useMemo(() => new Player(timingsOf(slides), isCalm, latest.current), [slides, isCalm])
  const [{ index, isPaused, isOver }, setNow] = useState({ index: 0, isPaused: false, isOver: false })
  const [spots, setSpots] = useState<Record<string, { x: number; y: number }>[]>([]), [tops, setTops] = useState<number[]>([]), [low, setLow] = useState<boolean[]>([])
  // What somebody has guessed. It stands at the top of the slide with the answer.
  const [guesses, setGuesses] = useState<Record<string, string>>({})
  const time = useMotionValue(player.time), out = useMotionValue(0), progress = useMotionValue(0), wipe = useMotionValue('circle(0px)')
  const root = useRef<HTMLElement>(null), copies = useRef<HTMLDivElement>(null), spoken = useRef<HTMLParagraphElement>(null), tapped = useRef<{ x: number; y: number } | null>(null)
  const slide = slides[index]!, next = slides[index + 1], isLow = low[index] ?? false, { Text, small, text, ask } = isLow ? plain[index]! : slide, guess = slides[index - 1]?.waits && guesses[slides[index - 1]!.id]

  useEffect(() => {
    const projector = stage && new Projector(stage, slides, isCalm), html = root.current!
    const show = () => {
      time.set(player.time)
      latest.current = player.slide
      setNow({ index: player.slide, isPaused: player.isPaused, isOver: player.isOver })
    }
    player.changed = show
    show()

    const fit = () => {
      const { width, height } = html.getBoundingClientRect(), clear = html.querySelector('.next')!.getBoundingClientRect().top - 10
      html.style.setProperty('--clear', `${clear}px`)
      const buttons = html.querySelector('.buttons > :nth-child(2)')!.getBoundingClientRect(), under = buttons.bottom + 6, all = [...copies.current!.children]
      // On a wide screen, the words go between the buttons and the small print. If they don't fit there, they need all the room.
      const places = all.map((copy) => { const words = copy.querySelector('.words')!.getBoundingClientRect(); return { ...words.toJSON() as DOMRect, last: ((copy.querySelector('.asks') ?? copy.querySelector('.small'))?.getBoundingClientRect().top ?? height - 8) - 4 - words.height } })
      const rooms = all.map((copy) => ({ ...roomFor(copy, width, height, buttons.left - 8), clear })), isWide = width > height
      const isTooLow = rooms.map(({ top, bottom }, i) => (isWide ? places[i]!.last < under : height < LOW) || bottom - top < (stage ? LEAST : 0))
      setLow(isTooLow)
      projector?.fit(width, height, rooms.map((room, i) => (isTooLow[i] ? undefined : room)))
      const found: Record<string, { x: number; y: number }>[] = slides.map(({ hasSpots }, i) => (hasSpots && !isTooLow[i] && projector?.spots(i)) || {})
      setSpots(found)
      // On a wide screen, the words are next to the picture. If that has an edge, they belong above it and not across it.
      setTops(places.map(({ top, last, height: high }, i) => {
        const edge = found[i]!.edge
        return isWide ? Math.max(under, Math.min(top, last, edge ? edge.y - height * 0.025 - high : top)) : top
      }))
      // A new size empties the picture. Without this, it would be gone for a moment.
      projector?.draw(player, 0)
    }
    projector?.prepare(0)
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(html)

    let frame = 0, last = performance.now(), wasOver = player.isOver, shown = ''
    const tick = (at: number) => {
      // First of all, so the show goes on even if something goes wrong with this one.
      frame = requestAnimationFrame(tick)
      const took = Math.max(0, (at - last) / 1000)
      last = at
      // After a hiccup, nothing may be skipped.
      player.tick(Math.min(0.1, took))
      if (player.isOver !== wasOver) { wasOver = player.isOver; show() }
      const { leaving, slide: i, now: { leave } } = player, { exit, turnsAt = 0 } = slides[i]!
      time.set(player.time)
      const { ground } = slides[player.time < turnsAt ? i - 1 : i]!.colors
      if (ground !== shown) {
        shown = ground
        document.querySelector('meta[name=theme-color]')?.setAttribute('content', ground)
        document.body.style.backgroundColor = ground
      }
      progress.set(player.progress)
      out.set(leaving === null ? 0 : part(leaving, 0, exit || WIPE))
      if (leaving !== null && leaving > leave - WIPE && !slides[i + 1]?.continues) {
        const { width, height } = html.getBoundingClientRect(), { x, y } = tapped.current ?? { x: width - 52, y: height - 56 }
        const far = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 4
        wipe.set(`circle(${(slowDown(part(leaving, leave - WIPE, leave)) * far).toFixed(1)}px at ${x}px ${y}px)`)
      }
      // Starting the first slide over while it leaves doesn't bring another slide, so nothing else takes this away.
      if (leaving === null && i === 0) wipe.set('circle(0px)')
      projector?.draw(player, took)
    }
    frame = requestAnimationFrame(tick)

    const press = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      // Holding a key down is not the same as pressing it again and again.
      if (event.repeat && /^(Arrow(Left|Right)|Page.*|Enter| )$/.test(event.key)) return event.preventDefault()
      tapped.current = null
      if (event.key === 'ArrowRight' || event.key === 'PageDown') player.next()
      else if (event.key === 'ArrowLeft' || event.key === 'PageUp') player.back()
      else if ((event.key === ' ' || event.key === 'Enter') && event.target instanceof HTMLButtonElement) return
      else if (event.key === ' ') player.toggle()
      else if (event.key === 'Escape') onClose()
      else return
      event.preventDefault()
    }
    addEventListener('keydown', press)
    // Zoomed in with two fingers, one finger moves the picture around, and swipes have to wait.
    const zoom = () => { html.style.touchAction = visualViewport!.scale > 1.01 ? 'auto' : '' }
    visualViewport?.addEventListener('resize', zoom)
    zoom()
    // This is what a screen reader begins with.
    spoken.current!.focus({ preventScroll: true })
    return () => {
      cancelAnimationFrame(frame)
      watch.disconnect()
      removeEventListener('keydown', press)
      visualViewport?.removeEventListener('resize', zoom)
      projector?.dispose()
    }
  }, [slides, player, stage, isCalm, onClose, time, out, progress, wipe])

  // Without a picture, there's only the color of the page. A phone gives its own bars that color, too.
  useLayoutEffect(() => {
    stage?.hide(isLow)
    return () => stage?.hide(false)
  }, [stage, isLow])

  // The color that covered everything goes away as soon as the next slide is there.
  useLayoutEffect(() => {
    wipe.set('circle(0px)')
    tapped.current = null
  }, [slide, wipe])

  const choose = (value: string) => {
    tapped.current = null
    if (slide.id === 'categories') onChoose({ by: value as Choices['by'] })
    else if (slide.id === 'crazy') onChoose({ crazy: value || null })
    else {
      setGuesses({ ...guesses, [slide.id]: value })
      player.answered()
    }
  }
  const touch = useTouch(player, tapped)
  // A slide that goes on where the one before it ended has its words in exactly the same place.
  const top = tops[slide.continues ? index - 1 : index]
  return (
    <section className={isLow ? 'show low' : 'show'} ref={root} aria-roledescription="slideshow" aria-label="Your year" {...touch}>
      <div className="copy" key={index} tabIndex={isLow ? 0 : undefined}>
        <div className="words" aria-hidden="true" style={top === undefined ? undefined : { top, transform: 'none' }}><Text time={time} out={out} /></div>
        {ask && <div className="asks" role="group" aria-label="Choose">{ask.options.map(({ label, value, isOn }) => <button type="button" key={value} aria-pressed={isOn} onClick={() => choose(value)}>{label}</button>)}</div>}
        {small && <Fade className="small" time={time} at={slide.beats.small}>{small}</Fade>}
      </div>
      {guess && <Fade className="guess" time={time} at={slide.beats.mark}>Your guess: {guess}</Fade>}
      {slide.tags && Object.entries(slide.tags).map(([spot, { label, amount }]) => {
        const at = spots[index]?.[spot]
        return at && <Fade key={spot} className={`tag ${spot}`} time={time} at={slide.beats.mark} place={at}><span>{label}</span> <b>{amount}</b></Fade>
      })}
      {next && <motion.div className="wipe" style={{ clipPath: wipe, backgroundColor: next.colors.ground }} />}

      <div className={slides.length > 8 ? 'bars many' : 'bars'} aria-hidden="true">{slides.map(({ id }, i) => <i key={id}><Bar part={i === index ? progress : i < index ? 1 : 0} /></i>)}</div>
      {/* The words come and go in pieces, so a screen reader gets all of them at once. This lies right over them, for
          everybody who finds things by touching the screen. */}
      <p className="spoken" role="status" tabIndex={-1} ref={spoken}>{`${index + 1} of ${slides.length}. ${text}${stage && !isLow ? ` ${slide.described}` : ''}`}</p>
      {slide.lines && <ul className="unseen" aria-label="Receipt">{slide.lines.map((line) => <li key={line}>{line}</li>)}</ul>}
      <div className="buttons">
        <button type="button" className="round light" onClick={() => { player.back(); if (!player.slide) spoken.current!.focus() }} aria-label="Back" disabled={index === 0}><Icon name="back" /></button>
        {!isCalm && <button type="button" className="round light pause" onClick={() => player.toggle()} aria-label={isPaused ? 'Play' : 'Pause'}><Icon name={isPaused ? 'play' : 'pause'} /></button>}
        <button type="button" className="round light" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
      </div>
      <button type="button" className="round next" onClick={() => (isOver ? onFinish() : player.next())} aria-label={isOver ? 'Finish' : 'Next'}><Icon name={isOver ? 'done' : 'next'} /></button>

      {/* Invisible copies of all slides as they end, to find out how much room each picture gets. */}
      <div className="copies" aria-hidden="true" ref={copies}>{slides.map((one) => <Copy key={one.id} {...one} />)}</div>
    </section>
  )
}

/** Taps, swipes, and holding a finger on the screen to stop the time. */
function useTouch(player: Player, tapped: { current: { x: number; y: number } | null }) {
  const press = useRef<{ x: number; y: number; at: number; timer: number } | null>(null), isLeftOn = useRef(false)
  const stop = () => {
    const now = press.current
    if (now) clearTimeout(now.timer)
    press.current = null
    player.isHeld = false
    return now
  }
  return {
    onPointerDown(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest('button')) return
      press.current = { x: event.clientX, y: event.clientY, at: event.timeStamp, timer: window.setTimeout(() => { player.isHeld = true }, HOLD) }
    },
    onPointerUp({ clientX: x, clientY: y, timeStamp, pointerType }: PointerEvent) {
      const from = stop()
      if (!from) return
      const dx = x - from.x, dy = y - from.y, isSwipe = pointerType !== 'mouse' && Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.3
      if (!isSwipe && (Math.hypot(dx, dy) > 14 || timeStamp - from.at > SLOW)) return
      tapped.current = isSwipe ? null : { x, y }
      // The show begins with nothing to go back to, so a tap on the left is a tap like any other. Whoever goes on with a
      // left thumb there does the same on the next slides, until there's a tap somewhere else.
      const isLeft = !isSwipe && x < Math.min(EDGE, window.innerWidth * 0.28)
      isLeftOn.current = isLeft && (isLeftOn.current || (player.slide === 0 && !player.isReturn))
      if (isSwipe ? dx > 0 : isLeft && !isLeftOn.current) player.back()
      else player.next()
    },
    onPointerCancel: stop,
    onPointerLeave: stop,
  }
}

function Bar({ part }: { part: MotionValue<number> | number }) {
  return <motion.b style={{ scaleX: part }} />
}

/** Something that fades in, and says nothing to a screen reader. That hears the whole slide at once. */
function Fade({ time, at, place, className, children }: { time: MotionValue<number>; at: number; place?: { x: number; y: number }; className: string; children: React.ReactNode }) {
  const opacity = useTransform(time, (t) => part(t, at, at + 0.25))
  return <motion.div className={className} aria-hidden="true" style={{ opacity, ...(place && { '--x': `${place.x}px`, '--y': `${place.y}px` }) } as MotionStyle}>{children}</motion.div>
}

function Copy({ Text, small, ask }: Slide) {
  const time = useMotionValue(REST), out = useMotionValue(0)
  return <div><div className="words"><Text time={time} out={out} /></div>{ask && <div className="asks">{ask.options.map(({ label, value }) => <button type="button" key={value} tabIndex={-1}>{label}</button>)}</div>}{small && <div className="small">{small}</div>}</div>
}

/** The room that the words leave for the picture: under them, or next to them on a wide screen. If that's a low one, such
 * as a phone on its side, the picture stays to the left of the buttons. */
function roomFor(copy: Element, width: number, height: number, buttons: number): Room {
  const words = copy.querySelector('.words')!.getBoundingClientRect(), small = (copy.querySelector('.asks') ?? copy.querySelector('.small'))?.getBoundingClientRect(), side = width * 0.06
  if (width > height) return { left: words.right + side * 0.4, top: Math.min(90, height * 0.14), right: height < 480 ? buttons : width - side, bottom: height - Math.min(84, height * 0.1) }
  return { left: side, top: words.bottom + height * 0.025, right: width - side, bottom: small ? small.top - height * 0.022 : height - 26 }
}
