import { earliest, latest } from './dates.ts'
import { mostCommon } from './lists.ts'
import { isNothing, readCurrency, readMoney, readQuantity, readText } from './money.ts'
import { readCode, readDates, readRows, type Boxes, type ReadLines, type Reading, type Row } from './rows.ts'
import { isOrderNumber } from './tables.ts'
import { cleanName } from './text.ts'
import type { ColumnMatch, DigitalOrder, OrderLine, When } from './types.ts'
import { categoriesIn } from './words/departments.ts'

// Reads the regular orders, from Amazon's own file or from any other.

const DIGITAL_ORDER = /^D\d\d-/i
const STORE_SITE = /^(wholefoods\.com|amazon( fresh)?)$/i
const GROCERY_SITE = /^(panda01|primenow)/i
/** These are stores, unless there is a tracking number. Then somebody brought it. */
const GROCERY_WITH_BOX = /^(wholefoods|amazon fresh)/i

export const isStoreSite = (site: string): boolean => STORE_SITE.test(site)
/** True for groceries that somebody brought to your door, going by the website. */
export const isDelivery = (site: string, boxes: number[]): boolean =>
  GROCERY_SITE.test(site) || (GROCERY_WITH_BOX.test(site) && boxes.length > 0)
export const isDigital = (order: string): boolean => DIGITAL_ORDER.test(order)

/** How many things a line is about. One that was cancelled can say 0, but one that was never sent is about nothing. */
export const thingsOn = ({ quantity, cancelled }: Pick<OrderLine, 'quantity' | 'cancelled'>): number =>
  (quantity === 0 && cancelled ? 1 : quantity ?? 1)

/** Digital orders that are mixed in with the others go into a list of their own. */
export function readOrders(reading: Reading, boxes: Boxes): ReadLines<OrderLine> & { digital: DigitalOrder[] } {
  const { source, answers } = reading
  const { rows, skipped, skip } = readRows(reading, boxes)
  const dates = readDates(rows, ['date', 'shipped'], answers)
  const lines: OrderLine[] = []
  const digital: DigitalOrder[] = []
  const placed: (When | null)[] = []

  for (const row of rows) {
    if (row.remark && isNothing(row.cells.name)) continue // with a name in the right place, it was an item
    const order = readCode(row.cells.order)
    if (!isOrderNumber(order)) { skip(row, 'no-order-number'); continue }
    const at = dates.read(row, 'date')[0] ?? null
    placed.push(at)
    if (isDigital(order)) digital.push({ source, order, at })
    else if (at === null) skip(row, 'no-date')
    else {
      const line = readLine(row, { source, order, at, shipped: dates.read(row, 'shipped') })
      lines.push(answers.match ? { ...line, ...matchedMoney(row, line, answers.match) } : line)
    }
  }
  if (!holdsDepartments(rows)) for (const line of lines) line.department = ''
  fillCurrencies(lines)
  const shipped = lines.flatMap((l) => l.shipped)
  return {
    lines, digital, skipped, askDayFirst: dates.ask,
    latest: latest([...placed, ...shipped]), first: earliest(placed), last: latest(placed),
  }
}

/** The currencies that are nothing but "$" in their own country. */
const DOLLARS = ['USD', 'CAD', 'AUD', 'MXN', 'SGD']

/** A line that doesn't tell its currency has the one that most others in the file have. But "$" never stands for pounds. */
function fillCurrencies(lines: OrderLine[]): void {
  const usual = mostCommon(lines.flatMap((l) => l.currency ?? []))
  for (const line of lines) {
    line.currency ??= usual
    if (line.currency === '$') line.currency = DOLLARS.includes(usual!) ? usual : null
  }
}

/** In the files of Amazon Business, this column names a company's own teams. One of them can be called "Kitchen," too. */
function holdsDepartments(rows: Row[]): boolean {
  const all = rows.map((row) => readText(row.cells.department)).filter(Boolean)
  return all.filter(categoriesIn).length * 2 >= all.length
}

function readLine({ cells, line, copy, boxes, rabbit }: Row, known: Pick<OrderLine, 'source' | 'order' | 'at' | 'shipped'>): OrderLine {
  const name = cleanName(readText(cells.name))
  const code = readCode(cells.item).toUpperCase()
  const site = readText(cells.site)
  const status = readText(cells.status)
  const cancelled = /cancel/i.test(status)
  const quantity = readQuantity(cells.quantity)
  const unit = readMoney(cells.unit)
  const [tax, shipping, discount] = [cells.tax, cells.shipping, cells.discount].map((c) => readMoney(c) ?? 0) as [number, number, number]
  return {
    ...known, line, copy, boxes, name, site, quantity,
    item: (code !== '_ASINLESS_' && code) || name || `${known.order} line ${line}`,
    total: readMoney(cells.total),
    currency: readCurrency(cells.currency, [cells.total, cells.amount, cells.each].find((c) => !isNothing(c)), site),
    cancelled,
    open: /^(new|authori[sz]ed|pending)/i.test(status),
    department: categoriesIn(readText(cells.department)) ? readText(cells.department) : '',
    grocery: rabbit || isDelivery(site, boxes) || /scheduled-houdini/i.test(readText(cells.option)),
    parts: unit === null ? null : (unit + tax) * thingsOn({ quantity, cancelled }) + shipping - Math.abs(discount),
    goods: unit === null ? null : unit * (quantity ?? 1),
    subtotal: readMoney(cells.subtotal),
  }
}

/** Money and currency for a file whose columns the user matched by hand. There is nothing to check them with. */
function matchedMoney({ cells }: Row, { quantity, currency }: OrderLine, match: ColumnMatch): Partial<OrderLine> {
  const count = quantity ?? 1
  const amount = readMoney(cells.amount)
  const each = readMoney(cells.each)
  const money = { parts: null, goods: null, subtotal: null, total: null, currency }
  if (cells.currency === undefined && /^[A-Z]{3}$/.test(match.currency ?? '')) money.currency = match.currency!

  if (match.amountIs === 'item') return { ...money, total: amount === null ? null : amount * count }
  if (match.amountIs === 'line') return { ...money, total: amount ?? (each === null ? null : each * count) }
  if (match.amountIs !== 'order') return money
  // This cell can hold a label next to the amount.
  const giftCard = match.giftCard ? Math.abs(readMoney(readText(cells.giftCard).replace(/[^\d.,]/g, '')) ?? 0) : 0
  return { ...money, orderTotal: amount === null ? null : amount + giftCard }
}
