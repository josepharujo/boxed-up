import type { Cents, Slides } from '../../data/types.ts'
import { personalityOf } from './personality.ts'
import { count, inWords, monthName, money, plain, plural, shortDay, wholeMoney, type Piece } from './say.ts'

// The words of all slides that don't have a file of their own. Every function gives null if the year has no data for it.

/** `isChaos` is on if private things may be named, too. */
export type YearData = Partial<Slides> & { isChaos?: boolean }

/** One line of a list on a slide, on a small paper label. */
export interface Fact { label: string; text: string; more?: string; isLong?: boolean }
/** Buttons on a slide. */
export interface Ask { options: { label: string; value: string; isOn?: boolean }[] }

export interface Said {
  headline: Piece[]
  line?: string
  facts?: Fact[]
  small?: string
  ask?: Ask
  /** What the picture shows. */
  picture: string
}

/** Everything there is to read. */
export const textOf = ({ headline, line, facts = [], small, ask }: Said): string =>
  [plain(headline), line, ...facts.map(({ label, text, more }) => `${label}: ${text}${more ? `, ${more}` : ''}${/[.!?]$/.test(more ?? text) ? '' : '.'}`), small, ask && `You can choose: ${ask.options.map(({ label }) => label).join(', ')}.`].filter(Boolean).join(' ')

const day = (from: string, to?: string) => (to && to !== from ? `${shortDay(from)} to ${shortDay(to)}` : shortDay(from))
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Private items never win anything and are never named. It always says so, even if there are none, or that would tell. */
const hush = (year: YearData) => (year.isChaos ? '' : "Private items aren't shown.")

export function openingWords({ scope, orders, year }: YearData): Said | null {
  if (!orders || !year) return null
  return { headline: [`You and ${scope === 'vine' ? 'Vine' : 'Amazon'} had a ${orders > 5 ? '' : 'small '}`, ...(orders > 5 ? [{ mark: 'big' }, ' year.'] : ['year.'])], line: `${year}, as told by a cardboard box.`, picture: 'Picture: a cardboard box with a blank look drops in and raises an eyebrow.' }
}

/** Rounds like people guess: 183 becomes 180, and 2,143 becomes 2,100. */
export const roughly = (n: number): number => { const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1); return Math.round(n / step) * step }
/** Three guesses, and one of them is close. Where that one stands depends on the number, so nobody sees a pattern. */
export function guessesFor(n: number, turn = 0): number[] | null {
  const all = [[1, 1.9, 3.2], [0.45, 1, 2.1], [0.3, 0.6, 1]][(Math.round(n) + turn) % 3]!.map((part) => roughly(n * part))
  return n >= 12 && new Set(all).size === 3 ? all : null
}

export function guessPackagesWords({ packages = 0, year, scope }: YearData): Said | null {
  const guesses = guessesFor(packages)
  if (!guesses) return null
  return {
    headline: [{ mark: 'Take a guess.' }], line: `How many ${scope === 'vine' ? 'Vine ' : ''}packages came in ${year}?`,
    ask: { options: guesses.map((n) => ({ label: `About ${count(n)}`, value: `about ${count(n)}` })) }, picture: 'Picture: the cardboard box waits for an answer.',
  }
}

export function guessPaidWords({ paid, currency = 'USD', year }: YearData): Said | null {
  const guesses = paid && paid >= 50_00 ? guessesFor(paid / 100, 1) : null
  if (!guesses) return null
  return {
    headline: [{ mark: 'Take a guess.' }], line: `What did you pay in ${year}?`,
    ask: { options: guesses.map((n) => wholeMoney(n * 100, currency)).map((label) => ({ label: `About ${label}`, value: `about ${label}` })) }, picture: 'Picture: the cardboard box waits for an answer.',
  }
}

export function guessCategoryWords(year: YearData): Said | null {
  const top = topCategory(year, 'dollars'), others = (year.categories ?? []).filter(({ category, items }) => category !== top?.category && category !== 'Other' && items)
  if (!top || top.category === 'Other' || others.length < 2) return null
  const names = [top.category, others[0]!.category, others[1]!.category].sort()
  return { headline: [{ mark: 'Take a guess.' }], line: 'Where did most of the money go?', ask: { options: names.map((label) => ({ label, value: label })) }, picture: 'Picture: the cardboard box waits for an answer.' }
}

