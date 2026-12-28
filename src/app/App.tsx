import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { countYear, usual, type Settings } from '../data/index.ts'
import { demo } from '../demo/numbers.ts'
import { Share } from '../share/Share.tsx'
import { Carton } from '../show/scene/carton.ts'
import { COLORS } from '../show/scene/scene.ts'
import { Stage } from '../show/scene/stage.ts'
import { Show } from '../show/Show.tsx'
import { noChoices, type Choices, type ShowData } from '../show/words/index.ts'
import { Files } from './Files.tsx'
import { ADD_AGAIN, answer as answered, dropped, nothing, reader, whatToShow } from './own-files.ts'
import { Review } from './Review.tsx'
import { erase, load, save } from './saved.ts'
import { Start } from './Start.tsx'
import './app.css'

/** Whether nothing should move. Some people only change that when the show has made them dizzy. */
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const whenCalmChanges = (changed: () => void) => { calm.addEventListener('change', changed); return () => calm.removeEventListener('change', changed) }

type Screen = 'start' | 'files' | 'review' | 'show' | 'share'
const GROUNDS: Partial<Record<Screen, string>> = { files: COLORS.yellow.ground, review: COLORS.teal.ground, share: COLORS.pink.ground }
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

/** For tests and for trying things out: `#demo=6` is a demo with six packages a day, and `#only=paid,twist` leaves out the
 * other slides. */
const wish = (name: string) => new URLSearchParams(location.hash.slice(1)).get(name)
const demoYear = () => demo(Number(wish('demo')) || undefined)

/** One stage for everything. The start page and all the slides are drawn on it, so nothing has to load in between. */
export function App() {
  const canvas = useRef<HTMLCanvasElement>(null), isCalm = useSyncExternalStore(whenCalmChanges, () => calm.matches)
  const [stage, setStage] = useState<Stage | null>()
  const [answer, setAnswer] = useState(nothing), [files] = useState(() => reader(setAnswer)), { own, says, read } = answer
  const [changes, setChanges] = useState<Partial<Settings>>({}), [ownChoices, setOwnChoices] = useState<Choices>(noChoices)
  const [isKept, setKept] = useState(false), [example, setExample] = useState<ShowData | null>(null), [only, setOnly] = useState<string[]>(), [note, setNote] = useState('')
  // The demo has choices of its own, or somebody would find its answers in their own show.
  const [tried, setTried] = useState<Choices>(noChoices), choices = example ? tried : ownChoices
  const { screen, go, back } = useScreens(own !== null), [last, setLast] = useState('')

  const settings = useMemo((): Settings | null => (own ? { ...usual(own.open), ...changes, year: changes.year && own.years.includes(changes.year) ? changes.year : own.open } : null), [own, changes])
  const year = useMemo(() => (own && settings ? countYear(own.library, settings, timeZone) : null), [own, settings])
  const data = useMemo((): ShowData | null => {
    if (example) return example
    if (!year) return null
    const { review: _, ...slides } = year
    return { ...slides, isChaos: settings?.privateItems === 'chaos' }
  }, [example, year, settings])

  const change = useCallback((more: Partial<Settings>) => setChanges((now) => ({ ...now, ...more })), [])
  const choose = useCallback((more: Partial<Choices>) => (example ? setTried : setOwnChoices)((now) => ({ ...now, ...more })), [example])
  const play = (isDemo: boolean) => {
    setLast(isDemo ? 'demo' : 'play')
    setTried(noChoices)
    setExample(isDemo ? demoYear() : null)
    setOnly(wish('only')?.split(','))
    setNote('')
    go('show')
  }
  const close = useCallback(() => back(), [back]), finish = useCallback(() => (only ? back() : go('share', true)), [only, back, go])
  const forget = async () => {
    if (!confirm('Delete everything you added? Your own files stay where they are.')) return
    setKept(false)
    await erase()
    files.change(() => nothing)
    setChanges({})
    setOwnChoices(noChoices)
    setNote('Everything is gone.')
    go('start', true)
  }

  // The last orders were taken out, so there's nothing to review.
  useEffect(() => { if (screen === 'review' && !own) go('files', true) }, [screen, own, go])

  const hadFiles = useRef(false)
  // What somebody saved here the last time.
  useEffect(() => {
    void load().then((saved) => {
      if (!saved) return
      setKept(true)
      setChanges(saved.changes)
      setOwnChoices(saved.choices)
      files.change((now) => (now === nothing ? { ...nothing, own: whatToShow(saved.data, saved.answers), read: { ...nothing.read, data: saved.data, answers: saved.answers } } : now))
    })
  }, [files])
  useEffect(() => {
    // Before the saved copy has been read, there's nothing here yet either. That must not delete it.
    if (read.data.sources.length) hadFiles.current = true
    else if (hadFiles.current) { hadFiles.current = false; if (isKept) { setKept(false); void erase() } }
    if (!isKept || !read.data.sources.length) return
    const soon = setTimeout(() => { save({ data: read.data, answers: read.answers, changes, choices: ownChoices }).catch(() => { setKept(false); void erase(); setNote("This browser can't save anything.") }) }, 400)
    return () => clearTimeout(soon)
  }, [isKept, read, changes, ownChoices])

  useEffect(() => {
    let made: Stage | null = null
    // Without 3D there are only words. That still works, and it's the same if the browser can't even draw one box.
    try {
      const stage = new Stage(canvas.current!)
      new Carton({})
      made = stage
    } catch { /* stays null */ }
    setStage(made)
    return () => made?.dispose()
  }, [])

  // On the pages with a lot to read, there's only the color behind it. A phone gives its own bars that color, too.
  useLayoutEffect(() => {
    const ground = GROUNDS[screen]
    stage?.hide(ground !== undefined)
    if (screen !== 'show') scrollTo(0, 0)
    if (!ground) return
    document.body.style.backgroundColor = ground
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', ground)
  }, [screen, stage])

  // Files can be dropped on every page, but not into the middle of the show.
  useEffect(() => {
    const over = (event: DragEvent) => event.preventDefault(), drop = (event: DragEvent) => {
      event.preventDefault()
      if (screen === 'show' || !event.dataTransfer?.types.includes('Files')) return
      files.add(dropped(event.dataTransfer))
      if (screen !== 'files') go('files')
    }
    addEventListener('dragover', over)
    addEventListener('drop', drop)
    return () => { removeEventListener('dragover', over); removeEventListener('drop', drop) }
  }, [screen, files, go])

  return (
    <>
      <canvas ref={canvas} className={screen === 'show' ? 'stage' : 'stage scrolls'} aria-hidden="true" />
      {stage !== undefined && (
        screen === 'show' && data ? <Show data={data} stage={stage} isCalm={isCalm} choices={choices} onChoose={choose} only={only} onClose={close} onFinish={finish} />
        : screen === 'share' && data ? <Share data={data} stage={stage} choices={choices} onClose={close} onAgain={() => go('show', true)} />
        : screen === 'files' ? <Files answer={answer} add={files.add} tell={(id, how) => files.change((now) => answered(now, id, how))} onNext={() => go('review')} onBack={close} onForget={() => void forget()} />
        : screen === 'review' && own && year && settings ? <Review {...{ own, year, settings, read, change, isKept, last }} note={note || (says === ADD_AGAIN ? says : '')} keep={(isOn) => { setKept(isOn); if (!isOn) void erase() }} replace={files.change} tell={(id, how) => files.change((now) => answered(now, id, how))} onPlay={() => play(false)} onFiles={() => go('files')} onForget={() => void forget()} onBack={close} />
        : <Start stage={stage} isCalm={isCalm} own={own} says={note || (own ? '' : says)} year={year?.year} warm={data ?? demoYear} onMine={() => { setLast('mine'); setNote(''); go(own ? 'review' : 'files') }} onDemo={() => play(true)} last={last} />
      )}
    </>
  )
}

