import { earliest, latest } from './dates.ts'
import { groupBy } from './lists.ts'
import { isNothing, readCurrency, readMoney, readText } from './money.ts'
import { readCode, readDates, readRows, type ReadLines, type Reading, type Row, type Rows } from './rows.ts'
import { isOrderNumber } from './tables.ts'
import { plain } from './text.ts'
import type { Chargeback, DigitalOrder, Imported, RefundLine, SkippedLine } from './types.ts'

// Reads the smaller tables in Amazon's ZIP: refunds, charges, replacements and digital orders.

const PAID = /^(completed?|)$/i
const NOT_PAID = /fail|pending|cancel/i

export function readRefunds(reading: Reading): ReadLines<RefundLine> {
  const { source, answers } = reading
  const { rows, skipped, skip } = readRows(reading)
  const dates = readDates(rows, ['date'], answers)
  const byKey = new Map<string, RefundLine>()
  const printed = new Set<string>()
  for (const row of rows) {
    const { cells } = row
    const order = orderIn(row, skip)
    if (!order) continue
    const at = dates.read(row, 'date')[0] ?? null
    const amount = readMoney(cells.amount)
    const currency = readCurrency(cells.currency, cells.amount)
    const id = readText(cells.id)
    const key = id ? `id ${id}` : [order, at ?? readText(cells.date), amount, currency].join(' ')
    const done = PAID.test(readText(cells.payment)) && !NOT_PAID.test(readText(cells.reversal))
    // Printed twice with the same creation date, too: that could also be two real refunds.
    const print = `${key} ${readText(cells.created)}`
    const twin = !id && !isNothing(cells.created) && printed.has(print)
    printed.add(print)
    const same = byKey.get(key)
    if (same) Object.assign(same, { done: same.done || done, twin: same.twin || twin })
    else byKey.set(key, { source, line: row.line, order, at, amount: amount && Math.abs(amount), currency: currency === '$' ? null : currency, key, done, twin })
  }
  const lines = [...byKey.values()]
  return { ...undated(lines, skipped), latest: latest(lines.map((l) => l.at)), askDayFirst: dates.ask }
}

/** The order number of a line, or null if there is none. Then the line is listed as skipped, unless it's only a remark. */
function orderIn(row: Row, skip: Rows['skip']): string | null {
  const order = readCode(row.cells.order)
  if (isOrderNumber(order)) return order
  if (!row.remark) skip(row, 'no-order-number')
  return null
}

/** What a table without order dates has to say about itself. */
const undated = <T>(lines: T[], skipped: SkippedLine[]): ReadLines<T> =>
  ({ lines, skipped, latest: null, first: null, last: null, askDayFirst: false })

/**
 * From this table, only the order number and what was charged are read. It repeats each return of an order many times, and
 * says of all of them that there was a charge. But only what didn't come back in time has "expired" and was charged.
 */
export function readChargebacks(reading: Reading): ReadLines<Chargeback> {
  const reasons: Record<string, Chargeback['why']> = { advancedrefund: 'refund', replacementorder: 'replacement' }
  const { rows, skipped, skip } = readRows(reading)
  const charged: { order: string; why: Chargeback['why']; expired: string | null }[] = []
  for (const row of rows) {
    const { cells } = row
    const order = orderIn(row, skip)
    const why = reasons[plain(readText(cells.why))]
    if (!order || !why || plain(readText(cells.charge)) !== 'chargesuccess') continue
    charged.push({ order, why, expired: plain(readText(cells.status)) === 'expired' ? readText(cells.id) : null })
  }
  const lines = [...groupBy(charged, (c) => `${c.why} ${c.order}`).values()].map((same) => {
    const { order, why } = same[0]!
    const expired = new Set(same.map((c) => c.expired).filter((id) => id !== null))
    return { source: reading.source, order, why, times: Math.max(1, expired.size) }
  })
  return undated(lines, skipped)
}

/** The orders that replaced another one. Most lines say "No Replacement Order ID". */
export function readReplacements(reading: Reading): ReadLines<Imported['replacements'][number]> {
  const { rows, skipped } = readRows(reading)
  const numbers = rows.map((row) => readCode(row.cells.replacement)).filter(isOrderNumber)
  return undated([...new Set(numbers)].map((order) => ({ source: reading.source, order })), skipped)
}

/** Only counted, so the app can say that they are left out. Each item has several lines, so keep one for each order. */
export function readDigital(reading: Reading): ReadLines<DigitalOrder> {
  const { rows, skipped, skip } = readRows(reading)
  const dates = readDates(rows, ['date'], {})
  const found = new Map<string, DigitalOrder>()
  for (const row of rows) {
    const order = orderIn(row, skip)
    const at = dates.read(row, 'date')[0] ?? null
    if (order) found.set(order, { source: reading.source, order, at: earliest([at, found.get(order)?.at ?? null]) })
  }
  return undated([...found.values()], skipped)
}