export function packagesWords({ packages, items, orders, about, scope, covers }: YearData): Said | null {
  if (!packages || !items || !orders || (covers && !covers.regular && !covers.vine)) return null
  return {
    headline: [`You got ${about ? 'about ' : ''}`, { mark: count(packages) }, ` ${scope === 'vine' ? 'Vine ' : ''}${packages === 1 ? 'package' : 'packages'}.`],
    line: packages === 1 ? 'It had the whole doorstep to itself.' : packages < 25 ? 'The doormat remembers every one.' : 'Somebody check on the doormat.',
    small: `${plural(items, 'item')} from ${plural(orders, 'order')}.`,
    picture: packages === 1 ? 'Picture: one cardboard box.' : 'Picture: cardboard boxes rain down and pile up, and the one with the face lands on top.',
  }
}

/** The highest a stack gets, in boxes. */
const HIGH = 12
export interface MonthStacks { month: number; boxes: number }
/** How many packages one drawn box stands for, and how many boxes each month gets. A month with any package gets at least one. */
export function monthStacks(months: (number | null)[]): { each: number; stacks: (MonthStacks | null)[] } {
  const most = Math.max(1, ...months.map((n) => n ?? 0)), each = most <= HIGH ? 1 : [2, 3, 5, 10, 20, 25, 50, 100, 250, 500, 1000].find((n) => most / n <= HIGH) ?? Math.ceil(most / HIGH)
  return { each, stacks: months.map((n, i) => (n === null ? null : { month: i + 1, boxes: n ? Math.max(1, Math.round(n / each)) : 0 })) }
}

export function monthsWords({ months, busiest, quietest, about }: YearData): Said | null {
  if (!months || !busiest || months.filter((n) => n !== null).length < 2) return null
  const top = months[busiest - 1]!, quiet = (quietest ?? []).filter((month) => month !== busiest), few = quiet.length ? months[quiet[0]! - 1]! : 0, { each } = monthStacks(months), names = quiet.map(monthName)
  const calm = !quiet.length || quiet.length > 3 ? '' : few === 0 ? ` In ${names.join(' and ')}, the doorbell rested.` : quiet.length === 1 ? ` ${names[0]} was the quietest, with ${inWords(few)}.` : ` ${names.join(' and ')} tied for the quietest, with ${inWords(few)}.`
  return {
    headline: [{ mark: monthName(busiest) }, ' was your busiest month.'], line: `${about ? 'About ' : ''}${plural(top, 'package')}.${calm}`,
    small: [each > 1 ? `One box stands for about ${each} packages.` : '', months.includes(null) ? "Months that your files don't cover have no stack." : ''].filter(Boolean).join(' ') || 'One box stands for one package.',
    picture: 'Picture: twelve months as stacks of cardboard boxes. The highest one has a face on top.',
  }
}

const cut = (text: string, long: number) => { const all = [...text]; return all.length <= long ? text : `${all.slice(0, long - 1).join('').trimEnd()}…` }

export interface DayWords extends Said { receipt: { left: string; right?: string; kind?: 'note' | 'total' }[] }
/** The longest a receipt gets. */
const LINES = 9
export function unhingedWords(year: YearData): DayWords | null {
  const { unhinged, receipt: paper } = year
  if (!unhinged || !paper || unhinged.items < 2) return null
  const { items, orders } = unhinged, shown = paper.lines.slice(0, LINES), others = items - shown.reduce((sum, { count: n }) => sum + n, 0)
  const receipt: DayWords['receipt'] = [{ left: `${shortDay(unhinged.day)}, ${year.year}`, kind: 'note' }]
  for (const { name, count: n, price, currency: own, vine } of shown) receipt.push({ left: cut(`${n > 1 ? `${n} x ` : ''}${name}`, 19), right: price === null ? '?' : vine ? `Vine ${money(price, own, true)}` : money(price, own, true) })
  if (others > 0) receipt.push({ left: shown.length ? `And ${plural(others, 'other item')}` : plural(others, 'item'), right: '' })
  for (const { currency: own, paid, vine } of paper.totals) {
    if (vine !== null && year.vineValue !== null && (vine || !paid)) receipt.push({ left: 'Vine value', right: money(vine, own, true), kind: 'total' })
    if (paid !== null && (paid || !vine)) receipt.push({ left: 'You paid', right: money(paid, own, true), kind: 'total' })
  }
  return {
    headline: [`On ${shortDay(unhinged.day)}, you ordered `, { mark: `${count(items)} things` }, '.'], line: orders > 1 ? `In ${inWords(orders)} separate orders. We kept the receipt.` : 'All at once. We kept the receipt.',
    ...(!year.isChaos && { small: `The receipt names only some of them. ${hush(year)}` }), receipt, picture: 'Picture: the box prints the receipt of that day.',
  }
}

