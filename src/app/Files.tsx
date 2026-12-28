import { useRef, useState, type ChangeEvent } from 'react'
import type { ColumnMatch, FileAnswers, UnknownTable } from '../data/index.ts'
import { OrdersGuide, VineGuide } from './Guide.tsx'
import { opened, type Added, type Answer } from './own-files.ts'
import { Top } from './Top.tsx'

interface Props {
  answer: Answer
  add: (files: Promise<Added>) => void
  /** What somebody has said about one of the files. */
  tell: (id: string, how: FileAnswers) => void
  onNext: () => void
  onBack: () => void
  onForget: () => void
}

/** How to get the files, and where to put them. */
export function Files({ answer: { own, says, read: { data } }, add, tell, onNext, onBack, onForget }: Props) {
  const picker = useRef<HTMLInputElement>(null)
  const pick = ({ target }: ChangeEvent<HTMLInputElement>) => {
    if (target.files?.length) add(Promise.resolve({ files: [...target.files].map((file) => opened(file)) }))
    // Or the same file couldn't be picked again.
    target.value = ''
  }
  return (
    <main className="page">
      <Top onBack={onBack} />
      <h1>Get your files.</h1>
      <p className="lead">All you need is one file from Amazon.</p>
      <section className="drop">
        <h2>{own ? 'Your files are in.' : 'Already have it?'}</h2>
        <button type="button" className="pill light" onClick={() => picker.current?.click()}>{data.sources.length ? 'Add more files' : 'Choose files'}</button>
        <input ref={picker} type="file" multiple hidden accept=".zip,.csv,.xlsx" onChange={pick} />
        {own && <button type="button" className="pill" onClick={onNext}>Next</button>}
        <p className="says" role="status">{says}</p>
        <p className="hint">Or drop it anywhere on this page. ZIP, XLSX and CSV all work, also from browser extensions.</p>
      </section>
      {data.unknown.map((table) => <Match key={table.id} table={table} tell={tell} />)}
      <OrdersGuide />
      <VineGuide year={new Date().getFullYear()} />
      {data.sources.length > 0 && <button type="button" className="pill danger" onClick={onForget}>Delete my data</button>}
      <p className="promise"><b>Your files are yours.</b> They stay on this device and are never uploaded. This page can't send them anywhere, because it isn't allowed to connect to anything. Addresses, payment methods and gift messages are dropped while a file is read.</p>
    </main>
  )
}

const FIELDS: [keyof ColumnMatch, string, needed?: true][] = [
  ['order', 'Order number', true], ['date', 'Order date', true], ['name', 'Product name', true], ['quantity', 'Quantity'], ['amount', 'Price or total'], ['item', 'Item code (ASIN)'], ['shipped', 'Ship date'], ['tracking', 'Tracking number'], ['status', 'Order status'], ['currency', 'Currency'],
]
const AMOUNTS = { item: 'for one item', line: 'for the whole line', order: 'for the whole order' } as const

/** Asks which column is which in a file from another tool. */
function Match({ table: { id, name, columns, guess }, tell }: { table: UnknownTable; tell: Props['tell'] }) {
  const [match, setMatch] = useState<ColumnMatch>(guess), isComplete = Boolean(match.order && match.date && match.name)
  const set = (field: keyof ColumnMatch, value: string) => setMatch((now) => { const next = { ...now }; if (value) Object.assign(next, { [field]: value }); else delete next[field]; return next })
  // A currency can be a code for the whole file, too.
  const codes = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'JPY']
  return (
    <form className="sheet" onSubmit={(event) => { event.preventDefault(); tell(id, { match: { ...match, ...(match.amount && !match.amountIs && { amountIs: 'line' }) } }) }}>
      <h2>Match your columns</h2>
      <p>{name}</p>
      <div className="fields">
        {FIELDS.map(([field, label, isNeeded]) => (
          <label key={field}>{label}{isNeeded ? '' : ' (if there is one)'}
            <select value={match[field] ?? ''} required={isNeeded} onChange={({ target }) => set(field, target.value)}>
              <option value="">{isNeeded ? 'Choose one' : 'Not in this file'}</option>
              {field === 'currency' && codes.map((code) => <option key={code} value={code}>All in {code}</option>)}
              {columns.filter(Boolean).map((column, i) => <option key={`${column} ${i}`} value={column}>{column}</option>)}
            </select>
          </label>
        ))}
        {match.amount && <label>That price is
          <select value={match.amountIs ?? 'line'} onChange={({ target }) => set('amountIs', target.value)}>{Object.entries(AMOUNTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>}
      </div>
      <button className="pill" disabled={!isComplete}>Use this file</button>
    </form>
  )
}