/** To the browser, every screen is a page of its own. So a phone's Back button goes back one screen, and doesn't end the
 * whole visit. `isReady` is false as long as there are no files to show something from. */
function useScreens(isReady: boolean) {
  const [screen, setScreen] = useState<Screen>('start'), now = useRef<Screen>('start'), under = useRef<Screen[]>([]), isGoing = useRef(false), ready = useRef(isReady)
  ready.current = isReady
  const show = (next: Screen) => { now.current = next; setScreen(next) }
  /** With `instead`, the new screen takes the place of this one. */
  const go = useCallback((next: Screen, instead = false) => {
    if (next === 'start') under.current = []
    else if (!instead) under.current.push(now.current)
    show(next)
    try { if (instead) history.replaceState(next, ''); else if (history.state !== next) history.pushState(next, '') } catch { /* then Back leaves the page, as it always did */ }
  }, [])
  const back = useCallback(() => {
    const from = now.current
    show(under.current.pop() ?? 'start')
    if (history.state === from && !isGoing.current) { isGoing.current = true; history.back() }
  }, [])
  useEffect(() => {
    const popped = () => {
      // After a screen was closed, the browser takes a moment to go back. By then, the next one can be on already.
      if (isGoing.current) {
        isGoing.current = false
        try { if (now.current !== 'start' && history.state !== now.current) history.pushState(now.current, '') } catch { /* see above */ }
        return
      }
      const wanted = (['files', 'review', 'show', 'share'] as const).find((one) => one === history.state) ?? 'start', known = under.current.lastIndexOf(wanted)
      if (known >= 0) under.current.length = known
      // Forward, or a page from before a reload. The show and the card need to know whose they are.
      show(wanted === 'files' || (wanted === 'review' && ready.current) || (known >= 0 && wanted !== 'review') ? wanted : 'start')
    }
    addEventListener('popstate', popped)
    return () => removeEventListener('popstate', popped)
  }, [])
  return { screen, go, back }
}
