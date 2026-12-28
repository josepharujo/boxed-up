// The shapes that travel through the app: files go in one end, a finished year comes out the other.
// The rules behind them are in docs/how-the-numbers-work.md and docs/export-formats.md.

/** A day on the calendar, such as "2025-03-11". It has no time zone, so it never moves. */
export type Day = string
/** An exact moment, in milliseconds since 1970. Which day it falls on depends on where the user is. */
export type Moment = number
/** When something happened: the exact moment if the file knows it, otherwise only the day. */
export type When = Moment | Day
/** Money in hundredths, so 21.60 is 2160. Always a whole number. */
export type Cents = number

// ---------------------------------------------------------------- 1. Read

/** Somewhere bytes can be read from, so a big ZIP never has to be loaded as a whole. */
export interface Bytes {
  size: number
  read(from: number, to: number): Promise<Uint8Array<ArrayBuffer>>
}

/** A file as the user picked it. */
export interface InputFile extends Bytes {
  /** Its name, with the folders it was in if a whole folder was added. */
  name: string
  /** The file's own date. Only used when Amazon didn't store a better one inside. */
  modified: Moment
}

export type Cell = string | number | Date | boolean | null

// ---------------------------------------------------------------- 2. Import

export type SourceKind = 'orders' | 'refunds' | 'returns' | 'replacements' | 'digital' | 'vine'
/** Amazon's newer or older layout, or a file made by something else, such as a browser extension. */
export type Layout = 'new' | 'old' | 'other'

/** One table that was read and is in use. A file inside a ZIP counts on its own. */
export interface Source {
  /** A fingerprint of its contents, so the same file is never used twice. */
  id: string
  /** Its name for the review screen. */
  name: string
  kind: SourceKind
  layout: Layout
  /**
   * Amazon's older files are numbered, such as Retail.OrderHistory.1.csv and .2.csv. Those from one download share a
   * set, and count as one file. A table is in several sets if there are copies of it, each with a date of its own.
   */
  sets: { name: string; part: number; made: Moment }[]
  made: Moment
  /** False if Amazon stored no date and only the file's own date is known. */
  madeInside: boolean
  /** The latest date in any of its columns. */
  latest: When | null
  /** The first and the last date anything was ordered. */
  first: When | null
  last: When | null
  lines: number
  /** True if 03/04/2025 could be March or April in this file, and the app should ask. */
  askDayFirst: boolean
  /** The names of its columns, if the user said which one is which. So the app can ask again. */
  columns?: string[]
  vine?: VineReport
}

export interface VineReport {
  year: number
  /** False if the title was gone, so the year is only a guess. */
  yearKnown: boolean
  /** Null if the report doesn't say. */
  currency: string | null
}

/** One line of the regular orders, with nothing private in it. */
export interface OrderLine {
  source: string
  line: number
  order: string
  at: When
  name: string
  /** The item's code, or its name if it has none. Everything about "the same item" goes by this. */
  item: string
  /** Null if the file doesn't say. */
  quantity: number | null
  /** What this line cost, everything included. Null if unknown. */
  total: Cents | null
  /** Null if nothing in the file tells. */
  currency: string | null
  cancelled: boolean
  /** Amazon says New or Authorized: it may not have shipped yet. */
  open: boolean
  shipped: When[]
  /** Tracking numbers, already swapped for box 1, box 2 and so on. */
  boxes: number[]
  site: string
  department: string
  /** Delivered groceries, as far as this line can tell. */
  grocery: boolean
  /** (unit price + tax) x quantity + shipping - discounts. Only for checking the total. */
  parts: Cents | null
  /** Unit price x quantity, and what the file says the whole shipment came to. Only for checking identical lines. */
  goods: Cents | null
  subtotal: Cents | null
  /** Which copy this is of a completely identical line in the same file: 0 for the first one. */
  copy: number
  /** Set if the file only knows what the whole order cost. */
  orderTotal?: Cents | null
}

export interface VineLine {
  source: string
  line: number
  order: string
  item: string
  name: string
  cancellation: boolean
  at: When | null
  shipped: When | null
  value: Cents | null
}

