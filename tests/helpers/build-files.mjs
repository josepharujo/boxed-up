// Builds real ZIP and Excel files in memory from the plain-text samples, so no packed
// file ever has to be stored in the project.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { strToU8, zipSync } from 'fflate'

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const column = (i) => (i >= 26 ? column(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
const daySerial = (d) => Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(1899, 11, 30)) / 86400000)

/**
 * An .xlsx file. `sheets` is { 'Sheet name': rows }. Numbers become number cells, Dates
 * become date cells, empty values are left out, and everything else is text. A sheet that is null
 * holds nothing but a chart. `created` is the moment the file was made, which Amazon stores inside it.
 */
export function buildXlsx(sheets, { created } = {}) {
  const names = Object.keys(sheets), kind = (n) => (sheets[n] ? 'worksheet' : 'chartsheet')
  const cell = (v, r, c) => {
    const at = `r="${column(c)}${r + 1}"`
    if (v === null || v === undefined || v === '') return ''
    if (v instanceof Date) return `<c ${at} s="1"><v>${daySerial(v)}</v></c>`
    if (typeof v === 'number') return `<c ${at}><v>${v}</v></c>`
    return `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`
  }
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((n, i) => `<Override PartName="/xl/${kind(n)}s/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${kind(n)}+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((n, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/${kind(n)}" Target="${kind(n)}s/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${head}<styleSheet xmlns="${main}"><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  }
  if (created) files['docProps/core.xml'] = `${head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created></cp:coreProperties>`
  names.forEach((n, i) => {
    if (!sheets[n]) return void (files[`xl/chartsheets/sheet${i + 1}.xml`] = `${head}<chartsheet xmlns="${main}"/>`)
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${head}<worksheet xmlns="${main}"><sheetData>${sheets[n].map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join('')}</row>`).join('')}</sheetData></worksheet>`
  })
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))
}

/** Turns the rows of the invented Vine CSV into the cell types a spreadsheet would hold. */
export function vineCells(rows, { dates = 'text' } = {}) {
  const start = rows.findIndex((r) => r.includes('Order Number'))
  return rows.map((row, i) =>
    row.map((v, c) => {
      if (i <= start || !row[0]?.match(/^\d{3}-/)) return v
      const day = String(v).match(/^(\d\d)\/(\d\d)\/(\d{4})$/)
      if (day && dates === 'cells') return new Date(Date.UTC(+day[3], day[1] - 1, +day[2]))
      return c === row.length - 1 && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v
    }),
  )
}

/** Every file in a folder, as { 'path/inside': bytes }. */
export function readFolder(dir, prefix = '') {
  const out = {}
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) Object.assign(out, readFolder(p, `${prefix}${name}/`))
    else out[prefix + name] = new Uint8Array(readFileSync(p))
  }
  return out
}

/** A .zip file made from { 'path/inside': bytes or text }. */
export const buildZip = (files) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])))
