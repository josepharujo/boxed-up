import { motion, useTransform, type MotionValue } from 'motion/react'
import type { ReactNode } from 'react'
import { counted, type PaidBeats, type PerDayBeats, type SaidBeats, type TwistBeats } from './beats.ts'
import { between, overshoot, part, slowDown } from './ease.ts'
import type { Fact, Said } from './words/more.ts'
import type { PaidWords } from './words/paid.ts'
import type { PerDayWords } from './words/per-day.ts'
import { money, wholeMoney, wordsOf, type Piece } from './words/say.ts'
import type { TwistWords } from './words/twist.ts'

// The words on the slides. Like the pictures, they only depend on the time. Every word has its place from the start, even
// when it can't be seen yet, so nothing ever jumps.

export type Time = MotionValue<number>
interface Moment { time: Time; at: number }

/** Pops in at its moment. */
function Pop({ time, at, children }: Moment & { children: ReactNode }) {
  const y = useTransform(time, (t) => `${((1 - overshoot(part(t, at, at + 0.36))) * 0.4).toFixed(3)}em`)
  const opacity = useTransform(time, (t) => part(t, at, at + 0.1))
  return <motion.span className="pop" style={{ y, opacity }}>{children}</motion.span>
}

/** A line under something, drawn by hand. */
function Mark({ time, at, children }: Moment & { children: ReactNode }) {
  const clipPath = useTransform(time, (t) => `inset(-20% ${((1 - slowDown(part(t, at, at + 0.45))) * 102).toFixed(1)}% -20% 0)`)
  return (
    <span className="mark">
      {children}
      <motion.svg viewBox="0 0 200 14" preserveAspectRatio="none" style={{ clipPath }}>
        <path d="M2 8.6C30 4.6 74 2.6 118 3.1c30 .3 57 1 79-.9 1.700 2 .9 4-2 4.400-30 3-64 1.500-97 2.700C66 10.500 34 11.400 5 13 1.500 13.200-.4 9.300 2 8.600Z" />
      </motion.svg>
    </span>
  )
}

/** A sentence, word by word. */
function Sentence({ time, at, mark, pieces, pace = 0.055 }: Moment & { mark: number; pieces: Piece[]; pace?: number }) {
  return wordsOf(pieces).map((word, i) => (
    <span key={i}>
      <Pop time={time} at={at + i * pace}>{word.map((piece, j) => (typeof piece === 'string' ? piece : <Mark key={j} time={time} at={mark}>{piece.mark}</Mark>))}</Pop>{' '}
    </span>
  ))
}

/** Is there only for a while. All of them share the same place. */
function While({ time, from = -1, to = Infinity, children }: { time: Time; from?: number; to?: number; children: ReactNode }) {
  const visibility = useTransform(time, (t) => (t >= from && t < to ? 'inherit' : 'hidden'))
  return <motion.div className="while" style={{ visibility }}>{children}</motion.div>
}

/** How wide a number is, compared to the size of its letters. So it can be as large as its line allows. */
const long = (text: string) => [...text].reduce((sum, c) => sum + (/[\d$€£]/.test(c) ? 0.62 : /[.,]/.test(c) ? 0.27 : 0.66) - 0.04, 0.1)
function Giant({ like, children }: { like: string[]; children: ReactNode }) {
  return <span className="giant" style={{ '--long': Math.max(...like.map(long)).toFixed(2) } as object}>{children}</span>
}

/** A number that changes with the time. */
function Count({ time, value }: { time: Time; value: (t: number) => string }) {
  return <motion.span>{useTransform(time, value)}</motion.span>
}

const Line = ({ time, at, out, children }: Moment & { out?: Time; children: ReactNode }) => (
  <motion.p className="line" style={{ opacity: useFade(out) }}><Pop time={time} at={at}>{children}</Pop></motion.p>
)
/** Fades with the way out of a slide, if it's told about it. */
function useFade(out?: Time) {
  const own = useTransform(() => (out ? 1 - part(out.get(), 0, 0.25) : 1))
  return own
}

/** "about" would stand alone on its line if the words behind it are too long for the rest of it. A little smaller, and all
 * of it fits. Measured in the size of its letters. */
function widthOf([first, second]: Piece[]): number | undefined {
  const mark = typeof second === 'object' ? second.mark : ''
  return first === 'about ' && mark.includes(' ') ? (mark.length > 10 ? 9.4 : 8.25) : undefined
}

