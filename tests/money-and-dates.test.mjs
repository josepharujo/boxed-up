import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayNumber, daysInYear, everyDay, findDayFirst, makeClock, onlyDates, readWhen, weekdayOf } from '../src/data/dates.ts'
import { readCurrency, readMoney, readQuantity } from '../src/data/money.ts'

test('money', () => {
  const cases = {
    '21.60': 2160, '$21.60': 2160, '21.6': 2160, '0': 0, '0.00': 0, '1,234.56': 123456, '$1,234.56': 123456, '1.234,56 €': 123456, '1 234,56': 123456, '45,5': 4550, '1,234': 123400, '1.234.567': 123456700, '12,34,567.89': 123456789,
    '-45.00': -4500, '$-45.00': -4500, '-$45.00': -4500, '($45.00)': -4500, '45.00-': -4500, '−45.00': -4500, "'-5.5'": -550, "'0'": 0, 'USD 12.00': 1200, '12.00 USD': 1200, '£3': 300, '¥1,200': 120000, '.5': 50, '1.005': 101,
    'Rs. 500': 50000, 'Rs.1,500.50': 150050, 'CA$12.34': 1234, 'AU$5': 500, 'US$ 5.00': 500, 'CDN$ 5.00': 500, 'kr 45,00': 4500, 'R$ 45,90': 4590,
    '': null, 'Not Available': null, 'Not Applicable': null, 'N/A': null, 'free': null, '$2.99$2.99': null, '1.2.3': null, '12-34': null, '1,23,4': null, '(5': null, 'TBA000000000001': null,
  }
  for (const [text, cents] of Object.entries(cases)) assert.equal(readMoney(text), cents, text)
  assert.equal(readMoney(12.5), 1250)
  assert.equal(readMoney(0.1 + 0.2), 30)
  assert.equal(readMoney(null), null)
  assert.equal(readMoney(NaN), null)
})

test('quantities', () => {
  for (const [cell, n] of [['3', 3], [2, 2], ['1.0', 1], ["'4'", 4], ['0', 0], ['', null], ['Not Available', null], ['two', null], ['-1', null]]) assert.equal(readQuantity(cell), n, String(cell))
})

test('currencies come from the file, then from the amount, then from the website', () => {
  assert.equal(readCurrency('GBP'), 'GBP')
  assert.equal(readCurrency('', '£3.00'), 'GBP')
  assert.equal(readCurrency('Not Available', '3.00', 'Amazon.de'), 'EUR')
  assert.equal(readCurrency('', '$3.00', 'Amazon.com'), 'USD')
  assert.equal(readCurrency('', '3.00'), null) // then the other lines of the file decide
  // The file knows best, whatever the others say, and the amount knows better than the website.
  assert.equal(readCurrency('CAD', '£3.00', 'Amazon.de'), 'CAD')
  assert.equal(readCurrency('', '£3.00', 'Amazon.de'), 'GBP')
  const signs = {
    'CA$5': 'CAD', 'CDN$ 5': 'CAD', 'C$5': 'CAD', 'AU$5': 'AUD', 'A$5': 'AUD', 'US$5': 'USD', 'S$5': 'SGD', 'MX$5': 'MXN', 'R$ 5': 'BRL', '¥500': 'JPY', 'Rs. 500': 'INR', 'rs 500': 'INR', '499,00 kr': 'SEK', '179,90 zł': 'PLN', '1.899,90 TL': 'TRY',
    'AED 5': 'AED', '5 sar': 'SAR', 'EGP 5': 'EGP', 'CHF 5': 'CHF', '5 eur': 'EUR', '$5': '$', '5': null, '5 each': null, '\\500': 'JPY',
  }
  for (const [amount, code] of Object.entries(signs)) assert.equal(readCurrency('', amount), code, amount)
})

test('dates', () => {
  const noon = Date.UTC(2025, 2, 11, 12)
  for (const text of ['2025-03-11T12:00:00Z', '2025-03-11T12:00:00.000Z', '2025-03-11 12:00:00', '2025-03-11T07:00:00-05:00', '03/11/2025 12:00', '3/11/2025, 12:00:00 PM', '2025-03-11 12:00:00 UTC']) assert.equal(readWhen(text), noon, text)
  for (const text of ['2025-03-11', '03/11/2025', '3/11/25', 'March 11, 2025', '11 March 2025', 'Tuesday, March 11, 2025', '11.03.2025', '11. März 2025', '11 de marzo de 2025', '11-Mar-25', '11 mars 2025', '2025年3月11日', '11 de março de 2025', '11 maart 2025']) assert.equal(readWhen(text), '2025-03-11', text)
  assert.equal(readWhen('03/11/2025', true), '2025-11-03')
  assert.equal(readWhen('12:00:00 AM', false), null)
  for (const text of ['', 'Not Available', '02/30/2025', '2025-13-01', '13/13/2025', 'soon', '2025-03-11T25:00:00Z', '1025-03-11']) assert.equal(readWhen(text), null, text)
  assert.equal(readWhen('Tue Mar 11 2025 13:00:00 GMT+0100 (Central European Standard Time)'), noon)
  assert.equal(readWhen('11/03/2025 12:00 p. m.', true), noon)
  assert.deepEqual(['1/2/99', '1/2/24', '1er mars 2025'].map((text) => readWhen(text)), ['1999-01-02', '2024-01-02', '2025-03-01'])
  assert.equal(readWhen(`2025-03-11${' '.repeat(200)}x`), null) // nobody writes a date like that
  assert.equal(readWhen(new Date(noon)), noon)
  assert.equal(readWhen(new Date(Date.UTC(2025, 2, 11))), '2025-03-11')
})

