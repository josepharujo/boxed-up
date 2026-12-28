import { APP_NAME, MAKER } from '../config.ts'
import { INK } from '../show/scene/paper.ts'
import type { Colors } from '../show/scene/stage.ts'
import { personalityOf, topCategory, type Choices, type ShowData } from '../show/words/index.ts'
import { count, monthName, plural, wholeMoney } from '../show/words/say.ts'

// The picture somebody can share. It holds only what they picked, and never a product name that they didn't add themselves.

export interface CardFact {
  id: string
  label: string
  text: string
  /** Gone if dollar amounts are hidden. */
  isMoney?: boolean
  /** A product name. It's only on the card if somebody adds it. */
  isName?: boolean
}
export const SIZES = { tall: [1080, 1920], square: [1080, 1080] } as const
export type Format = keyof typeof SIZES

/** Everything that could be on a card. Private things never get this far, because the year doesn't know their names. */
export function cardFacts(year: ShowData, { crazy }: Choices): CardFact[] {
  const { packages, perDay, about, items, busiest, months, paid, refunds, vineItems, vineValue, haul, currency, weekday, streak, priciest, reordered, longestTitle } = year
  const top = topCategory(year, 'items'), who = personalityOf(year), craziest = year.crazy?.find((name) => name === crazy), roughly = about ? 'About ' : ''
  return [
    ...(who ? [{ id: 'who', label: 'Shopper personality', text: who.name }] : []),
    ...(packages ? [{ id: 'packages', label: 'Packages', text: `${roughly}${count(packages)}` }, { id: 'per-day', label: 'Packages a day', text: `${roughly}${count(Math.round(perDay * 100) / 100)}` }] : []),
    ...(items ? [{ id: 'items', label: 'Items', text: count(items) }] : []),
    ...(top && top.category !== 'Other' ? [{ id: 'category', label: 'Top category', text: top.category }] : []),
    ...(busiest && months ? [{ id: 'month', label: 'Busiest month', text: monthName(busiest) }] : []),
    ...(weekday ? [{ id: 'weekday', label: 'Favorite day to order', text: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday.day]! }] : []),
    ...(streak ? [{ id: 'streak', label: 'Longest streak', text: `${count(streak.days)} days in a row` }] : []),
    ...(vineItems ? [{ id: 'vine', label: 'Things from Vine', text: count(vineItems) }] : []),
    ...(paid !== null && paid >= 0 ? [{ id: 'paid', label: refunds === null ? 'I paid, before refunds' : 'I paid', text: wholeMoney(paid, currency), isMoney: true }] : []),
    ...(vineValue ? [{ id: 'vine-value', label: 'Vine value', text: wholeMoney(vineValue, currency), isMoney: true }] : []),
    ...(haul && vineValue ? [{ id: 'haul', label: 'Total haul', text: wholeMoney(haul, currency), isMoney: true }] : []),
    ...(craziest ? [{ id: 'crazy', label: 'Craziest thing I ordered', text: craziest, isName: true }] : []),
    ...(priciest ? [{ id: 'priciest', label: 'Priciest thing', text: priciest.name, isName: true }] : []),
    ...(reordered ? [{ id: 'reordered', label: `Ordered ${plural(reordered.orders, 'time')}`, text: reordered.name, isName: true }] : []),
    ...(longestTitle ? [{ id: 'title', label: 'Longest product name', text: longestTitle.name, isName: true }] : []),
  ]
}
/** What's on a new card. Money and names have to be added by hand. */
export const USUAL = ['who', 'packages', 'per-day', 'category', 'month']
/** What ends up on the card. */
export const onCard = (facts: CardFact[], picked: string[], isMoneyShown: boolean): CardFact[] => facts.filter(({ id, isMoney }) => picked.includes(id) && (isMoneyShown || !isMoney))

