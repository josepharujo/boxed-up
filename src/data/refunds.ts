import type { ChosenYear } from './chosen.ts'
import { groupBy, sum } from './lists.ts'
import type { Cents, Line, Order } from './types.ts'

export interface Refunded {
  /** What is taken off "what you paid". */
  amount: Cents
  /** The orders the user should have a look at. */
  check: Order[]
}

/** What came back for the orders of the year. */
export function refundsOf({ orders, lines, currency }: ChosenYear): Refunded {
  const linesOf = groupBy(lines, (e) => e.order)
  const result: Refunded = { amount: 0, check: [] }
  for (const order of orders) {
    const mine = linesOf.get(order)?.map((e) => e.line)
    if (!mine || (!order.refunds.length && !order.chargedForReplacement)) continue
    const { amount, check } = refundOf(order, mine, currency)
    result.amount += amount
    if (check) result.check.push(order)
  }
  return result
}

/**
 * What came back for one order, in one currency. Amazon's file only names the order and the amount, so this works out
 * which refunds belong to something that counts. `lines` are the lines of the order that aren't switched off.
 */
function refundOf(order: Order, lines: Line[], currency: string): { amount: Cents; check: boolean } {
  const currencies = order.lines.map((l) => l.currency)
  const refunds = order.refunds.filter((r) => (r.currency ?? currencies[0]) === currency)
  let check = order.chargedForReplacement
    || order.refunds.some((r) => r.currency !== null && !currencies.includes(r.currency))
    || refunds.some((r) => !r.done || r.amount === null || r.twin)

  // The lines whose money is part of "what you paid," and what all the others cost.
  const paying = lines.filter((l) => !l.vine && l.currency === currency)
  const paid = sum(paying, (l) => l.paid ?? 0)
  const others = [...order.leftOut, ...order.lines.filter((l) => !paying.includes(l))]

  const counted: { amount: Cents; times: number }[] = []
  let takenBack = order.chargedBack
  for (const [amount, same] of groupBy(refunds.filter((r) => r.done && r.amount), (r) => r.amount!)) {
    const room = sum(paying, (l) => refundsThatFit(l, amount))
    if (!room && others.some((l) => refundsThatFit(l, amount))) continue // it belongs to something that was cancelled
    if (!room && others.some((l) => !l.paid)) check = true // it may belong to something that was cancelled
    // More refunds than things: Amazon took some of them back, and paid them again when the thing arrived after all.
    const again = room ? Math.max(0, same.length - room) : 0
    if (again > takenBack) check = true
    takenBack -= Math.min(again, takenBack)
    counted.push({ amount, times: same.length - again })
  }

  let amount = sum(counted, (c) => c.amount * c.times)
  if (takenBack && counted.length === 1) amount -= counted[0]!.amount * Math.min(takenBack, counted[0]!.times)
  // With several amounts, nobody can tell which one was taken back. And the file only says for sure that there was one charge.
  if (takenBack && counted.length && (counted.length > 1 || takenBack > 1)) check = true
  return { amount: Math.min(amount, Math.max(paid, 0)), check: check || amount > paid }
}

/** How many refunds of this amount a line can have: one for the whole line, or one for each of its items. */
function refundsThatFit({ paid, count }: Pick<Line, 'paid' | 'count'>, amount: Cents): number {
  if (paid === amount) return 1
  return paid && count > 1 && Math.abs(paid / count - amount) < 1 ? count : 0
}
