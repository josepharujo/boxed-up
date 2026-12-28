import readWorkbook, { readSheet, SheetNotFoundError, type Sheet } from 'read-excel-file/universal-single-thread'
import { filled, findHeader, isHeader, names, readTop, type Table } from './tables.ts'
import type { Cell } from './types.ts'

// Reads Excel files.

/** Every sheet of a workbook that holds a table. */
export async function openWorkbook(data: Uint8Array): Promise<{ sheet: string; table: Table }[]> {
  return (await sheetsIn(data)).flatMap(({ sheet, data: rows }) => {
    const { row: headerRow, found } = findHeader(rows)
    if (headerRow < 0) return []
    const header = names(rows[headerRow]!)
    while (header.at(-1) === '') header.pop()
    // With a cell too many, the values are in the wrong columns, and an address could end up as a product name. A Vine
    // report holds nothing like that, so somebody's own notes next to it do no harm.
    const isShifted = (cells: readonly unknown[]) => found?.kind !== 'vine' && cells.slice(header.length).some((c) => (c ?? '') !== '')
    const { above, isTitle } = readTop(rows, headerRow)
    const table: Table = {
      found, header, above,
      each(onRow, onBad) {
        rows.forEach((cells, i) => {
          if (!filled(cells) || isTitle(cells, i)) return
          if (isShifted(cells) && !isHeader(cells)) onBad(i + 1, 'wrong-cells')
          else onRow(cells as Cell[], i + 1)
        })
      },
    }
    return [{ sheet, table }]
  })
}

/** Nobody needs more than this from a workbook that can't be read as a whole. */
const MOST_SHEETS = 10

/** All sheets that can be read. The library gives up on the whole workbook if one of them holds nothing but a chart. */
async function sheetsIn(data: Uint8Array): Promise<Sheet[]> {
  const copy = () => new Uint8Array(data).buffer
  try {
    return await readWorkbook(copy())
  } catch (error) {
    const sheets: Sheet[] = []
    for (let n = 1; n <= MOST_SHEETS; n++) {
      try {
        sheets.push({ sheet: String(n), data: await readSheet(copy(), n) })
      } catch (reason) {
        if (reason instanceof SheetNotFoundError) break
      }
    }
    if (!sheets.length) throw error
    return sheets
  }
}
