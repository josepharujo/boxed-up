import { makeClock, type Clock } from './dates.ts'
import { isEmailed } from './names.ts'
import type { Day, Line, OrderLine, When } from './types.ts'

const FIVE_MINUTES = 300_000
/** The Vine report names the day something shipped in Los Angeles, wherever the user is. */
const vineClock = makeClock('America/Los_Angeles')

/** A finished line, and what the files say about how it was sent. */
export interface Part {
  line: Line
  /** The line it was made from, or null if only the Vine report has it. */
  raw: OrderLine | null
  shippedAt: When[]
  boxes: number[]
}

/** Works out the packages of one order: by tracking number, then by the day something shipped, then by the order number. */
export function countPackages(id: string, parts: Part[], clock: Clock): void {
  const boxed = parts.filter(cameInAPackage)
  // Days can only be compared on one clock. If some of them come from the Vine report, that has to be Vine's.
  const fromVine = boxed.some((p) => p.shippedAt.some((at) => typeof at === 'string'))
  const daysOf = ({ shippedAt }: Part, { day } = fromVine ? vineClock : clock) => [...new Set(shippedAt.map(day))].sort()
  // Something without a tracking number was most likely in the box that left on the same day.
  const boxOn = new Map<Day, string>()
  for (const part of boxed) for (const box of part.boxes) for (const day of daysOf(part)) boxOn.set(day, `box ${box}`)
  for (const part of boxed) {
    const { line, boxes } = part
    line.shipped = daysOf(part, clock)[0] ?? null
    if (boxes.length) line.packages = boxes.map((n) => `box ${n}`)
    else {
      const days = daysOf(part)
      line.packages = days.map((day) => boxOn.get(day) ?? `${id} ${day}`)
      line.about = days.some((day) => !boxOn.has(day))
    }
  }

  // If nothing at all is known about how it was sent, the whole order is one package.
  if (boxed.some(({ line, shippedAt }) => line.packages.length || shippedAt.length)) return
  for (const { line } of boxed) if (!line.waiting) Object.assign(line, { packages: [id], about: true })
}

/** False for what was sent by email and for what isn't a thing at all, such as a fee. */
function cameInAPackage({ line, raw, boxes, shippedAt }: Part): boolean {
  if (line.count === 0) return false
  if (boxes.length || !raw) return true
  if (isEmailed(line.kind, line.name, raw.department)) return false
  const placed = raw.at
  return !shippedAt.some((s) => typeof s === 'number' && typeof placed === 'number' && Math.abs(s - placed) <= FIVE_MINUTES)
}
