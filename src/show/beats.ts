import { between, part, slowDown } from './ease.ts'
import { LINGER, WIPE, type Timing } from './player.ts'
import { RAIN, SETTLE, TOWER } from './scene/pile.ts'
import type { PerDayPicture } from './words/per-day.ts'
import type { PaidWords } from './words/paid.ts'

// When things happen on a slide, in seconds. The scenes and the words both go by this, so a word never appears before
// the picture it's about. The quiet moment before the last little piece is the joke, so nothing may fill it.

export interface Words {
  /** When the first words appear. */
  first?: number
  /** When the sentence is complete, when its line is drawn, and when the rest of the text appears. */
  headline: number
  mark: number
  line: number
  small: number
  /** Everything has come to rest. */
  end: number
  /** The big moment, if there is one that nobody may skip by accident. */
  surprise?: number
}

export const wordsFrom = (headline: number, rest = headline): Words =>
  ({ headline, mark: headline + 0.45, line: Math.max(headline + 1.1, rest + 0.3), small: Math.max(headline + 1.8, rest + 1), end: Math.max(headline + 2.2, rest + 1.4) })

export interface PerDayBeats extends Words {
  /** When each whole box lands. */
  lands: number[]
  /** When the part you didn't order takes a step, when it sneaks off, and when it's gone. */
  leaves: { step: number; go: number; gone: number } | null
  /** When the last piece lands. */
  late: number | null
  /** When the photo is taken. */
  flash?: number
}

export function perDayBeats({ kind, whole, rest }: PerDayPicture): PerDayBeats {
  if (kind === 'slice' || kind === 'cut') {
    const step = 1.45, go = 2.05, gone = 2.95
    return { lands: [0.55], leaves: { step, go, gone }, late: null, ...wordsFrom(2.55, 3.3) }
  }
  if (kind === 'pile') {
    // The tower goes up faster and faster and holds its breath. Then comes one box too many.
    const lands = Array.from({ length: TOWER - 1 }, (_, i) => 0.5 + i * 0.2 - i * i * 0.006), crash = lands.at(-1)! + 0.95
    const still = Math.max(crash + 1.7, rainAt(crash, whole - 1) + SETTLE), late = still + 1.55
    // The last piece waits until the sentence has been read. If there's none left over, a whole box comes late.
    // The tower needs the whole height of the screen, so the words wait until it's gone.
    return { lands: [...lands, crash], leaves: null, late, first: still - 0.3, ...wordsFrom(still + 0.05, late) }
  }
  if (kind === 'photo' && whole > 1) {
    const lands = Array.from({ length: whole }, (_, i) => 0.5 + i * 0.19), words = wordsFrom(lands.at(-1)! + 0.45), flash = words.line + 2.1
    // Everybody has to know that it's a photo before the flash goes off.
    return { lands, leaves: null, late: null, flash, ...words, small: flash + 1.1, end: flash + 1.4 }
  }
  const pace = whole > 4 ? 0.27 : 0.42, lands = Array.from({ length: whole }, (_, i) => 0.55 + i * pace), last = lands.at(-1)!
  const late = rest ? last + 0.95 : null
  return { lands, leaves: null, late, ...wordsFrom((late ?? last + 0.55) + 0.4, late ? late + 0.8 : last + 0.9) }
}

/** When a box of the avalanche starts to fall. The first ones are part of the tower. */
export const rainAt = (crash: number, i: number): number => crash + RAIN.after + (i - TOWER) * RAIN.every

export interface PaidBeats extends Words {
  /** When the printer starts and finishes each line. */
  prints: { from: number; to: number }[]
  /** While this is on, it says "And then December happened." */
  drama: { from: number; to: number } | null
}

