import { isGiftCard, type ChosenYear, type Entry } from './chosen.ts'
import { makeClock, monthOf, yearOf } from './dates.ts'
import { sum } from './lists.ts'
import type { Cents, Line, Order, Review } from './types.ts'

/** What the review screen says about the chosen year. */
export function reviewOf(chosen: ChosenYear, refundsToCheck: Order[], timeZone: string): Review {
  const { library, year, everyOrder, orders, lines, things, ordered, cover, currency, hasReport, hasNextReport } = chosen
  const clock = makeClock(timeZone)
  const itemsIn = (o: Order) => sum(o.lines, (l) => l.count)
  const money = (lines: Line[]): Cents => sum(lines.filter((l) => l.currency === currency), (l) => l.paid ?? 0)
  const numbers = (list: Order[]) => list.map((o) => o.id).sort()

  const digital = [...library.digital.values()].filter((at) => at !== null && yearOf(clock.day(at)) === year)
  const stores = everyOrder.filter((o) => o.store && itemsIn(o))
  const giftCards = orders.flatMap((order) => order.lines.filter((line) => isGiftCard(line, order)).map((line) => ({ order, line })))
  // What a gift card cost can be part of the total of an order with other things in it.
  const hasPrice = ({ order, line }: Entry) => line.paid !== null || order.lines.some((l) => l.kind === 'total' && isGiftCard(l, order))
  const isFree = (o: Order) => o.lines.every((l) => l.vine || l.paid === 0)
  const isUnknown = ({ order, line }: Entry) => {
    if (line.vine) return hasReport && line.vine.value === null
    return line.paid === null && !order.lines.some((l) => l.kind === 'total')
  }

  return {
    privateItems: sum(things.filter((e) => chosen.items.isPrivate(e.line)), (e) => e.line.count),
    digitalOrders: digital.length,
    storeOrders: stores.length,
    storeItems: sum(stores, itemsIn),
    giftCards: {
      items: sum(giftCards, (e) => e.line.count),
      money: giftCards.every(hasPrice) ? money(giftCards.map((e) => e.line)) : null,
    },
    groceryOrders: everyOrder.filter((o) => o.grocery && itemsIn(o)).length,
    replacements: orders.filter((o) => o.replacement && itemsIn(o)).length,
    freeWaiting: [...new Set(ordered.filter((e) => e.line.waiting && !e.line.vine).map((e) => e.order))].filter(isFree).length,
    vineCharges: money(things.map((e) => e.line).filter((l) => l.vine)),
    unknownAmounts: lines.filter(isUnknown).length,
    missingQuantity: things.filter((e) => e.line.noQuantity).length,
    zeroQuantity: sum(orders, (o) => o.neverSent),
    identicalLines: numbers(orders.filter((o) => o.identicalLines)),
    repeatedTotals: numbers(orders.filter((o) => o.repeatedTotal)),
    refundsToCheck: numbers(refundsToCheck),
    lateDecember: hasReport && !hasNextReport && cover.covers.vine !== null && monthOf(cover.covers.vine.to) === 12,
    refundsWithoutOrder: library.refundsWithoutOrder,
    skippedLines: library.skipped,
    questions: [...new Set(library.questions.map((q) => q.question))],
  }
}
