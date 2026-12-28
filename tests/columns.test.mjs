// How the app tells files apart. It goes by the names of the columns and nothing else.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guessColumns, isNotNeeded, looksLikeOrders, recognize } from '../src/data/columns.ts'

const what = (columns) => { const found = recognize(columns.split(', ')); return found && [found.kind, found.layout, ...found.missing] }

test('every kind of file is known by its columns, and a missing one is named', () => {
  const files = {
    // Regular orders have two columns that only Amazon uses, or one of those and two ordinary ones.
    'Order ID, Order Date, Product Name, Total Owed, Unit Price Tax': ['orders', 'old'],
    'Order ID, Order Date, Product Name, Total Amount, Original Quantity': ['orders', 'new'],
    'Order ID, Order Date, Product Name, Original Quantity': ['orders', 'new', 'Total Amount'],
    'Order ID, Order Date, Product Name, Quantity, Unit Price Tax': ['orders', 'old', 'Total Owed'],
    'Order ID, Order Date, Total Owed': ['orders', 'old', 'Product Name'],
    'Total Owed, Unit Price Tax': ['orders', 'old', 'Order ID', 'Order Date', 'Product Name'],
    'Order ID, Total Owed': null,
    'Order ID, Order Date, Product Name, Total Amount': null, // a browser extension can have these, and its total is for the order

    'Order ID, Refund Amount, Refund Date, Payment Status': ['refunds', 'new'],
    'Order ID, Refund Amount, Refund Date, Reversal Reason': ['refunds', 'new'],
    'Order ID, Refund Date, Reversal Reason, Reversal Status': ['refunds', 'new', 'Refund Amount'],
    'Order ID, Refund Amount, Refund Date': null,
    'Order ID, Refund Amount, Refund Date, Payment Status, Reversal ID': null, // another file, about the same refunds
    'OrderID, AmountRefunded, RefundCompletionDate': ['refunds', 'old'],
    'OrderID, AmountRefunded, ReversalID': ['refunds', 'old', 'RefundCompletionDate'],
    'OrderID, AmountRefunded': null,
    'AmountRefunded, ReversalID': null,

    'Order ID, Charge Status, Retrocharge Resolution': ['returns', 'new'],
    'Charge Status, Retrocharge Resolution': ['returns', 'new', 'Order ID'],
    'Order ID, Charge Status': null,
    'Order ID, Replacement Order ID': ['replacements', 'new'],
    'Replacement Order ID, Order Date': ['replacements', 'new', 'Order ID'],
    'Order ID, Order Date, Digital Order Item ID': ['digital', 'new'],
    'Order ID, Digital Order Item ID, Return Status': null,
    'Order ID, Digital Order Item ID, Monetary Component Type': null,
    'Digital Order Item ID, Order Date': null,

    // A Vine item needs a code or a name, and one of the two is enough.
    'Order Number, ASIN, Product Name, Order Type, Order Date, Estimated Tax Value': ['vine', 'new'],
    'Order Number, Product Name, Order Type, Order Date, Estimated Tax Value': ['vine', 'new'],
    'Order Number, ASIN, Order Type, Order Date, Estimated Tax Value': ['vine', 'new'],
    'Order Number, Order Type, Order Date, Estimated Tax Value': ['vine', 'new', 'ASIN'],
    'Order Number, Order Type, ASIN, ETV': ['vine', 'new', 'Order Date'],
    'Order Type, Order Date, ASIN, ETV': ['vine', 'new', 'Order Number'],
    'Order Type, ASIN, ETV': null,
    'Order Number, Shipped Date, Cancelled Date, Order Date, ASIN': null, // other tools have these, too
  }
  for (const [columns, expected] of Object.entries(files)) assert.deepEqual(what(columns), expected, columns)
})

test('which other tables are worth a question', () => {
  const orders = ['Order ID, Order Date', 'Order Number, Title, Price', 'Bestellnummer, Bestelldatum'], others = ['Order ID, Title', 'Order Date, Title, Price', 'Name, Address, City']
  for (const columns of orders) assert.ok(looksLikeOrders(columns.split(', ')), columns)
  for (const columns of others) assert.ok(!looksLikeOrders(columns.split(', ')), columns)
  assert.deepEqual([isNotNeeded(['Order ID', 'Return Reason Code']), isNotNeeded(['Order ID', 'Order Date'])], [true, false])
})

test('the first guess at the columns of another tool', () => {
  const guess = (columns) => guessColumns(columns.split(', ')), basics = { order: 'Order ID', date: 'Date', name: 'Title' }
  // Whether a "total" is for the order or for the line is never guessed.
  assert.deepEqual(guess('Order ID, Date, Title, Total Amount, Gift'), { ...basics, amount: 'Total Amount', giftCard: 'Gift' })
  // Only an order's total can leave out what a gift card paid, and only a line's total needs the price of one item.
  assert.deepEqual(guess('Order ID, Date, Title, Item Total, Unit Price, Gift'), { ...basics, amount: 'Item Total', amountIs: 'line', each: 'Unit Price' })
  assert.deepEqual(guess('Order ID, Date, Title, Unit Price, Gift'), { ...basics, amount: 'Unit Price', amountIs: 'item' })
  assert.deepEqual(guess('Title, Something'), { name: 'Title' })
})
