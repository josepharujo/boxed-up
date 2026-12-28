export const startsWith = (file: Uint8Array, ...bytes: number[]): boolean => bytes.every((byte, i) => file[i] === byte)

/** How a text is written, if it starts with a mark that says so. UTF-16 uses two bytes for each letter. */
function markOf(file: Uint8Array): 'utf-8' | 'utf-16le' | 'utf-16be' | null {
  if (startsWith(file, 0xff, 0xfe)) return 'utf-16le'
  if (startsWith(file, 0xfe, 0xff)) return 'utf-16be'
  return startsWith(file, 0xef, 0xbb, 0xbf) ? 'utf-8' : null
}
export const isUtf16 = (file: Uint8Array): boolean => markOf(file)?.startsWith('utf-16') ?? false

/** Turns a file's bytes into text. Amazon writes UTF-8, but a file that was opened and saved again may not be. */
export function decode(bytes: Uint8Array): string {
  // Amazon's newer files have such a mark. With it, a damaged byte costs one letter, and not every accent in the file.
  const mark = markOf(bytes)
  if (mark) return new TextDecoder(mark).decode(bytes)
  try {
    // "stream" lets the text stop in the middle of a letter, because sometimes only the first lines are read.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true })
  } catch {
    const western = new TextDecoder('windows-1252').decode(bytes)
    return /amazon\.co\.jp|\bJPY\b/.test(western) ? new TextDecoder('shift_jis').decode(bytes) : western
  }
}

/**
 * Where the line ends that starts at `from`, or -1 if its end hasn't been read yet. This looks at the bytes, so nothing
 * behind the line has to be turned into text.
 */
export function lineEnd(bytes: Uint8Array, from: number): number {
  const isWide = isUtf16(bytes)
  const isSign = (i: number, sign: string) => bytes[i] === sign.charCodeAt(0) && (!isWide || bytes[i ^ 1] === 0)
  let quoted = false
  for (let i = from; i < bytes.length; i++) {
    if (isSign(i, '"')) quoted = !quoted
    else if (!quoted && (isSign(i, '\n') || isSign(i, '\r'))) return i
  }
  return -1
}

const SIGNS = new Map(Object.entries({
  amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  trade: '™', reg: '®', copy: '©', deg: '°', times: '×', frac12: '½', frac14: '¼',
  shy: '', zwnj: '', zwj: '', lrm: '', rlm: '',
}))
/** Some names in Amazon's file hold codes from a web page, such as "&amp;" for "&". */
const withoutCodes = (text: string) =>
  text.replace(/&(?:([a-z]{2,6}\d{0,2})|#(\d{1,6})|#x([\da-f]{1,5}));/gi, (code: string, name?: string, number?: string, hex?: string) =>
    (name ? SIGNS.get(name.toLowerCase()) ?? code : String.fromCodePoint(number ? Number(number) : parseInt(hex!, 16))))

const ALPHABETS = ['windows-1252', 'macintosh'].map((alphabet) => {
  const signs = new TextDecoder(alphabet).decode(Uint8Array.from({ length: 256 }, (_, byte) => byte))
  return new Map([...signs].map((sign, byte) => [sign, byte]))
})
/**
 * Excel can open a file in the wrong alphabet, and "Men’s" turns into "Menâ€™s." Going back the same way repairs it: the
 * signs become the bytes they were made from, and those are UTF-8.
 */
const repaired = (text: string): string => text.replace(/[ÂÃâð¬√‚][^\0-\x7f]+/g, (damaged) => {
  for (const byteOf of ALPHABETS) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from([...damaged], (sign) => byteOf.get(sign) ?? 0xff))
    } catch { /* It was the other alphabet, or nothing is damaged. */ }
  }
  return damaged
})

/** Characters without a shape of their own, such as those that turn the direction of the text around. */
const INVISIBLE = /\p{Cf}|\ufffc/gu
const SPACES = /[\s\u0000-\u001f\u007f-\u009f]+/g

/** A product name without damaged signs, web page codes, invisible characters and double spaces. */
export function cleanName(text: string): string {
  return withoutCodes(withoutCodes(repaired(text))).normalize('NFC').replace(INVISIBLE, '').replace(SPACES, ' ').trim()
}

/** A short code for some contents. The same contents always give the same code. */
export function fingerprint(data: Uint8Array | string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < data.length; i++) {
    const c = typeof data === 'string' ? data.charCodeAt(i) : data[i]!
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return `${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}${data.length.toString(16)}`
}

/** A column name without capitals, spaces and punctuation, so "Order ID" and "OrderId" are the same. */
export const plain = (name: unknown): string =>
  String(name ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