export interface RefundLine {
  source: string
  line: number
  order: string
  at: When | null
  amount: Cents | null
  /** Null if the file doesn't say. Then it's the one of the order. */
  currency: string | null
  /** Two lines with the same key are one refund, printed twice. */
  key: string
  /** False if it failed, is still pending or was cancelled. */
  done: boolean
  /** True if the file prints it twice in a way that could also be two real refunds. */
  twin: boolean
}

/** Amazon took money back after an early refund, or charged for a replaced item that never came back. */
export interface Chargeback {
  source: string
  order: string
  why: 'refund' | 'replacement'
  /** For how many things of that order. */
  times: number
}

export interface DigitalOrder {
  source: string
  order: string
  at: When | null
}

export type ProblemCode =
  | 'json' | 'pdf' | 'locked' | 'damaged' | 'empty' | 'too-big' | 'not-a-table'
  /** From Numbers or LibreOffice, or one of Excel's other formats. Saving it as .xlsx or .csv helps. */
  | 'other-spreadsheet'
  /** One of Amazon's tables that has nothing to do with this app, such as the shopping cart. */
  | 'not-needed'
  /** Waiting for the user to match its columns. */
  | 'unknown-table'
  | 'missing-columns' | 'nothing-inside' | 'same-file' | 'no-lines'

/** Something about a whole file that the user should know. */
export interface Problem {
  file: string
  code: ProblemCode
  /** For "missing-columns": which ones. */
  columns?: string[]
  /** For "same-file": the name of the table that was there already, if this is a single table. */
  same?: string
}

export type SkipReason = 'no-order-number' | 'no-date' | 'no-item' | 'wrong-cells' | 'open-quote'

export interface SkippedLine {
  source: string
  line: number
  reason: SkipReason
}

/** A table the app doesn't know, waiting for the user to say which column is which. */
export interface UnknownTable {
  id: string
  name: string
  columns: string[]
  /** The app's own guess, for the "match your columns" screen to start with. */
  guess: ColumnMatch
}

/** What the user picked on the "match your columns" screen. Values are column names. */
export interface ColumnMatch {
  order?: string
  date?: string
  name?: string
  item?: string
  quantity?: string
  amount?: string
  /** What an amount is for. Many extensions repeat the order's total on every line, so the app has to ask. */
  amountIs?: 'item' | 'line' | 'order'
  /** A price for one item, for lines where the amount is blank. */
  each?: string
  /** What was paid with a gift card, if the amount leaves that out. */
  giftCard?: string
  /** A column, or a code such as USD for the whole file. */
  currency?: string
  shipped?: string
  tracking?: string
  status?: string
}

/** What the user answered about a file. */
export interface FileAnswers {
  dayFirst?: boolean
  year?: number
  currency?: string
  /** Count this Vine report next to another one for the same year. */
  keep?: boolean
  match?: ColumnMatch
}

/** Everything that was read so far. Plain data, so it can be saved if the user wants that. */
export interface Imported {
  sources: Source[]
  orders: OrderLine[]
  vine: VineLine[]
  refunds: RefundLine[]
  chargebacks: Chargeback[]
  /** Orders that Amazon lists as replacements for another order. */
  replacements: { source: string; order: string }[]
  digital: DigitalOrder[]
  unknown: UnknownTable[]
  problems: Problem[]
  skipped: SkippedLine[]
  /** The next free box number. */
  nextBox: number
}

// ---------------------------------------------------------------- 3. Merge

/**
 * What a line is. Top-ups of an Amazon balance count nowhere, so they never get this far. Some files only know what a
 * whole order cost. If it has several items, nobody knows what each one cost, so the "total" is a line of its own.
 */
export type LineKind = 'thing' | 'gift-card' | 'fee' | 'total'