export function vineWords(year: YearData): Said | null {
  const { vineItems, topVine, vineShare, vineDay, currency = 'USD' } = year
  if (!vineItems) return null
  const facts: Fact[] = [
    ...(topVine ? [{ label: 'Most valuable', text: topVine.name, more: money(topVine.value, currency) }] : []),
    ...(vineShare !== null && vineShare !== undefined ? [{ label: 'Share of your items', text: vineShare === 0 ? 'Less than 1%' : `${vineShare}%` }] : []),
    ...(vineDay && vineDay.items > 1 ? [{ label: 'Biggest Vine day', text: day(vineDay.day), more: plural(vineDay.items, 'item') }] : []),
  ]
  if (!facts.length) return null
  return {
    headline: ['Vine sent you ', { mark: plural(vineItems, 'thing') }, '.'], facts,
    small: `Vine value is Amazon's estimated tax value. ${topVine ? hush(year) : ''}`.trim(), picture: 'Picture: the cardboard box with a small vine growing out of its head.',
  }
}

export function taxWords({ vineReportTotal, currency = 'USD', year }: YearData): Said | null {
  if (!vineReportTotal || vineReportTotal < 0) return null
  return {
    headline: [{ mark: 'Taxes' }, ' would like a word.'], line: `Your ${year} Vine report adds up to ${money(vineReportTotal, currency)}.`,
    small: "This isn't tax advice. It's the report's own total, so it can differ from your Vine value. Orders from late December are often in the next report.", picture: 'Picture: a letter has arrived, and the box looks at it from the side.',
  }
}

export type By = 'dollars' | 'items'
export function topCategory({ categories, topByDollars, topByItems }: YearData, by: By) {
  const top = by === 'dollars' ? topByDollars ?? null : topByItems ?? null
  return categories?.find(({ category }) => category === top) ?? null
}
export interface ShelfWords extends Said { shelves: { name: string; amount: string; part: number }[] }
/** How many categories the shelf has room for. */
const SHELVES = 4
export function categoryWords(year: YearData, wanted: By): ShelfWords | null {
  const { categories, currency = 'USD', vineItems } = year, by = topCategory(year, wanted) ? wanted : wanted === 'dollars' ? 'items' : 'dollars', top = topCategory(year, by)
  if (!top || !categories || categories.filter(({ items }) => items).length < 2) return null
  const size = ({ items, paid, vine }: { items: number; paid: Cents; vine: Cents }) => (by === 'dollars' ? paid + vine : items), most = size(top)
  const amount = (one: typeof top) => (by === 'dollars' ? wholeMoney(size(one), currency) : plural(one.items, 'item'))
  const shelves = [...categories].filter((one) => size(one) > 0).sort((a, b) => size(b) - size(a) || Number(b === top) - Number(a === top)).slice(0, SHELVES).map((one) => ({ name: one.category, amount: amount(one), part: size(one) / most }))
  const isBoth = topCategory(year, 'dollars') && topCategory(year, 'items')
  return {
    headline: [{ mark: top.category }, ' takes the shelf.'],
    line: by === 'items' ? `${plural(top.items, 'item')}. The shelf is doing its best.` : vineItems && top.vine ? `${wholeMoney(top.paid, currency)} paid, plus ${wholeMoney(top.vine, currency)} in Vine value.` : `${wholeMoney(top.paid, currency)} went there.`,
    small: `Categories are guessed from the names.${year.isChaos ? '' : ' Private items count under Other.'}${by === 'dollars' && year.refunds ? ' Before refunds.' : ''}`,
    ...(isBoth && { ask: { options: [{ label: 'Dollars', value: 'dollars', isOn: by === 'dollars' }, { label: 'Items', value: 'items', isOn: by === 'items' }] } }),
    shelves, picture: `Picture: a shelf fills up with boxes. ${shelves.map(({ name, amount: much }) => `${name}: ${much}`).join('. ')}.`,
  }
}

export function awardWords(year: YearData): Said | null {
  const { priciest, cheapest, reordered, currency = 'USD' } = year
  const facts: Fact[] = [
    ...(priciest ? [{ label: 'Priciest', text: priciest.name, more: money(priciest.price, currency) }] : []),
    ...(cheapest && cheapest.name !== priciest?.name ? [{ label: 'Cheapest', text: cheapest.name, more: money(cheapest.price, currency) }] : []),
    ...(reordered ? [{ label: 'Couldn\'t stop at one', text: reordered.name, more: plural(reordered.orders, 'order') }] : []),
  ]
  if (!facts.length) return null
  return { headline: ['And the ', { mark: facts.length > 1 ? 'awards' : 'award' }, facts.length > 1 ? ' go to …' : ' goes to …'], facts, small: `${priciest ? 'Prices are for one item, before refunds. ' : ''}${hush(year)}`.trim(), picture: 'Picture: the box claps, as far as a box can.' }
}

