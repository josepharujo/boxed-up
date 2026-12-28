import { everyDay } from './dates.ts'
import type { Covered, Day, Library, Settings, Span } from './types.ts'

// Which days of a year do the files know about? See "What your files cover" in docs/how-the-numbers-work.md.

export interface Coverage {
  regular(day: Day): boolean
  /** Only that year's own Vine report counts here. */
  vine(day: Day): boolean
  covers: Covered
}

export function coverage(library: Library, { year, until }: Pick<Settings, 'year' | 'until'>): Coverage {
  const days = everyDay(year)
  const spans = regularSpans(library.regular, until.regular)
  const report = library.reports.get(year)
  const vineUntil = report ? notBefore(report.last, until.vine?.[year] ?? report.until) : null

  const regular = (day: Day) => spans.some((s) => (s.from === null || s.from <= day) && day <= s.until)
  const vine = (day: Day) => vineUntil !== null && days[0]! <= day && day <= days.at(-1)! && day <= vineUntil
  const stretch = (covered: Day[]) => (covered.length ? { from: covered[0]!, to: covered.at(-1)! } : null)
  return { regular, vine, covers: { regular: stretch(days.filter(regular)), vine: stretch(days.filter(vine)) } }
}

/** The days each file with regular orders covers. If the user picked another last day, no file goes further. */
function regularSpans(spans: Span[], picked: Day | undefined): Span[] {
  if (!picked) return spans
  const until = spans.reduce((day, s) => notBefore(s.last, day), picked)
  const furthest = spans.map((s) => s.until).sort().at(-1)
  return spans.map((s) => ({ ...s, until: s.until === furthest || s.until > until ? until : s.until }))
}

/** Nobody can say that a file ends before its own last order. */
const notBefore = (last: Day | null, day: Day): Day => (last !== null && last > day ? last : day)
