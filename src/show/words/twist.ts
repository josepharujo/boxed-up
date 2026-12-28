import type { Slides } from '../../data/types.ts'
import { count, money, plural, whichDays, whole, wholeMoney } from './say.ts'

// "You paid $2,100. You received $9,400." The box stands for what was paid and the vine for the Vine value, and both are
// drawn to the same scale. It's always called Vine value, never a price and never savings.

export type TwistData = Pick<Slides, 'paid' | 'refunds' | 'vineValue' | 'vineItems' | 'haul' | 'currency' | 'covers' | 'shortFile'>

/** The vine never gets higher than this many boxes, and never smaller than this part of one. Outside of that, the small
 * print says that it isn't to scale. */
export const HIGHEST = 8, LOWEST = 0.16

export interface TwistWords {
  before: { label: string; amount: string; after: string | null }
  /** Stands over the number while it climbs. */
  waiting: string
  /** The first sentence, in small, once the big number has changed. */
  first: string
  label: string
  amount: string
  line: string
  small: string
  /** The labels in the picture. */
  tags: Record<'paid' | 'vine', { label: string; amount: string }>
  /** How high the vine is, compared to the box. */
  ratio: number
  /** Everything there is to read. */
  text: string
  picture: string
}

/** Without a picture, nothing may talk about it. */
export function twistWords({ paid, refunds, vineValue, vineItems, haul, currency, covers, shortFile }: TwistData, isDrawn = true): TwistWords | null {
  if (paid === null || paid < 0 || vineValue === null || haul === null || !vineItems) return null
  const unsure = refunds === null ? ' before refunds' : !paid && refunds ? ' after refunds' : '', real = paid > 0 ? vineValue / paid : vineValue ? HIGHEST / 2 : 0
  const addsUp = whole(paid) + whole(vineValue) === whole(haul), isTooHigh = paid > 0 && Math.round(real) > HIGHEST
  // "You paid $0" would be wrong if it was 40 cents.
  const rounded = paid && !whole(paid) ? money(paid, currency) : wholeMoney(paid, currency)
  const first = `You paid ${rounded}${unsure}.`, label = vineValue ? 'You received' : `${plural(vineItems, 'Vine item')} added`, amount = wholeMoney(vineValue ? haul : 0, currency)
  const line = !vineValue ? `On paper ${vineItems === 1 ? 'it counts' : 'they count'} as zero. We know better.`
    : !paid ? 'All of it, paid in opinions.'
    : addsUp ? `You paid the other ${wholeMoney(vineValue, currency)} in opinions.` : 'You paid the rest in opinions.'
  const scale = !isDrawn || !vineValue ? null
    : !paid ? `There is no scale for ${rounded}.`
    : isTooHigh ? `To scale, this vine would be ${count(Math.round(real))} boxes tall.`
    : real < LOWEST ? 'The sprout is drawn bigger, so you can see it.' : 'Drawn to scale.'
  // Whole dollars are easier to read. But if they don't add up, only the cents show why.
  const exact = (cents: number) => (addsUp ? wholeMoney(cents, currency) : money(cents, currency, true)), value = `Vine value: ${exact(vineValue)}.`
  const tags = { paid: { label: refunds === null ? 'Before refunds' : 'You paid', amount: paid && !whole(paid) ? rounded : exact(paid) }, vine: { label: 'Vine value', amount: exact(vineValue) } }
  // Without a picture, there's no label for the amount either.
  const meaning = isDrawn ? "Vine value is Amazon's estimated tax value, not always the store price." : `${value} That's Amazon's estimated tax value, not always the store price.`
  const small = [scale, meaning, whichDays({ shortFile, covers })].filter(Boolean).join(' ')
  return {
    // Exactly what the slide before ended with, so nobody notices that this is another one.
    before: { label: 'You paid', amount: money(paid, currency), after: refunds === null ? 'before refunds.' : !paid && refunds ? 'after refunds.' : null },
    waiting: 'Hold on.', first, label, amount, line, small,
    tags, ratio: isTooHigh ? HIGHEST : Math.max(LOWEST, real),
    text: `${first} ${label} ${amount}. ${line} ${isDrawn ? `${value} ` : ''}${small}`,
    picture: vineValue
      ? `Picture: a vine has burst out of the head of the cardboard box. ${isTooHigh || !paid ? "It's much taller than the box" : real < 0.8 ? "It's only a sprout" : real <= 1.05 ? "It's about as tall as the box" : `It's about ${Math.round(real * 10) / 10} times as tall as the box`}.`
      : 'Picture: the head of the cardboard box has burst open, but only a tiny sprout has come out.',
  }
}
