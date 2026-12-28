import type { ReactNode } from 'react'
import { paidBeats, perDayBeats, saidBeats, twistBeats, wordsFrom, type Words } from './beats.ts'
import { actScene, type Role } from './scene/act.ts'
import { DAY, paidScene } from './scene/paid.ts'
import { perDayScene } from './scene/per-day.ts'
import { COLORS, type Scene } from './scene/scene.ts'
import { categoryScene, monthLands, monthsScene, rainOf, rainScene, shelfLands } from './scene/stacks.ts'
import type { Colors, Stage } from './scene/stage.ts'
import { twistScene } from './scene/twist.ts'
import { PaidText, PerDayText, SaidText, TwistText, type Time } from './Text.tsx'
import {
  categoryWords, monthStacks, monthsWords, noChoices, packagesWords, paidWords, perDayPicture, perDayWords, personalityOf, SAID, showFor, textOf, twistWords, unhingedWords,
  type Ask, type Choices, type CoreId, type Said, type ShowData, type SlideId,
} from './words/index.ts'
import type { PersonalityId } from './words/personality.ts'
import { money } from './words/say.ts'

/** A date never ends up on two lines. */
const kept = (text: string) => text.replace(/\b([A-Z][a-z]{2}) (\d)/g, '$1\u00a0$2')

/** Everything that's needed to show one slide: what it says, what it draws, and when things happen. */
export interface Slide {
  id: SlideId
  colors: Colors
  beats: Words
  /** How long the picture takes to leave. */
  exit: number
  /** True if it begins with the last picture of the slide before it. Nobody should notice that it's another one. */
  continues?: true
  /** Until this moment, the browser's own bars keep the color of the slide before. They must not tell what's coming. */
  turnsAt?: number
  /** `out` goes from 0 to 1 while the slide leaves. */
  Text: (props: { time: Time; out: Time }) => ReactNode
  small?: string
  /** Labels for things in the picture. */
  tags?: Record<string, { label: string; amount: string }>
  /** Everything there is to read, and what the picture shows, for people who can't see it. */
  text: string
  described: string
  /** What there is to read in the picture, line by line. It would take too long to say all of it unasked. */
  lines?: string[]
  picture: (stage: Stage) => Scene
  /** True if the words or labels have to know where things are in the picture. */
  hasSpots?: true
  /** Buttons, and whether the slide waits for an answer. */
  ask?: Ask
  waits?: boolean
}

/** What the box does on the slides where it's alone, and in front of which color. */
const ACTS: Partial<Record<SlideId, [Role, Colors]>> = {
  opening: ['hello', COLORS.blue], 'guess-packages': ['ask', COLORS.lilac], 'guess-paid': ['ask', COLORS.teal], vine: ['vine', COLORS.green], taxes: ['letter', COLORS.lilac], 'guess-category': ['ask', COLORS.teal],
  awards: ['clap', COLORS.yellow], 'more-awards': ['asleep', COLORS.night], habits: ['innocent', COLORS.green], tease: ['secret', COLORS.pink], crazy: ['stare', COLORS.teal], finale: ['proud', COLORS.blue],
}
/** What the box looks like as each kind of shopper. */
export const LOOKS: Record<PersonalityId, [Role, Colors]> = {
  goblin: ['vine', COLORS.green], avalanche: ['crowd', COLORS.yellow], night: ['awake', COLORS.night], reorderer: ['twins', COLORS.yellow], minimalist: ['tiny', COLORS.lilac], 'one-box': ['proud', COLORS.yellow], regular: ['hello', COLORS.yellow],
}