test('times', () => {
  const at = (hours, minutes = 0, more = 0) => Date.UTC(2025, 2, 11, hours, minutes) + more
  const cases = {
    '0:05': at(0, 5), '9:30': at(9, 30), '23:59:59': at(23, 59, 59_000), '10:00:30.5': at(10, 0, 30_500), '10:00:30.123456789Z': at(10, 0, 30_123), '10:00 GMT': at(10),
    '12:00 AM': at(0), '12:30 am': at(0, 30), '1:05 AM': at(1, 5), '11:59 AM': at(11, 59), '12:59 PM': at(12, 59), '1:05 p.m.': at(13, 5), '11:59 PM': at(23, 59),
    '10:00+05:30': at(4, 30), '10:00-0330': at(13, 30), '10:00 +2': at(8), '23:30-01:00': at(24, 30), '0:30+01:00': at(-1, 30),
    '24:00': null, '10:60': null, '10:00:61': null, '10:5': null, '0:30 PM': null, '13:00 PM': null, '10:00 or so': null,
  }
  for (const [time, expected] of Object.entries(cases)) assert.equal(readWhen(`2025-03-11 ${time}`), expected, time)
})

test('the day or the month first', () => {
  assert.equal(findDayFirst([['03/14/2025', null]]), false)
  assert.equal(findDayFirst([['14/03/2025', null]]), true)
  assert.equal(findDayFirst([['03/04/2025', '03/06/2025']]), false) // the other way round it would take two months
  assert.equal(findDayFirst([['04/03/2025', '06/03/2025']]), true)
  assert.equal(findDayFirst([['03/03/2025', '04/04/2025']]), null)
  assert.deepEqual([[['13/12/2025', null]], [['12/13/2025', null]], [['12/12/2025', null]]].map(findDayFirst), [true, false, null]) // there are 12 months
  assert.equal(findDayFirst([['03/04/2025', '03/03/2025']]), false) // two clocks can be a day apart, but nothing ships a month too early
  assert.equal(findDayFirst([['03/05/2025', null], ['03/04/2025', '05/04/2025'], [null, '01/02/2025']]), true) // lines without one of the dates say nothing
  assert.equal(findDayFirst([['2025-03-04', '2025-03-06']]), false)
  assert.equal(findDayFirst([['04.03.2025', null]]), false) // dots always mean day first, so there is nothing to decide
})

test('a file whose times are all midnight has no times', () => {
  assert.equal(onlyDates([Date.UTC(2025, 0, 1), Date.UTC(2025, 5, 1)]), true)
  assert.equal(onlyDates([Date.UTC(2025, 0, 1), Date.UTC(2025, 5, 1, 9)]), false)
  assert.equal(onlyDates(['2025-01-01']), true)
})

test("the user's own clock", () => {
  const ny = makeClock('America/New_York'), newYear = Date.UTC(2026, 0, 1, 3, 30)
  assert.equal(ny.day(newYear), '2025-12-31')
  assert.equal(ny.hour(newYear), 22)
  assert.equal(makeClock('Asia/Tokyo').day(newYear), '2026-01-01')
  assert.equal(ny.day('2026-01-01'), '2026-01-01') // a day without a time never moves
  assert.equal(ny.hour('2026-01-01'), null)
  // The nights when the clocks change.
  assert.deepEqual([Date.UTC(2025, 2, 9, 6, 59), Date.UTC(2025, 2, 9, 7)].map(ny.hour), [1, 3])
  assert.deepEqual([Date.UTC(2025, 10, 2, 5, 30), Date.UTC(2025, 10, 2, 6, 30)].map(ny.hour), [1, 1])
  assert.equal(makeClock('Asia/Kolkata').hour(Date.UTC(2025, 0, 1, 19, 0)), 0)
})

test('the calendar', () => {
  assert.deepEqual([2023, 2024, 2025, 2100, 2000].map(daysInYear), [365, 366, 365, 365, 366])
  const [leap, normal] = [everyDay(2024), everyDay(2025)]
  assert.deepEqual([leap.length, leap[0], leap[59], leap[60], leap.at(-1)], [366, '2024-01-01', '2024-02-29', '2024-03-01', '2024-12-31'])
  assert.deepEqual([normal.length, normal[58], normal[59], normal.at(-1)], [365, '2025-02-28', '2025-03-01', '2025-12-31'])
  assert.deepEqual(['2025-03-09', '2025-03-10', '1969-12-31'].map(weekdayOf), [0, 1, 3])
  assert.equal(dayNumber('2025-05-20') - dayNumber('2025-03-11') - 1, 69)
})
