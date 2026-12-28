import { plain } from './text.ts'
import type { ColumnMatch, Layout, SourceKind } from './types.ts'

// What the app knows about column names. Files are recognized by these and nothing else: names of files and folders
// change, and people rename them. Every name is compared without capitals, spaces and punctuation.

/** Everything the app can pick up from a table, whatever its column is called there. */
export type Field =
  | 'order' | 'date' | 'name' | 'item' | 'quantity' | 'total' | 'currency' | 'status' | 'shipped' | 'tracking'
  | 'site' | 'department' | 'option' | 'unit' | 'tax' | 'shipping' | 'discount' | 'subtotal'
  | 'amount' | 'payment' | 'reversal' | 'created' | 'id' // refunds
  | 'charge' | 'why' | 'replacement' // returns and replacements
  | 'type' | 'cancelled' | 'value' // Vine
  | 'each' | 'giftCard' // a file from somewhere else, together with "amount"
/** The number of each column, counted from 0. */
export type Columns = Partial<Record<Field, number>>

/** The names that a column can have. The first one is Amazon's current name. */
type Names = Partial<Record<Field, string[]>>

const ORDERS: Names = {
  order: ['Order ID'],
  date: ['Order Date'],
  name: ['Product Name'],
  total: ['Total Amount', 'Total Owed'],
  item: ['ASIN'],
  quantity: ['Original Quantity', 'Quantity'],
  currency: ['Currency'],
  status: ['Order Status'],
  shipped: ['Ship Date'],
  tracking: ['Carrier Name & Tracking Number'],
  site: ['Website'],
  department: ['Department'],
  option: ['Shipping Option'],
  // Only for checking the total:
  unit: ['Unit Price'],
  tax: ['Unit Price Tax'],
  shipping: ['Shipping Charge'],
  discount: ['Total Discounts'],
  subtotal: ['Shipment Item Subtotal'],
}
const REFUNDS: Names = {
  order: ['Order ID'],
  amount: ['Refund Amount'],
  date: ['Refund Date'],
  currency: ['Currency'],
  payment: ['Payment Status'],
  reversal: ['Reversal Status'],
  created: ['Creation Date'],
}
const OLD_REFUNDS: Names = {
  order: ['OrderID'],
  amount: ['AmountRefunded'],
  date: ['RefundCompletionDate'],
  currency: ['Currency'],
  payment: ['Status'],
  id: ['ReversalID'],
}
const RETURNS: Names = {
  order: ['Order ID'],
  charge: ['Charge Status'],
  why: ['Retrocharge Resolution'],
  id: ['Contract Unit ID'],
  status: ['Return Receivable State'],
}
const REPLACEMENTS: Names = { order: ['Order ID'], replacement: ['Replacement Order ID'] }
const DIGITAL: Names = { order: ['Order ID'], date: ['Order Date'] }
const VINE: Names = {
  order: ['Order Number'],
  item: ['ASIN'],
  name: ['Product Name'],
  type: ['Order Type'],
  date: ['Order Date'],
  shipped: ['Shipped Date'],
  cancelled: ['Cancelled Date', 'Canceled Date'],
  value: ['Estimated Tax Value', 'Consideration Amount', 'Estimated Taxable Value', 'Taxable Value', 'Fair Market Value', 'ETV', 'FMV'],
}

// Names that only these files use. An extension's "Total Amount" is an order total, so they matter.
const ONLY_ORDERS = [
  'totalowed', 'originalquantity', 'unitpricetax', 'totaldiscounts', 'shipmentitemsubtotal', 'shipmentitemsubtotaltax',
]
const ONLY_REFUNDS = ['reversalstatus', 'reversalreason', 'reversalamountstate', 'directdebitrefundamount', 'disbursementtype']
const ONLY_VINE = ['ordernumber', 'ordertype', 'shippeddate', 'cancelleddate', 'canceleddate', ...VINE.value!.map(plain)]
// Other tables from Amazon that hold nothing the app needs, though some look a little like orders.
const NOT_NEEDED = [
  'returnreasoncode', 'contractid', 'reversalid', 'cartdomain', 'dateaddedtocart', 'monetarycomponenttype',
  'monetarycomponenttypecode', 'digitalorderitemid', 'claimcode', 'loanprogram', 'photographid',
  'returnauthorizationid', 'isorderapreorder',
]

export interface Recognized {
  kind: SourceKind
  layout: Layout
  at: Columns
  /** Columns the app can't do without that aren't there, by the name Amazon uses. */
  missing: string[]
}

