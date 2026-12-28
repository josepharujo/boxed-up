import { monthNamed } from './months.ts'
import type { Cell, Cents } from './types.ts'

const NOTHING = /^(not available|not applicable|n\/a|none|null|[-–—]*)$/i

/** True for an empty cell and for the words Amazon writes when there is nothing to say. */
export const isNothing = (cell: Cell | undefined): boolean => cell === null || cell === undefined || NOTHING.test(String(cell).trim())

/** Text from a cell, or "" if there is nothing in it. */
export const readText = (cell: Cell | undefined): string => (isNothing(cell) ? '' : String(cell).trim())

// A currency sign or code can stand before the minus sign, after it, or at the end.
const AMOUNT = /^([^\d.,()+\-]{0,4})([-+(]?)([^\d.,()+\-]{0,4})([\d.,]+)([^\d.,()+\-]{0,4})([-)]?)([^\d.,()+\-]{0,4})$/
/** The dot in "Rs. 500" and "kr. 500" belongs to the letters. */
const ABBREVIATION = /(\p{L})\./gu

/**
 * An amount of money in hundredths, or null if there is none or it can't be read.
 * Takes $1,234.56, 1.234,56 €, '-5.5', ($45.00) and 45.00-.
 */
export function readMoney(cell: Cell | undefined): Cents | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? Math.round(cell * 100) : null
  if (typeof cell !== 'string' || isNothing(cell)) return null
  const plain = cell.replace(ABBREVIATION, '$1').replace(/[\s\u00a0\u202f\u2009'’"]/g, '').replace(/[\u2212\u2010-\u2013]/g, '-')
  const m = AMOUNT.exec(plain)
  if (!m) return null
  const [, a = '', before = '', b = '', digits = '', c = '', after = '', d = ''] = m
  if ((a + b + c + d).length > 4 || (before === '(') !== (after === ')')) return null
  if ([a, b, c, d].some(monthNamed)) return null // a German Excel turns 9.99 into "Sep 99"
  const amount = readDigits(digits)
  if (amount === null) return null
  return before === '-' || before === '(' || after === '-' ? -amount || 0 : amount
}

function readDigits(digits: string): Cents | null {
  if (/^00/.test(digits)) return null // a number of something, not an amount
  const comma = digits.lastIndexOf(',')
  const dot = digits.lastIndexOf('.')
  let at = Math.max(comma, dot) // where the decimals start
  if (comma >= 0 && dot >= 0) {
    if (digits.indexOf(digits[at]!) !== at) return null // the last one can only be there once
  } else if (comma >= 0) {
    if (/^\d{1,3}(,\d{2,3})*,\d{3}$/.test(digits)) at = -1 // 1,234
    else if (!/^\d+,\d{1,2}$/.test(digits)) return null
  } else if (dot >= 0 && digits.indexOf('.') !== dot) {
    if (!/^\d{1,3}(\.\d{3})+$/.test(digits)) return null
    at = -1 // 1.234.567
  }
  const whole = (at < 0 ? digits : digits.slice(0, at)).replace(/[.,]/g, '')
  const rest = at < 0 ? '' : digits.slice(at + 1)
  if (!whole && !rest) return null
  // Rounded by hand, because 1.005 x 100 isn't quite 100.5 in JavaScript.
  return Number(whole || '0') * 100 + Math.floor((Number(rest.padEnd(3, '0').slice(0, 3)) + 5) / 10)
}

/** How many of something, or null if the file doesn't say. */
export function readQuantity(cell: Cell | undefined): number | null {
  if (isNothing(cell)) return null
  const n = Number(String(cell).trim().replace(/^'|'$/g, '').replace(',', '.'))
  if (!Number.isFinite(n) || n < 0) return null
  return n === 0 ? 0 : Math.max(1, Math.round(n))
}

/** Every code there is, such as USD. */
const CODES = new Set(Intl.supportedValuesOf('currency'))
const BY_SIGN: [string, RegExp][] = [
  ['USD', /US\$/], ['GBP', /£/], ['EUR', /€/], ['CAD', /CDN|CA?\$/], ['AUD', /AU?\$/], ['MXN', /MX\$/], ['BRL', /R\$/],
  ['SGD', /S\$/], ['JPY', /[¥￥\\]/], ['INR', /₹|\bRS/], ['SEK', /KR/], ['PLN', /ZŁ/], ['TRY', /₺|TL/],
]
const BY_SITE: [string, RegExp][] = [
  ['USD', /\.com$/], ['GBP', /\.co\.uk$/], ['EUR', /\.(de|fr|es|it|nl|ie|at|com\.be)$/], ['CAD', /\.ca$/], ['AUD', /\.com\.au$/],
  ['JPY', /\.co\.jp$/], ['INR', /\.in$/], ['MXN', /\.com\.mx$/], ['BRL', /\.com\.br$/],
  ['SEK', /\.se$/], ['PLN', /\.pl$/], ['TRY', /\.com\.tr$/], ['AED', /\.ae$/],
  ['SAR', /\.sa$/], ['SGD', /\.sg$/], ['EGP', /\.eg$/],
]
const findIn = (list: [string, RegExp][], text: string) => list.find(([, clue]) => clue.test(text))?.[0]

/**
 * The currency of a line: what the file says, or the best clue from the amount or the website. "$" if that's the only
 * clue, because several countries write their money that way. Null if there is none at all.
 */
export function readCurrency(cell: Cell | undefined, amount?: Cell, site = ''): string | null {
  const code = readText(cell).toUpperCase()
  if (/^[A-Z]{3}$/.test(code)) return code
  const text = `${code} ${readText(amount).toUpperCase()}`
  const named = text.match(/[A-Z]+/g)?.find((word) => CODES.has(word))
  return named ?? findIn(BY_SIGN, text) ?? findIn(BY_SITE, site.toLowerCase()) ?? (text.includes('$') ? '$' : null)
}
