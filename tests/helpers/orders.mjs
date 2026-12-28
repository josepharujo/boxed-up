// Makes small invented order files in code, for damaged files and for thousands of lines.
import { inputFile } from './samples.mjs'

export const MADE = Date.parse('2026-01-10T15:00:00Z')
export const COLUMNS = ['Website', 'Order ID', 'Order Date', 'Currency', 'Unit Price', 'Unit Price Tax', 'Shipping Charge', 'Total Discounts', 'Total Owed', 'Shipment Item Subtotal', 'ASIN', 'Quantity', 'Order Status', 'Ship Date', 'Carrier Name & Tracking Number', 'Product Name', 'Shipping Address', 'Payment Instrument Type', 'Gift Message']

export const pad = (n, length) => String(n).padStart(length, '0')
export const orderId = (n) => `000-${pad(Math.floor(n / 1e7) + 1, 7)}-${pad(n % 1e7, 7)}`

/** One line, with ordinary values for everything that isn't given. */
export const orderLine = (n, more = {}) => ({
  'Website': 'Amazon.com', 'Order ID': orderId(n), 'Order Date': '2025-03-11T14:00:00Z', 'Currency': 'USD', 'Unit Price': '10.00', 'Unit Price Tax': '0.80', 'Shipping Charge': '0', 'Total Discounts': '0', 'Total Owed': '10.80', 'Shipment Item Subtotal': '10.00',
  'ASIN': `B0FAKE${pad(n, 4)}`, 'Quantity': '1', 'Order Status': 'Closed', 'Ship Date': '2025-03-12T14:00:00Z', 'Carrier Name & Tracking Number': `AMZN_US(TBA000000${pad(n, 6)})`, 'Product Name': `Thing, number ${n}`,
  'Shipping Address': 'DECOY PERSON 1 Nowhere Lane', 'Payment Instrument Type': 'DECOY CARD - 0000', 'Gift Message': 'DECOY MESSAGE', ...more,
})

const quoted = (value, separator) => (value.includes(separator) || /["\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)
/** The usual columns, and any others that the lines have. */
const columnsOf = (lines) => [...new Set([...COLUMNS, ...lines.flatMap(Object.keys)])]
export const toCsv = (lines, { columns = columnsOf(lines), separator = ',' } = {}) => [columns, ...lines.map((l) => columns.map((c) => l[c] ?? ''))].map((cells) => cells.map((c) => quoted(String(c), separator)).join(separator)).join('\r\n') + '\r\n'
export const ordersFile = (lines, name = 'Retail.OrderHistory.1.csv', made = MADE) => inputFile(name, toCsv(lines), made)

/** A table from a browser extension. MATCH says which of its usual columns is which, and whether the total is for the line. */
export const extensionFile = (rows, { columns = 'Order ID,Order Date,Title,Total', made = MADE } = {}) => inputFile('extension.csv', [columns, ...rows].join('\n') + '\n', made)
export const MATCH = { order: 'Order ID', date: 'Order Date', name: 'Title', amount: 'Total', amountIs: 'line' }

const table = (name, columns, lines, made) => inputFile(name, toCsv(lines, { columns }), made)
/** A Vine report. A line is { order, item, name, ordered, shipped, cancelled, value }, with dates such as '3/11/2025'. */
export const vineFile = (lines, { year = 2025, made = MADE, note = 'Values are in US dollars.' } = {}) => {
  const columns = ['Order Number', 'ASIN', 'Product Name', 'Order Type', 'Order Date', 'Shipped Date', 'Cancelled Date', 'Estimated Tax Value']
  const text = toCsv(lines.map(({ order, item, name = item, ordered = '3/11/2025', shipped = '3/12/2025', cancelled = '', value = '20.00' }) => (
    { 'Order Number': orderId(order), 'ASIN': item, 'Product Name': name, 'Order Type': cancelled ? 'CANCELLATION' : 'ORDER', 'Order Date': ordered, 'Shipped Date': shipped, 'Cancelled Date': cancelled, 'Estimated Tax Value': value })), { columns })
  return inputFile(`vine-${year}.csv`, `Amazon Vine Itemized Report for ${year}\r\n${text}${note}\r\n`, made)
}
/** Amazon's refund file. A line is { order, amount, at, payment, created, currency }. */
export const refundsFile = (lines, made = MADE) => table('Refund Details.csv',
  ['Order ID', 'Refund Amount', 'Currency', 'Refund Date', 'Payment Status', 'Reversal Status', 'Creation Date', 'Disbursement Type'],
  lines.map(({ order, amount, at = '2025-04-01T10:00:00Z', payment = 'Completed', created = at, currency = 'USD' }) => ({ 'Order ID': orderId(order), 'Refund Amount': amount, 'Currency': currency, 'Refund Date': at, 'Payment Status': payment, 'Reversal Status': 'Completed', 'Creation Date': created, 'Disbursement Type': 'Refund' })), made)
