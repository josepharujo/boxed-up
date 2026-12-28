import { Inflate } from 'fflate'
import { sum } from './lists.ts'
import type { Bytes, Moment } from './types.ts'

/** One file inside a ZIP. Nothing of it has been opened yet. */
export interface ZipEntry {
  name: string
  /** When it was made, if the ZIP says so. */
  made: Moment | null
  /** Its size once it's unpacked. */
  size: number
  packed: number
  /** 0 is stored as it is, 8 is deflate. Nothing else is used in practice. */
  method: number
  /** For noticing damage. 0 if the ZIP doesn't say. */
  checksum: number
  locked: boolean
  at: number
}

const u16 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8)
const u32 = (b: Uint8Array, i: number) => (u16(b, i) | (u16(b, i + 2) << 16)) >>> 0
const u64 = (b: Uint8Array, i: number) => u32(b, i) + u32(b, i + 4) * 2 ** 32

/**
 * The list of files in a ZIP, or null if it isn't one or the list is damaged. Only this list, at the end, is read. So
 * photos and invoices are never opened, and a big file doesn't have to fit in a phone's memory.
 */
export async function listZip(file: Bytes): Promise<ZipEntry[] | null> {
  const place = await findList(file)
  if (!place) return null
  const list = await file.read(place.at, place.at + place.size)
  const entries: ZipEntry[] = []
  let i = 0
  while (i + 46 <= list.length && entries.length < place.count && u32(list, i) === 0x02014b50) {
    const nameLength = u16(list, i + 28)
    const extraLength = u16(list, i + 30)
    const extras = i + 46 + nameLength
    const entry: ZipEntry = {
      name: nameFrom(list.subarray(i + 46, extras)),
      made: madeAt(u16(list, i + 14), u16(list, i + 12)),
      size: u32(list, i + 24),
      packed: u32(list, i + 20),
      method: u16(list, i + 10),
      checksum: u32(list, i + 16),
      locked: (u16(list, i + 8) & 1) !== 0,
      at: u32(list, i + 42),
    }
    readExtras(list.subarray(extras, extras + extraLength), entry)
    entries.push(entry)
    i = extras + extraLength + u16(list, i + 32) // the last part is a remark
  }
  return entries.length === place.count ? entries : null
}

/** Where the list of files is, how long it is, and how many files it names. */
async function findList(file: Bytes): Promise<{ at: number; size: number; count: number } | null> {
  // That is written in the last 22 bytes, unless somebody added a remark behind them.
  let tail = new Uint8Array()
  let end = -1
  for (const length of [42, 65_577]) {
    if (end >= 0) break
    tail = await file.read(Math.max(0, file.size - length), file.size)
    end = tail.length - 22
    while (end >= 0 && u32(tail, end) !== 0x06054b50) end--
  }
  if (end < 0) return null
  const place = { count: u16(tail, end + 10), size: u32(tail, end + 12), at: u32(tail, end + 16) }
  if (place.count !== 0xffff && place.size !== 0xffffffff && place.at !== 0xffffffff) return place

  // A very big ZIP has a second, longer version of it, and a pointer to that.
  const pointer = end - 20
  if (pointer < 0 || u32(tail, pointer) !== 0x07064b50) return null
  const from = u64(tail, pointer + 8)
  const big = await file.read(from, from + 56)
  if (big.length < 56 || u32(big, 0) !== 0x06064b50) return null
  return { count: u64(big, 32), size: u64(big, 40), at: u64(big, 48) }
}

/** Amazon stores the date in UTC. The year 1980 is what a ZIP says when it doesn't know. */
function madeAt(date: number, time: number): Moment | null {
  const year = 1980 + (date >> 9)
  if (year === 1980) return null
  return Date.UTC(year, ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2)
}

/** Some ZIPs know more about a file than the list has room for. */
function readExtras(extras: Uint8Array, entry: ZipEntry): void {
  let next = 0
  for (let i = 0; i + 4 <= extras.length; i = next) {
    const kind = u16(extras, i)
    next = i + 4 + u16(extras, i + 2)
    if (next > extras.length) return
    if (kind === 0x5455 && next - i >= 9 && extras[i + 4]! & 1) entry.made = u32(extras, i + 5) * 1000 // an exact time, always UTC
    if (kind !== 1) continue
    let at = i + 4
    for (const key of ['size', 'packed', 'at'] as const) {
      if (entry[key] !== 0xffffffff || at + 8 > next) continue
      entry[key] = u64(extras, at)
      at += 8
    }
  }
}