/** One line of an order, after all files were put together. Cancelled things are gone. */
export interface Line {
  item: string
  /** The same, but if only the Vine report has a code for it, it's that one. For telling things apart. */
  code: string
  name: string
  kind: LineKind
  /** How many items this is. 0 for a fee or a total, and for something that was charged but never sent. */
  count: number
  /** What Amazon charged for it. Null if unknown. For a Vine item this is a charge, not part of "what you paid". */
  paid: Cents | null
  currency: string
  vine: { value: Cents | null; currency: string } | null
  /** The packages it came in. The same name means the same package. */
  packages: string[]
  /** True if a package was worked out from a date or an order number, so the count has to say "about". */
  about: boolean
  /** The day it first shipped, for things that came in a package. */
  shipped: Day | null
  waiting: boolean
  /** True if the file doesn't say how many there are, so it counts as one. */
  noQuantity: boolean
  /** Its place in the file, to keep the lines of an order in order. */
  row: number
}

export interface Order {
  id: string
  at: When
  /** The day it was placed, and the hour if the time is known, on the user's own clock. */
  day: Day
  hour: number | null
  /** Bought inside a store. */
  store: boolean
  /** Delivered groceries. */
  grocery: boolean
  /** Sent for free in place of something else. Counts as a package only. */
  replacement: boolean
  lines: Line[]
  /** What the lines cost that don't count, such as cancelled ones. Some refunds belong to them. */
  leftOut: Pick<Line, 'paid' | 'count' | 'currency'>[]
  refunds: RefundLine[]
  /** How many refunds Amazon took back, and whether it charged for a replaced item. */
  chargedBack: number
  chargedForReplacement: boolean
  /** Lines with a quantity of 0 that weren't cancelled. */
  neverSent: number
  identicalLines: boolean
  repeatedTotal: boolean
}

/** What a file knows about time: every day from `from` (or from the very beginning) up to `until`. */
export interface Span {
  from: Day | null
  until: Day
  /** The day of its last order. The user can't end it before that. */
  last: Day | null
}

/** The Vine report that is used for a year. */
export interface YearReport extends Pick<Span, 'until' | 'last'> {
  /** Every value added up with its minus sign, for each currency. */
  totals: Map<string, Cents>
}

export type Question = 'day-first' | 'currency' | 'two-reports' | 'vine-currency' | 'vine-year'

/** All files put together: every order once, for all years. */
export interface Library {
  orders: Order[]
  /** What the regular orders cover. Empty if there are none. */
  regular: Span[]
  reports: Map<number, YearReport>
  /** The last day any refund file knows about, or null without one. */
  refundsUntil: Day | null
  refundsWithoutOrder: string[]
  digital: Map<string, When | null>
  /** By its code, or by its name if it has none. */
  items: Map<string, Item>
  /** What the app has to ask, and about which file. */
  questions: { question: Question; source: string }[]
  skipped: number
}

// ---------------------------------------------------------------- 4. Sort

export const CATEGORIES = [
  'Home & Kitchen', 'Food & Drink', 'Electronics', 'Beauty', 'Health', 'Clothing', 'Toys & Games',
  'Pets', 'Tools', 'Office', 'Books', 'Baby', 'Sports & Outdoors', 'Other',
] as const
export type Category = (typeof CATEGORIES)[number]

/** What the app thinks of an item. The user can change both on the review screen. */
export interface Guess {
  category: Category
  private: boolean
}

export interface Item {
  /** Every name it has in any file, the newest first. */
  names: string[]
  /** The same names without capitals and punctuation, for finding the same thing under another code. */
  plainNames: string[]
  guess: Guess
}

// ---------------------------------------------------------------- 5. Count

export interface Settings {
  year: number
  /** Null for the one most of the year's orders used. */
  currency: string | null
  stores: boolean
  groceries: boolean
  giftCards: boolean
  /** The last day the files cover, if the user changed it. Each year's Vine report has its own. */
  until: { regular?: Day; vine?: Record<number, Day> }
  privateItems: 'hidden' | 'tease' | 'chaos'
  /** What the user changed by hand, by item and by name. Made with fixItem in show.ts. */
  fixes: Record<string, Partial<Guess>>
}