export function PerDayText({ time, words: { headline, line }, beats }: { time: Time; words: PerDayWords; beats: PerDayBeats }) {
  return (
    <>
      <p className="big" style={{ '--wide': widthOf(headline) } as object}>
        <Sentence time={time} at={beats.first ?? 0.1} mark={99} pieces={['You ordered']} pace={0.1} />
        <Sentence time={time} at={beats.headline} mark={beats.mark} pieces={headline} />
      </p>
      <Line time={time} at={beats.line}>{line}</Line>
    </>
  )
}

/** A marked word stays on one line, so long ones need smaller letters. Measured in the size of its letters. */
function widthOfMark(pieces: Piece[]): number | undefined {
  const long = Math.max(...pieces.map((piece) => (typeof piece === 'string' ? 0 : piece.mark.length * 0.56)))
  return long > 6 ? long : undefined
}

/** One line of a list, on a paper label. */
function Label({ time, at, label, text, more, isLong }: Moment & Fact) {
  return (
    <Pop time={time} at={at}>
      <span className="label">{label}</span>
      <span className="value"><b className={isLong ? 'name long' : 'name'}>{text}</b>{more && <b className="amount">{more}</b>}</span>
    </Pop>
  )
}

export function SaidText({ time, said: { headline, line, facts = [] }, beats }: { time: Time; said: Said; beats: SaidBeats }) {
  return (
    <>
      <p className={facts.length ? 'big less' : 'big'} style={{ '--wide': widthOfMark(headline) } as object}><Sentence time={time} at={beats.headline} mark={beats.mark} pieces={headline} /></p>
      {line && <Line time={time} at={beats.line}>{line}</Line>}
      {facts.length > 0 && <div className="facts">{facts.map((fact, i) => <Label key={fact.label} time={time} at={beats.facts[i]!} {...fact} />)}</div>}
    </>
  )
}

/** The end of the slide about money. The Vine twist begins with exactly the same. */
function Paid({ time, mark, label, amount, after, like }: { time: Time; mark: number; label: string; amount: string; after: string | null; like: string[] }) {
  return (
    <>
      <p className="big">{label}<Giant like={like}><Mark time={time} at={mark}>{amount}</Mark>{after ? '' : '.'}</Giant></p>
      {after && <p className="line after">{after}</p>}
    </>
  )
}

export function PaidText({ time, out, words, beats, currency }: { time: Time; out: Time; words: PaidWords; beats: PaidBeats; currency: string }) {
  const { counting, label, amount, after, line, counter, drama } = words, stop = beats.drama
  const like = [`${amount}.`, ...counter.flatMap((cents) => (cents === null ? [] : [money(cents, currency, true)]))]
  const counter_ = <p className="big">{counting}<Giant like={like}><Count time={time} value={(t) => money(counted(t, counter, beats), currency, true)} /></Giant></p>
  return (
    <>
      <div className="stack">
        <While time={time} to={stop?.from ?? beats.headline}>{counter_}</While>
        {stop && drama && <While time={time} from={stop.from} to={stop.to}><p className="big aside"><Sentence time={time} at={stop.from} mark={99} pieces={[drama.text]} pace={0.16} /></p></While>}
        {stop && <While time={time} from={stop.to} to={beats.headline}>{counter_}</While>}
        <While time={time} from={beats.headline}><Paid time={time} mark={beats.mark} {...{ label, amount, after, like }} /></While>
      </div>
      <Line time={time} at={beats.line} out={out}>{line}</Line>
    </>
  )
}

export function TwistText({ time, words, beats, like, paid, haul, currency }: { time: Time; words: TwistWords; beats: TwistBeats; like: string[]; paid: number; haul: number; currency: string }) {
  const { before, waiting, first, label, amount, line } = words, big = [`${amount}.`, before.amount]
  return (
    <>
      <div className="stack">
        <While time={time} to={beats.asks}><Paid time={time} mark={-1} {...before} like={like} /></While>
        <While time={time} from={beats.asks}>
          <p className="line first">{first}</p>
          <div className="stack">
            <While time={time} to={beats.headline}>
              <p className="big">{waiting}<Giant like={big}><Count time={time} value={(t) => wholeMoney(between(paid, haul, slowDown(part(t, beats.burst + 0.05, beats.grown))), currency)} /></Giant></p>
            </While>
            <While time={time} from={beats.headline}>
              <p className="big">
                <Sentence time={time} at={beats.headline} mark={99} pieces={[label]} />
                <Giant like={big}><Mark time={time} at={beats.mark}>{amount}</Mark><Pop time={time} at={beats.headline}>.</Pop></Giant>
              </p>
            </While>
          </div>
        </While>
      </div>
      <Line time={time} at={beats.line}>{line}</Line>
    </>
  )
}