export function moreAwardWords(year: YearData): Said | null {
  const { longestTitle, longestWait } = year
  const facts: Fact[] = [
    ...(longestTitle && longestTitle.characters > 40 ? [{ label: `Longest name, ${count(longestTitle.characters)} characters`, text: longestTitle.name, isLong: true }] : []),
    ...(longestWait && longestWait.days > 2 ? [{ label: 'Longest wait until it shipped', text: longestWait.name, more: plural(longestWait.days, 'day') }] : []),
  ]
  if (!facts.length) return null
  return { headline: ['Special ', { mark: facts.length > 1 ? 'mentions' : 'mention' }, '.'], facts, small: hush(year), picture: 'Picture: the box has fallen asleep.' }
}

export function habitWords({ weekday, streak, gap, lateNight, orders }: YearData): Said | null {
  if (!orders || orders < 5) return null
  const facts: Fact[] = [
    ...(weekday && weekday.orders > 1 ? [{ label: 'Favorite day', text: WEEK[weekday.day]!, more: plural(weekday.orders, 'order') }] : []),
    ...(streak ? [{ label: 'Longest streak', text: `${count(streak.days)} days in a row`, more: day(streak.from, streak.to) }] : []),
    ...(gap && gap.days > 1 ? [{ label: 'Longest break', text: `${count(gap.days)} days`, more: day(gap.from, gap.to) }] : []),
    ...(lateNight ? [{ label: 'After midnight, before 5 am', text: plural(lateNight, 'order') }] : []),
  ]
  return facts.length ? { headline: ['The box noticed some ', { mark: 'habits' }, '.'], facts, picture: 'Picture: the box looks around as if it had seen nothing.' } : null
}

export function teaseWords({ teased }: YearData): Said | null {
  if (!teased) return null
  return { headline: ['You ordered ', { mark: teased === 1 ? 'one thing' : `${inWords(teased)} things` }, " we're not going to talk about."], line: 'The box saw nothing.', picture: 'Picture: a box, but so blurred that nobody can tell what it is. The one with the face looks the other way.' }
}

/** `picked` is the place of the chosen one in the list. */
export function crazyWords({ crazy = [], ...year }: YearData, picked: string | null): Said | null {
  if (crazy.length < 2) return null
  const name = crazy.find((one) => one === picked)
  return name
    ? { headline: ['The ', { mark: 'craziest' }, ' thing you ordered.'], line: 'The box has no further questions.', facts: [{ label: 'By your own choice', text: name, isLong: true }], ask: { options: [{ label: 'Pick another one', value: '' }] }, picture: 'Picture: the box stares at you with both eyebrows up.' }
    : { headline: ["What's the ", { mark: 'craziest' }, ' thing you ordered?'], ask: { options: crazy.map((name) => ({ label: cut(name, 60), value: name })) }, small: hush(year as YearData), picture: 'Picture: the box waits for an answer.' }
}

export function personalityWords(year: YearData): Said | null {
  const who = personalityOf(year)
  if (!who) return null
  const words = who.name.split(' '), last = words.pop()!
  return { headline: [`You are ${words.join(' ')} `, { mark: last }, '.'], line: who.line, facts: [{ label: 'How we know', text: who.because }], picture: `Picture: the cardboard box, dressed up as ${who.name}.` }
}

export function finaleWords(year: YearData): Said | null {
  const { packages, items, paid, haul, vineValue, currency = 'USD', about, refunds } = year
  if (!packages && !paid) return null
  const facts: Fact[] = [
    ...(packages ? [{ label: 'Packages', text: `${about ? 'About ' : ''}${count(packages)}`, ...(items && { more: plural(items, 'item') }) }] : []),
    ...(paid !== null && paid !== undefined ? [{ label: paid < 0 ? 'Back in your pocket' : refunds === null ? 'You paid, before refunds' : 'You paid', text: wholeMoney(Math.abs(paid), currency) }] : []),
    ...(vineValue ? [{ label: 'Vine value', text: wholeMoney(vineValue, currency), ...(haul ? { more: `${wholeMoney(haul, currency)} in all` } : {}) }] : []),
  ]
  return { headline: ['That was your ', { mark: String(year.year) }, '.'], line: 'Next: a card you can keep.', facts, picture: 'Picture: the cardboard box, a little proud.' }
}