/**
 * A product name that is allowed on a slide. Only the gate in show.ts can make one, so a private name can't
 * get into the finished year by accident.
 */
export type ShownName = string & { readonly shown: unique symbol }

/** A finished year. Null always means "skip this slide", which is not the same as 0. */
export interface Year {
  year: number
  /** What the numbers are about: everything, or only one kind of file. */
  scope: 'both' | 'regular' | 'vine'
  currency: string
  /** The currencies the user can pick from, most used first. */
  currencies: string[]

  items: number
  orders: number
  packages: number
  /** True if some packages were worked out without a tracking number. */
  about: boolean
  /** The days the packages are divided by. */
  days: number
  perDay: number
  /** The first and the last day of the year that each kind of file covers. Null if it covers none. */
  covers: Covered
  /** Which kind of file misses a week or more of what the other one covers. Slides about both say so then. */
  shortFile: 'regular' | 'vine' | 'both' | null

  paidBefore: Cents | null
  refunds: Cents | null
  /** The last day with known refunds, if the refund file misses a week or more of what the orders cover. */
  refundsTo: Day | null
  paid: Cents | null
  /** What was paid in each month, before refunds. Together that's `paidBefore`. Null for a month the files don't cover. */
  paidMonths: (Cents | null)[] | null
  vineItems: number | null
  vineValue: Cents | null
  /** A whole percent. */
  vineShare: number | null
  vineReportTotal: Cents | null
  haul: Cents | null

  /** Packages in each month. Null for a month the files don't cover, unless something was ordered in it. */
  months: (number | null)[]
  busiest: number | null
  quietest: number[] | null

  unhinged: { day: Day; items: number; orders: number; paid: Cents | null; vine: Cents | null } | null
  receipt: Receipt | null
  vineDay: { day: Day; items: number; value: Cents | null } | null

  priciest: { name: ShownName; price: Cents } | null
  cheapest: { name: ShownName; price: Cents } | null
  topVine: { name: ShownName; value: Cents } | null
  reordered: { name: ShownName; orders: number; items: number } | null
  longestTitle: { name: ShownName; characters: number } | null
  longestWait: { name: ShownName; days: number } | null
  /** A few candidates for the craziest thing. The person picks one. */
  crazy: ShownName[]

  /** 0 is Sunday. */
  weekday: { day: number; orders: number } | null
  streak: { days: number; from: Day; to: Day } | null
  gap: { days: number; from: Day; to: Day } | null
  /** Null if no order has a known time. */
  lateNight: number | null

  categories: { category: Category; items: number; paid: Cents; vine: Cents }[]
  topByDollars: Category | null
  topByItems: Category | null
  /** How many private items there were. Only in "tease" mode. In "hidden" mode, the slides can't even know. */
  teased: number | null
  review: Review
}

/** What slides and share cards get. Only the review screen gets the rest, with its order numbers. */
export type Slides = Omit<Year, 'review'>

export type Covered = Record<'regular' | 'vine', { from: Day; to: Day } | null>

export interface Receipt {
  lines: { name: ShownName; count: number; price: Cents | null; currency: string; vine: boolean }[]
  /** Items without a name on the receipt. */
  others: number
  /** What the whole day came to, for each currency. Null if no price is known. */
  totals: { currency: string; paid: Cents | null; vine: Cents | null }[]
}

/** What the review screen says about the chosen year. The last three are about all files. */
export interface Review {
  /** Items marked as private, by the app or by hand. */
  privateItems: number
  digitalOrders: number
  storeOrders: number
  storeItems: number
  /** The money is null if the files don't say what every one of them cost. */
  giftCards: { items: number; money: Cents | null }
  groceryOrders: number
  replacements: number
  freeWaiting: number
  vineCharges: Cents
  unknownAmounts: number
  missingQuantity: number
  zeroQuantity: number
  identicalLines: string[]
  repeatedTotals: string[]
  refundsToCheck: string[]
  lateDecember: boolean
  refundsWithoutOrder: string[]
  skippedLines: number
  questions: Question[]
}