function nameFrom(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Hands out a file's contents bit by bit, so the app can stop after the column names. */
export interface StepReader {
  /** Reads until `enough` says so, or to the end. Returns everything read so far. */
  read(enough?: (soFar: Uint8Array) => boolean): Promise<Uint8Array>
}

// Small steps while looking for the column names, so hardly anything after them is ever touched.
const SMALL = 64
const LARGE = 4_194_304
/** 64 KB can unpack to 64 MB. A ZIP that lies about its sizes has to be noticed before it fills the memory. */
const BITE = 65_536

/** Reads a file that isn't packed. */
export function openFile(file: Bytes): StepReader {
  return inSteps(file, async () => ({ from: 0, to: file.size, unpack: (chunk) => chunk }))
}

/** Unpacks one file of a ZIP. Throws if it's damaged. */
export function openEntry(file: Bytes, entry: ZipEntry): StepReader {
  return inSteps(file, async () => {
    const head = await file.read(entry.at, entry.at + 30)
    if (head.length < 30 || u32(head, 0) !== 0x04034b50 || ![0, 8].includes(entry.method)) throw new Error('damaged')
    const from = entry.at + 30 + u16(head, 26) + u16(head, 28)
    return { from, to: from + entry.packed, unpack: entry.method === 8 ? inflater(entry.size) : (chunk) => chunk }
  }, entry)
}

function inflater(size: number): Steps['unpack'] {
  let fresh: Uint8Array[] = []
  let left = size
  const inflate = new Inflate((chunk) => {
    fresh.push(chunk)
    left -= chunk.length
    if (left < 0) throw new Error('damaged')
  })
  return (chunk, isLast) => {
    fresh = []
    for (let i = 0; i < chunk.length; i += BITE) inflate.push(chunk.subarray(i, i + BITE), isLast && i + BITE >= chunk.length)
    return join(fresh)
  }
}

interface Steps {
  from: number
  to: number
  unpack(chunk: Uint8Array, isLast: boolean): Uint8Array
}

/** `whole` is what has to come out in the end, if that is known. */
function inSteps(file: Bytes, start: () => Promise<Steps>, whole?: Pick<ZipEntry, 'size' | 'checksum'>): StepReader {
  let steps: Steps | undefined
  let next = 0
  let soFar: Uint8Array = new Uint8Array()
  return {
    async read(enough) {
      if (!steps) {
        steps = await start()
        next = steps.from
      }
      const { to, unpack } = steps
      const parts = [soFar]
      let length = soFar.length
      while (next < to) {
        if (enough) {
          soFar = join(parts.splice(0))
          parts.push(soFar)
          if (length && enough(soFar)) break
        }
        const chunk = await file.read(next, Math.min(next + (enough ? SMALL : LARGE), to))
        if (!chunk.length) throw new Error('damaged')
        next += chunk.length
        const part = unpack(chunk, next >= to)
        length += part.length
        parts.push(part)
      }
      soFar = join(parts)
      if (next >= to && whole && !isIntact(soFar, whole)) throw new Error('damaged')
      return soFar
    },
  }
}

function isIntact(data: Uint8Array, { size, checksum }: Pick<ZipEntry, 'size' | 'checksum'>): boolean {
  return data.length === size && (checksum === 0 || checksumOf(data) === checksum)
}

// CRC-32, the checksum that every ZIP stores for each of its files.
const REMAINDERS = Uint32Array.from({ length: 256 }, (_, byte) => {
  let rest = byte
  for (let bit = 0; bit < 8; bit++) rest = rest & 1 ? 0xedb88320 ^ (rest >>> 1) : rest >>> 1
  return rest
})
function checksumOf(data: Uint8Array): number {
  let crc = -1
  for (const byte of data) crc = REMAINDERS[(crc ^ byte) & 255]! ^ (crc >>> 8)
  return ~crc >>> 0
}

function join(parts: readonly Uint8Array[]): Uint8Array {
  const [only = new Uint8Array(), ...others] = parts.filter((part) => part.length)
  if (!others.length) return only
  const whole = new Uint8Array(sum(parts, (part) => part.length))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

/** Bytes that are already in memory. */
export const inMemory = (data: Uint8Array): Bytes => ({
  size: data.length,
  read: async (from, to) => new Uint8Array(data.subarray(Math.max(0, from), Math.max(0, to))),
})