export function drawCard(canvas: HTMLCanvasElement, { year, facts, format, colors, art }: { year: number; facts: CardFact[]; format: Format; colors: Colors; art: HTMLCanvasElement | null }): void {
  const [width, height] = SIZES[format], pen = canvas.getContext('2d')!, isTall = format === 'tall', side = 76
  Object.assign(canvas, { width, height })
  pen.fillStyle = colors.ground
  pen.fillRect(0, 0, width, height)
  const top = isTall ? 150 : 64, big = isTall ? 196 : 138
  // Many facts stand in pairs, or the letters would be too small. If there are very many, there's no room for the box.
  const isPaired = facts.length > (isTall ? 5 : 6)
  // A product name needs a whole line, and so does whatever has nobody to stand next to.
  const lines: CardFact[][] = []
  for (const fact of facts) {
    const before = lines.at(-1)
    if (isPaired && before?.length === 1 && !before[0]!.isName && !fact.isName) before.push(fact)
    else lines.push([fact])
  }
  if (isTall ? lines.length > 6 : isPaired) art = null
  if (art) isTall ? pen.drawImage(art, 0, top + big + 90, width, 640) : pen.drawImage(art, width - 520, 210, 520, 640)
  const write = (text: string, x: number, y: number, font: string, spacing = '0px') => { pen.font = `${font} "DM Sans", sans-serif`; if ('letterSpacing' in pen) pen.letterSpacing = spacing; pen.fillText(text, x, y) }
  pen.fillStyle = INK
  pen.textBaseline = 'alphabetic'
  write(`My ${year}`, side - 6, top + big * 0.78, `900 ${big}px`, `${-big * 0.04}px`)
  // The hand-drawn line under the year.
  const start = side - 6 + pen.measureText('My ').width, long = pen.measureText(String(year)).width, line = top + big * 0.92
  pen.fillStyle = '#ff5a1f'
  pen.beginPath()
  pen.moveTo(start, line + 9)
  pen.bezierCurveTo(start + long * 0.35, line - 8, start + long * 0.75, line - 8, start + long, line - 3)
  pen.bezierCurveTo(start + long * 1.02, line + 5, start + long, line + 8, start + long * 0.9, line + 8)
  pen.bezierCurveTo(start + long * 0.6, line + 8, start + long * 0.3, line + 12, start + 6, line + 22)
  pen.closePath()
  pen.fill()
  pen.fillStyle = INK
  write('in cardboard boxes.', side, top + big + (isTall ? 74 : 52), `700 ${isTall ? 58 : 42}px`, '-1px')

  const first = isTall ? (art ? top + big + 745 : top + big + 150) : 290, last = height - (isTall ? 290 : 206), room = isTall || !art ? width - side * 2 : 520, gap = isTall ? 16 : 12
  const high = Math.min(isTall ? 132 : 124, (last - first - gap * (lines.length - 1)) / Math.max(1, lines.length)), all = room
  lines.forEach((line, row) => line.forEach(({ label, text }, i) => {
    const room = (all - gap * (line.length - 1)) / line.length, side = 76 + i * (room + gap), y = first + row * (high + gap), size = high * 0.42
    pen.save()
    pen.translate(side + room / 2, y + high / 2)
    pen.rotate((((row + i) % 2 ? 0.5 : -0.5) * Math.PI) / 180)
    pen.fillStyle = '#fffefa'
    pen.shadowColor = 'rgba(60,40,0,.2)'
    pen.shadowBlur = 14
    pen.shadowOffsetY = 6
    pen.beginPath()
    if (pen.roundRect) pen.roundRect(-room / 2, -high / 2, room, high, 14)
    else pen.rect(-room / 2, -high / 2, room, high)
    pen.fill()
    pen.shadowColor = 'transparent'
    pen.fillStyle = INK
    write(label, -room / 2 + 28, -high * 0.14, `600 ${high * 0.23}px`)
    pen.font = `800 ${size}px "DM Sans", sans-serif`
    write(fitted(pen, text, room - 56), -room / 2 + 28, high * 0.32, `800 ${size}px`, `${-size * 0.025}px`)
    pen.restore()
  }))
  credit(pen, write, side, height - (isTall ? 262 : 184), width - side * 2, isTall ? 150 : 120)
  write(`${APP_NAME}. Not affiliated with Amazon.`, side, height - (isTall ? 52 : 26), `600 ${isTall ? 28 : 22}px`)
}

/** Says where to get one. A small camera and the word make clear which app the name belongs to. */
function credit(pen: CanvasRenderingContext2D, write: (text: string, x: number, y: number, font: string, spacing?: string) => void, x: number, y: number, wide: number, high: number): void {
  const box = (x: number, y: number, wide: number, high: number, round: number) => { pen.beginPath(); if (pen.roundRect) pen.roundRect(x, y, wide, high, round); else pen.rect(x, y, wide, high) }
  const size = high * 0.52, left = x + high * 0.3, top = y + (high - size) / 2, text = left + size + high * 0.24
  pen.fillStyle = INK
  box(x, y, wide, high, high * 0.24)
  pen.fill()
  Object.assign(pen, { strokeStyle: '#fff', fillStyle: '#fff', lineWidth: size * 0.1 })
  box(left, top, size, size, size * 0.28)
  pen.stroke()
  pen.beginPath()
  pen.arc(left + size / 2, top + size / 2, size * 0.23, 0, Math.PI * 2)
  pen.stroke()
  pen.beginPath()
  pen.arc(left + size * 0.76, top + size * 0.24, size * 0.065, 0, Math.PI * 2)
  pen.fill()
  write('Make your own! Follow on Instagram:', text, y + high * 0.37, `600 ${high * 0.225}px`)
  write(MAKER.instagram.handle, text, y + high * 0.78, `900 ${high * 0.4}px`, `${-high * 0.01}px`)
  pen.fillStyle = INK
}

/** Cuts a text that's too long for its line. */
function fitted(pen: CanvasRenderingContext2D, text: string, room: number): string {
  const all = [...text]
  if (pen.measureText(text).width <= room) return text
  while (all.length > 1 && pen.measureText(`${all.join('')}…`).width > room) all.pop()
  return `${all.join('').trimEnd()}…`
}
