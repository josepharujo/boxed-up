import type { ChosenYear, Entry } from './chosen.ts'
import { groupBy, sum, sumKnown } from './lists.ts'
import type { Cents, Day, Receipt } from './types.ts'

/** Names what was bought that day until half of the items have a name. The rest are "other items." */
export function receiptOf(day: Day, { lines, items, hasReport }: ChosenYear): Receipt {
  // Without a report for this year, nothing about Vine is shown. Then it's just something that cost $0.
  const printed = ({ line }: Entry): { price: Cents | null; currency: string; vine: boolean } =>
    line.vine && hasReport
      ? { price: line.vine.value, currency: line.vine.currency, vine: true }
      : { price: line.vine ? 0 : line.paid, currency: line.currency, vine: false }

  const today = lines.filter((e) => e.order.day === day && !e.order.replacement)
  const total = sum(today, (e) => e.line.count)
  const enough = items.everything ? total : Math.ceil(total / 2)
  const shown: Receipt['lines'] = []
  let named = 0
  for (const entry of today) {
    const { count } = entry.line
    const name = count && named < enough ? items.name(entry.line) : null
    if (name === null) continue
    named += count
    shown.push({ name, count, ...printed(entry) })
  }

  const byCurrency = [...groupBy(today.map(printed), (p) => p.currency)].filter(([, list]) => list.some((p) => p.price !== null))
  const totals = byCurrency.map(([currency, list]) => {
    const totalOf = (vine: boolean) => sumKnown(list.filter((p) => p.vine === vine).map((p) => p.price))
    return { currency, paid: totalOf(false), vine: totalOf(true) }
  })
  return { lines: shown, others: total - named, totals }
}