/** Everything on a slide that only says something, with a picture of its own or with the box alone. */
function saidSlide(id: keyof typeof SAID, data: ShowData, choices: Choices): Slide {
  const said = SAID[id](data, choices) as Said, count = said.facts?.length ?? 0, common = { id, exit: 0, text: textOf(said), described: said.picture, ...(said.small && { small: kept(said.small) }), ...(said.ask && { ask: said.ask }) }
  const make = (colors: Colors, headline: number, picture: (stage: Stage) => Scene, more: Partial<Slide> = {}): Slide => {
    const beats = saidBeats(headline, count, Boolean(said.line))
    return { ...common, colors, beats, Text: ({ time }) => <SaidText {...{ time, said, beats }} />, picture, ...more }
  }
  if (id === 'packages') {
    const headline = Math.max(0.55, rainOf(packagesWords(data) ? data.packages : 1).at(-1) ?? 0) + 0.95
    return make(COLORS.yellow, headline, (stage) => rainScene(stage, data.packages, COLORS.yellow, { headline }))
  }
  if (id === 'months' && monthsWords(data)) {
    const { stacks } = monthStacks(data.months!), headline = monthLands(stacks).at(-1)! + 1.5
    return make(COLORS.green, headline, (stage) => monthsScene(stage, stacks, data.busiest!, COLORS.green, { headline }))
  }
  if (id === 'categories') {
    const { shelves } = categoryWords(data, choices.by)!, headline = shelfLands(shelves)[0]!.at(-1)! + 0.4
    return make(COLORS.lilac, headline, (stage) => categoryScene(stage, shelves, COLORS.lilac, { headline }))
  }
  if (id === 'unhinged') {
    const { receipt } = unhingedWords(data)!, { prints } = paidBeats({ receipt, drama: null }), headline = prints.at(-1)!.to, beats = { ...wordsFrom(headline), prints, drama: null, facts: [] }
    return { ...common, colors: DAY.colors, beats, exit: 0.5, hasSpots: true, lines: receipt.map(({ left, right = '' }) => `${left} ${right}`), Text: ({ time }) => <SaidText {...{ time, said, beats }} />, picture: (stage) => paidScene(stage, { receipt }, beats, DAY) }
  }
  const [role, colors] = id === 'personality' ? LOOKS[personalityOf(data)!.id] : ACTS[id]!, asks = id.startsWith('guess') || (id === 'crazy' && !data.crazy?.some((name) => name === choices.crazy))
  return make(colors, 1.05, (stage) => actScene(stage, role, colors, { headline: 1.05 }), asks ? { waits: true } : {})
}

/** Without 3D, `isDrawn` is false. Then there are only words, and they don't talk about a picture. With `isCalm`, nothing
 * moves, so everything has to be said at once. `only` leaves out all other slides. */
export function makeSlides(data: ShowData, { isDrawn, isCalm, choices = noChoices, only }: { isDrawn: boolean; isCalm: boolean; choices?: Choices; only?: string[] | undefined }): Slide[] {
  const core: Record<CoreId, () => Slide> = {
    'per-day': () => {
      const words = perDayWords(data, isDrawn), picture = perDayPicture(data), beats = perDayBeats(picture)
      return {
        id: 'per-day', colors: COLORS.teal, beats, small: kept(words.small),
        exit: picture.kind === 'cut' || picture.kind === 'slice' ? 0.42 : picture.kind !== 'stack' ? 0 : picture.whole >= 4 ? 0.4 : picture.rest ? 0.65 : 0,
        Text: ({ time }) => <PerDayText {...{ time, words, beats }} />,
        text: words.text, described: words.picture,
        picture: (stage) => perDayScene(stage, picture, beats),
      }
    },
    paid: () => {
      const words = paidWords(data, isCalm)!, beats = paidBeats(words)
      return {
        id: 'paid', colors: COLORS.pink, beats, exit: 0.5, hasSpots: true, lines: words.receipt.map(({ left, right = '' }) => `${left} ${right}`),
        Text: ({ time, out }) => <PaidText {...{ time, out, words, beats }} currency={data.currency} />,
        text: words.text, described: words.picture,
        picture: (stage) => paidScene(stage, words, beats),
      }
    },
    twist: () => {
      const words = twistWords(data, isDrawn)!, before = paidWords(data)!, beats = twistBeats(words.ratio)
      const like = [`${before.amount}.`, ...before.counter.flatMap((cents) => (cents === null ? [] : [money(cents, data.currency, true)]))]
      return {
        id: 'twist', colors: COLORS.yellow, beats, small: kept(words.small), exit: 0, hasSpots: true, continues: true, turnsAt: beats.burst,
        Text: ({ time }) => <TwistText {...{ time, words, beats, like }} paid={data.paid!} haul={data.vineValue ? data.haul! : data.paid!} currency={data.currency} />,
        tags: words.tags,
        text: words.text, described: words.picture,
        picture: (stage) => twistScene(stage, words, beats, before.receipt),
      }
    },
  }
  return showFor(data, choices).filter((id) => !only || only.includes(id)).map((id) => (id in core ? core[id as CoreId]() : saidSlide(id as keyof typeof SAID, data, choices)))
}
