import type { Slides } from '../../data/types.ts'
import { count, inWords } from './say.ts'

// What kind of shopper this is. The first rule that fits wins, and the slide always shows the number that earned it. The
// jokes are about the shopping, never about the person.

export type PersonalityId = 'goblin' | 'avalanche' | 'night' | 'reorderer' | 'minimalist' | 'one-box' | 'regular'
export interface Personality {
  id: PersonalityId
  name: string
  line: string
  /** The number behind it. */
  because: string
}

export function personalityOf({ scope, vineShare, perDay, packages, days, lateNight, orders, items, reordered, months, about }: Partial<Slides>): Personality | null {
  if (!orders || !items || perDay === undefined) return null
  const roughly = about ? 'about ' : ''
  if (scope === 'vine' || (vineShare ?? 0) >= 50) {
    return { id: 'goblin', name: 'The Vine Goblin', line: 'It lives in a box. It pays in opinions.', because: scope === 'vine' ? `${count(items)} ${items === 1 ? 'item' : 'items'} from Vine, and nothing else in sight.` : `${vineShare}% of your items came from Vine.` }
  }
  if (perDay >= 1.5) return { id: 'avalanche', name: 'The Avalanche', line: 'It starts with one small box.', because: `${roughly}${count(Math.round(perDay * 10) / 10)} packages a day.` }
  if (lateNight && lateNight >= 5 && lateNight / orders >= 0.12) return { id: 'night', name: 'The 2AM Impulse Buyer', line: 'The cart never sleeps either.', because: `${count(lateNight)} of ${count(orders)} orders came between midnight and 5 am.` }
  if (reordered && reordered.orders >= 5) return { id: 'reorderer', name: 'The Serial Reorderer', line: 'Why look for something new? This one works.', because: `You ordered the same thing ${count(reordered.orders)} times.` }
  if (packages && days && perDay <= 0.1) return { id: 'minimalist', name: 'The Mysterious Minimalist', line: 'What does this person know that we don\'t?', because: `One package about every ${count(Math.round(days / packages))} days.` }
  if (orders >= 10 && items / orders <= 1.2) return { id: 'one-box', name: 'The One-Box Wonder', line: 'One thing. One order. Repeat.', because: `${count(orders)} orders, ${count(items)} items. Hardly ever two at once.` }
  const busy = months?.filter(Boolean).length ?? 0
  return { id: 'regular', name: 'The Steady Regular', line: 'The delivery driver waves first.', because: busy > 1 ? `You ordered in ${inWords(busy)} different months.` : `${count(orders)} ${orders === 1 ? 'order' : 'orders'}, no drama.` }
}
