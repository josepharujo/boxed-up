import type { Cents, Slides } from '../../data/types.ts'
import { money, monthName, shortDay, shortMonth, smallChange } from './say.ts'

// "You paid $2,100.15." The count goes up month by month, with a real receipt: one line for each month. No line ever
// says whether an amount is big or small.

export type PaidData = Pick<Slides, 'paid' | 'paidBefore' | 'refunds' | 'refundsTo' | 'paidMonths' | 'currency' | 'covers' | 'year'>

export interface PaidWords {
  /** Stands over the number while it's still climbing. A finished sentence never holds an unfinished number. */
  counting: string
  label: string
  amount: string
  /** Comes right after the amount, if it needs an explanation. */
  after: string | null
  line: string
  receipt: { left: string; right?: string; kind?: 'note' | 'refunds' | 'total' }[]
  /** What the counter shows after each line of the receipt. Null for the line on top of the paper. */
  counter: (Cents | null)[]
  /** The month that deserves a pause: which line it is, and what is said before it. */
  drama: { line: number; text: string } | null
  /** Everything there is to read, except the receipt. */
  text: string
  /** What the picture shows. */
  picture: string
}

/** With `isCalm`, nothing moves, and there is no pause before the big month. Then what's said in it becomes the line. */
export function paidWords({ paid, paidBefore, refunds, refundsTo, paidMonths, currency, covers, year }: PaidData, isCalm = false): PaidWords | null {
  if (paid === null || paidBefore === null || !paidMonths) return null
  const exact = (cents: Cents) => money(cents, currency, true), span = covers.regular
  const receipt: PaidWords['receipt'] = [{ left: span ? `${shortDay(span.from)} to ${shortDay(span.to)}, ${year}` : String(year), kind: 'note' }]
  const counter: PaidWords['counter'] = [null]

  let sum = 0
  const months = paidMonths.flatMap((cents, i) => (cents === null ? [] : [{ month: i + 1, cents }]))
  for (const { month, cents } of months) {
    receipt.push({ left: shortMonth(month), right: exact(cents) })
    counter.push(sum += cents)
  }
  if (refunds || refundsTo) {
    receipt.push({ left: refundsTo ? `Refunds to ${shortDay(refundsTo)}` : 'Refunds', right: exact(-refunds!), kind: 'refunds' })
    counter.push(paid)
  }
  receipt.push({ left: refunds === null ? 'Subtotal' : 'Total', right: exact(paid), kind: 'total' })
  counter.push(paid)

  const star = starOf(months), happened = star ? `And then ${monthName(star)} happened.` : ''
  const line = (isCalm && happened) || lineFor(paid, refunds, currency, months.filter(({ cents }) => cents).length)
  // Refunds can be for older orders, so there can be more of them than payments.
  const label = paid < 0 ? 'You got back' : 'You paid', amount = money(Math.abs(paid), currency)
  const after = paid < 0 ? 'more than you paid.' : refunds === null ? 'before refunds.' : !paid && refunds ? 'after refunds.' : null
  return {
    counting: 'Adding it up.', label, amount, after, line, receipt, counter,
    drama: star ? { line: receipt.findIndex((l) => l.left === shortMonth(star)), text: happened } : null,
    text: `${happened && !isCalm ? `${happened} ` : ''}${label} ${amount}${after ? ` ${after}` : '.'} ${line}`,
    picture: 'Picture: a receipt comes out of the mouth of a cardboard box, with a line for each month.',
  }
}

/** The month that stands out. It has to be much bigger than the others, and it needs some months before it. */
function starOf(months: { month: number; cents: Cents }[]): number | null {
  const top = months.reduce((a, b) => (b.cents > a.cents ? b : a), months[0] ?? { month: 0, cents: 0 }), at = months.indexOf(top)
  const others = months.filter((m) => m !== top), average = others.reduce((a, m) => a + m.cents, 0) / others.length
  return at >= 2 && top.cents > average * 1.8 ? top.month : null
}

const DOLLARS = ['USD', 'CAD', 'AUD']

/** Never about how much it is. `months` is how many months have a payment. */
function lineFor(paid: Cents, refunds: Cents | null, currency: string, months: number): string {
  if (paid < 0) return 'A receipt that pays you. Frame it.'
  if (refunds) return `Welcome back, ${money(refunds, currency)}.`
  if (paid === 0) return 'We counted twice.'
  if (months <= 2) return "That's the whole receipt. We checked the back."
  const change = smallChange(paid, currency)
  if (!change && DOLLARS.includes(currency)) return 'Right on the dollar. The box takes all the credit.'
  if (change && [...DOLLARS, 'EUR'].includes(currency)) return `The ${change} ${change === 1 ? 'cent' : 'cents'} feels personal.`
  if (change && currency === 'GBP') return `The ${change}p feels personal.`
  return 'A nice, polite receipt.'
}
