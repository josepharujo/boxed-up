import { latest, type Clock } from './dates.ts'
import { alone, bestFirst, lastKnownDay } from './files.ts'
import { groupBy, mostCommon, sumKnown } from './lists.ts'
import type { Cents, Day, FileAnswers, Imported, Library, OrderLine, Question, Source, VineLine, VineReport, YearReport } from './types.ts'

// Puts the Vine reports together. See "Vine" in docs/how-the-numbers-work.md.

/** One Vine item. Cancelled ones are kept until they are matched, because the regular orders may not know about it. */
export interface VineItem {
  line: VineLine
  cancelled: boolean
  value: Cents | null
  currency: string
}

interface Report {
  source: Source
  about: VineReport
  lines: VineLine[]
  answer: FileAnswers
  year: number
}

/** A line of a report, with what only the report knows. */
interface Listed {
  year: number
  currency: string
  line: VineLine
}

interface Reports extends Pick<Library, 'reports' | 'questions'> {
  /** The Vine items of each order. */
  vine: Map<string, VineItem[]>
}

export function readReports(data: Imported, clock: Clock, answers: Record<string, FileAnswers>, regular: Map<string, OrderLine[]>): Reports {
  const questions: Library['questions'] = []
  const ask = (question: Question, { source }: Report) => questions.push({ question, source: source.id })
  const linesOf = groupBy(data.vine, (line) => line.source)
  const all = data.sources.flatMap((source): Report[] => {
    const { id, vine: about } = source
    const answer = answers[id] ?? {}
    return about ? [{ source, about, lines: linesOf.get(id) ?? [], answer, year: answer.year ?? about.year }] : []
  })

  const reports = new Map<number, YearReport>()
  const listed: Listed[] = []
  for (const report of onePerYear(all, ask)) {
    const { source, about, lines, answer, year } = report
    if (!about.yearKnown && answer.year === undefined) ask('vine-year', report)
    const known = answer.currency ?? about.currency ?? currencyOf(lines, regular)
    if (!known && lines.length) ask('vine-currency', report)
    const currency = known ?? 'USD'

    const other = reports.get(year) // the user can say that two reports for one year both count
    const totals = new Map(other?.totals)
    // If not a single value can be read, there is no total. A report without any lines is a year without Vine.
    const total = sumKnown(lines.map((line) => line.value))
    if (total !== null) totals.set(currency, (totals.get(currency) ?? 0) + total)
    const last = latest([source.last === null ? null : clock.day(source.last), other?.last ?? null]) as Day | null
    reports.set(year, { until: latest([lastKnownDay(source, clock), other?.until ?? null]) as Day, last, totals })
    listed.push(...lines.map((line) => ({ year, currency, line })))
  }

  const vine = new Map<string, VineItem[]>()
  for (const [order, list] of groupBy(listed, (l) => l.line.order)) vine.set(order, [...groupBy(list, (l) => l.line.item).values()].flatMap(itemsOf))
  return { reports, vine, questions }
}

/** The report that counts for each year. An older version of the same report has at least one order in common with it. */
function onePerYear(all: Report[], ask: (question: Question, report: Report) => void): Report[] {
  const used: Report[] = []
  for (const report of all.sort((a, b) => b.year - a.year || bestFirst(alone(a.source), alone(b.source)))) {
    const rivals = used.filter((u) => u.year === report.year)
    const known = new Set(rivals.flatMap((r) => r.lines.map((line) => line.order)))
    const isOlderVersion = rivals.length > 0 && (!report.lines.length || !known.size || report.lines.some((line) => known.has(line.order)))
    if (isOlderVersion) continue
    if (!rivals.length || report.answer.keep) used.push(report)
    else if (report.answer.keep === undefined) ask('two-reports', report)
  }
  return used
}

/** The items of one kind in one order. If two years' reports list it, it counts once, with the later report's value. */
function itemsOf(list: Listed[]): VineItem[] {
  const [ordered, cancellations] = [false, true].map((c) => list.filter((l) => l.line.cancellation === c)) as [Listed[], Listed[]]
  const items = ordered
    .sort((a, b) => b.year - a.year)
    .slice(0, mostInOneFile(ordered))
    .map(({ line, currency }): VineItem => ({ line, cancelled: false, value: line.value, currency }))
  for (const { line, currency } of cancellations.slice(0, mostInOneFile(cancellations))) {
    const left = items.filter((item) => !item.cancelled)
    const cancelled = left.find((item) => Math.abs(item.value ?? 0) === Math.abs(line.value ?? 0)) ?? left[0]
    if (cancelled) cancelled.cancelled = true
    else items.push({ line, cancelled: true, value: null, currency }) // the order itself is in an earlier report
  }
  return items
}

const mostInOneFile = (list: Listed[]): number => Math.max(0, ...[...groupBy(list, (l) => l.line.source).values()].map((l) => l.length))

/** The currency that most of a report's orders have in the regular orders. */
function currencyOf(lines: VineLine[], regular: Map<string, OrderLine[]>): string | null {
  return mostCommon(lines.flatMap((line) => regular.get(line.order)?.[0]?.currency ?? []))
}