/** Works out what a table is from its column names, or null if the app has no use for it. */
export function recognize(header: readonly unknown[]): Recognized | null {
  const names = header.map(plain)
  const has = (name: string) => names.includes(name)
  const count = (list: string[]) => list.filter(has).length
  const found = (kind: SourceKind, layout: Layout, columns: Names, needed: Field[]): Recognized => {
    const at: Columns = {}
    for (const [field, options] of Object.entries(columns)) {
      const i = positionOf(options, names)
      if (i >= 0) at[field as Field] = i
    }
    const label = (field: Field) => (field === 'total' && layout === 'old' ? 'Total Owed' : columns[field]![0]!)
    return { kind, layout, at, missing: needed.filter((field) => at[field] === undefined).map(label) }
  }

  if (has('digitalorderitemid')) {
    const isOrders = has('orderid') && !has('returnstatus') && !has('monetarycomponenttype')
    return isOrders ? found('digital', 'new', DIGITAL, []) : null
  }
  if (has('amountrefunded')) {
    const isRefunds = has('orderid') && (has('reversalid') || has('refundcompletiondate'))
    return isRefunds ? found('refunds', 'old', OLD_REFUNDS, ['date']) : null
  }
  if (has('chargestatus') && has('retrochargeresolution')) return found('returns', 'new', RETURNS, ['order'])
  if (has('replacementorderid')) return found('replacements', 'new', REPLACEMENTS, ['order'])
  const refunds = count(ONLY_REFUNDS)
  if (refunds >= 2 || (has('refundamount') && (refunds === 1 || has('paymentstatus')))) {
    return has('reversalid') ? null : found('refunds', 'new', REFUNDS, ['order', 'amount', 'date'])
  }

  const orders = count(ONLY_ORDERS)
  const basics = count(['orderid', 'orderdate', 'productname', 'asin'])
  if (orders >= 2 || (orders === 1 && basics >= 2)) {
    const isOld = has('totalowed') || (has('quantity') && !has('originalquantity'))
    return found('orders', isOld ? 'old' : 'new', ORDERS, ['order', 'date', 'name', 'total'])
  }

  const vine = count(ONLY_VINE)
  // Files from other tools can have an "Order Number" and a "Shipped Date," too.
  const isVine = has('ordertype') || VINE.value!.some((name) => has(plain(name)))
  if (isVine && (vine >= 3 || (vine === 2 && basics >= 2))) {
    const report = found('vine', 'new', VINE, ['order', 'date', 'value'])
    if (report.at.item === undefined && report.at.name === undefined) report.missing.push('ASIN')
    return report
  }
  return null
}

/** The number of the first column that has one of these names, trying them in order. -1 if there is none. */
const positionOf = (options: string[], names: string[]): number =>
  options.map((option) => names.indexOf(plain(option))).find((i) => i >= 0) ?? -1

/** True for a table of Amazon's that the app knows and doesn't need, such as the shopping cart. */
export const isNotNeeded = (header: readonly unknown[]): boolean => header.map(plain).some((name) => NOT_NEEDED.includes(name))

// ---------------------------------------------------------------- files from somewhere else

// Common names in the files that browser extensions make, most telling first. This only fills in the "match your
// columns" screen. The user has the last word, because names such as "Total Amount" mean different things.
const GUESSES: Partial<Record<keyof ColumnMatch, string[]>> = {
  order: [
    'Order ID', 'Order Number', 'Order No', 'Order #', 'Order',
    'Bestellnummer', 'Número de pedido', 'Numéro de commande', '注文番号',
  ],
  date: [
    'Order Date', 'Order Placed', 'Order Placed Date', 'Date Ordered', 'Purchase Date', 'Date',
    'Bestelldatum', 'Fecha del pedido', 'Date de commande', '注文日',
  ],
  name: [
    'Product Name', 'Item Title', 'Product Title', 'Title', 'Item Name', 'Description', 'Product', 'Item Titles', 'Items',
    'Item', 'Artikel', '商品名',
  ],
  item: ['ASIN', 'ASIN/ISBN', 'Item Number/ASIN', 'Item ASIN'],
  quantity: ['Quantity', 'Item Quantity', 'Qty', 'Menge', 'Cantidad', '個数'],
  amount: [
    'Total Price', 'Line Item Total', 'Item Total', 'Line Total', 'Item Net Total', 'Item Price', 'Unit Price', 'Price',
    'Order Total', 'Order Grand Total', 'Grand Total', 'Total Amount', 'Total', 'Amount', '価格',
  ],
  each: ['Unit Price', 'Item Price'],
  giftCard: ['Gift', 'Gift Card', 'Gift Card Amount'],
  currency: ['Currency', 'Currency Code'],
  shipped: ['Ship Date', 'Shipped Date', 'Shipment Date', 'Date Shipped'],
  tracking: ['Tracking ID', 'Tracking Number', 'Tracking Numbers', 'Carrier Name & Tracking Number'],
  status: ['Order Status', 'Status', 'Shipping Status', 'Shipment Status'],
}
const FOR_THE_LINE = ['totalprice', 'lineitemtotal', 'itemtotal', 'linetotal', 'itemnettotal']
const FOR_ONE_ITEM = ['itemprice', 'unitprice', 'price', '価格']

/** The app's best guess at which column is which. */
export function guessColumns(header: readonly string[]): ColumnMatch {
  const names = header.map(plain)
  const found = Object.entries(GUESSES).map(([field, options]) => [field, positionOf(options, names)] as const).filter(([, i]) => i >= 0)
  const match: ColumnMatch = Object.fromEntries(found.map(([field, i]) => [field, header[i]!]))
  const amount = plain(match.amount)
  // An order's total is never guessed: whether a "total" is for the order or the line is the one thing to ask.
  if (FOR_THE_LINE.includes(amount)) match.amountIs = 'line'
  else if (FOR_ONE_ITEM.includes(amount)) match.amountIs = 'item'
  if (match.each === match.amount || match.amountIs !== 'line') delete match.each
  if (match.amountIs) delete match.giftCard // only an order's total can leave out what a gift card paid
  return match
}

/** True if a table could be a list of orders, so it's worth asking the user about it. */
export const looksLikeOrders = (header: readonly string[]): boolean => {
  const { order, date, name, amount } = guessColumns(header)
  return order !== undefined && (date !== undefined || (name !== undefined && amount !== undefined))
}