export function paidBeats({ receipt, drama }: Pick<PaidWords, 'receipt' | 'drama'>): PaidBeats {
  const prints: PaidBeats['prints'] = []
  let t = 0.75, pause: PaidBeats['drama'] = null, months = 0
  receipt.forEach(({ kind }, i) => {
    const isTotal = kind === 'total', isRefund = kind === 'refunds', isStar = i === drama?.line
    if (isStar) {
      // The number stands still long enough to be read, before and after.
      pause = { from: t + 0.6, to: t + 2.15 }
      t = pause.to + 0.25
    } else if (isRefund) t += 0.45
    else if (isTotal) t += 0.3
    // The first months take their time, and then it can't be stopped anymore.
    const takes = kind === 'note' ? 0.25 : isStar ? 0.75 : isRefund ? 0.55 : isTotal ? 0.4 : Math.max(0.13, 0.4 * 0.82 ** months++)
    prints.push({ from: t, to: t + takes })
    t += takes + (isStar ? 0.2 : kind === 'note' ? 0.1 : 0.02)
  })
  return { prints, drama: pause, ...wordsFrom(prints.at(-1)!.to, t + 0.2) }
}

/** What the counter shows at this moment. It always adds up to the lines that are printed. */
export function counted(t: number, counter: PaidWords['counter'], { prints }: PaidBeats): number {
  let sum = 0
  counter.forEach((cents, i) => { if (cents !== null) sum = between(sum, cents, slowDown(part(t, prints[i]!.from, prints[i]!.to))) })
  return Math.round(sum)
}

export interface TwistBeats extends Words {
  /** Something knocks from inside. */
  knocks: number[]
  /** When it says "Hold on." */
  asks: number
  burst: number
  /** The vine has reached its height. */
  grown: number
}

export function twistBeats(ratio: number): TwistBeats {
  const burst = 2.15, grown = burst + 0.55 + Math.min(1.1, ratio * 0.16)
  return { knocks: [0.55, 1.05], asks: 1.35, burst, grown, surprise: burst, ...wordsFrom(grown + 0.2, grown + 0.8) }
}

export interface SaidBeats extends Words {
  /** When each line of the list appears. */
  facts: number[]
}
/** For slides with a sentence, and maybe a list under it. */
export function saidBeats(headline: number, facts = 0, hasLine = true): SaidBeats {
  const first = headline + (hasLine ? 1.7 : 0.9), each = Array.from({ length: facts }, (_, i) => first + i * 0.55)
  return { facts: each, ...wordsFrom(headline, each.length ? each.at(-1)! : headline) , line: headline + 0.9 }
}

/** How long a slide stays once everything is there: slowly read, and never less than six seconds. `lines` are the ones on
 * the receipt. */
export const readingTime = (text: string, lines = 0): number => Math.max(6, text.split(/\s+/).filter(Boolean).length * 0.32 + lines * 0.4 + 1.5)

/** About how long a screen reader needs to say it. Digits take the longest, and there's a pause after each sentence. */
export const speakingTime = (text: string): number =>
  (text.match(/\S+/g)?.length ?? 0) * 0.1 + (text.match(/\d/g)?.length ?? 0) * 0.36 + (text.match(/[.!?:](?=\s|$)/g)?.length ?? 0) * 1.1

/** When each slide is complete, and when the next one comes: not before the eyes are done, and not before the voice is.
 * That one starts right away with "1 of 3". `exit` is how long the picture takes to leave. */
export const timingsOf = (slides: { beats: Words; text: string; described?: string; lines?: unknown[]; exit: number; continues?: true; waits?: boolean }[]): Timing[] => slides.map(({ beats, text, described = '', lines, exit, waits }, i) => ({
  end: beats.end,
  next: Math.max(beats.small + readingTime(text, lines?.length), speakingTime(`1 of 3. ${text} ${described}`) + 1),
  leave: exit + (slides[i + 1]?.continues ? 0 : (exit && LINGER) + WIPE),
  ...(waits && { waits }),
  ...(beats.surprise && { surprise: beats.surprise }),
}))
