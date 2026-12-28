import { useMemo, useState } from 'react'
import { CATEGORIES, fixItem, openGate, remove, type Category, type FileAnswers, type Library, type Settings, type Source, type Year } from '../data/index.ts'
import { count, plural, shortDay, wholeMoney } from '../show/words/say.ts'
import { whatToShow, type Answer, type Own, type Read } from './own-files.ts'
import { Top } from './Top.tsx'

interface Props {
  own: Own
  year: Year
  settings: Settings
  read: Read
  change: (more: Partial<Settings>) => void
  /** Changes what was read, one step after another. */
  replace: (how: (now: Answer) => Answer) => void
  tell: (id: string, how: FileAnswers) => void
  isKept: boolean
  keep: (isKept: boolean) => void
  note: string
  last: string
  onPlay: () => void
  onFiles: () => void
  onForget: () => void
  onBack: () => void
}

const KINDS: Record<Source['kind'], string> = { orders: 'Regular orders', vine: 'Vine report', refunds: 'Refunds', returns: 'Returns', replacements: 'Replacements', digital: 'Digital orders (left out)' }
const CODES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'JPY']

/** What was found, and everything that can be changed about it. The numbers follow right away. */
export function Review(props: Props) {
  const { own, year, settings, read, change, replace, tell, isKept, keep, note, last, onPlay, onFiles, onForget, onBack } = props, { library } = own, { review, currency } = year
  const matched = useMemo(() => { const regular = new Set(read.data.orders.map((line) => line.order)); return new Set(read.data.vine.filter((line) => regular.has(line.order)).map((line) => line.order)).size }, [read])
  const takeOut = (id: string) => replace((now) => {
    // A mark is noted under every name an item has right now. Without the file, one of them could be gone.
    change({ fixes: Object.keys(settings.fixes).filter((key) => library.items.has(key)).reduce((all, key) => fixItem(library, all, key, settings.fixes[key]!), settings.fixes) })
    const data = { ...now.read.data }
    remove(data, id)
    // Whoever adds it again can answer again, too.
    const { [id]: _, ...answers } = now.read.answers
    return { ...now, own: whatToShow(data, answers), read: { ...now.read, data, answers }, says: '' }
  })
  const until = year.covers.regular?.to ?? year.covers.vine?.to, setUntil = (day: string) => { if (day) change({ until: { regular: day, vine: { ...settings.until.vine, [year.year]: day } } }) }
  // The day your orders end is one day for all years, so it's only asked for in the last one.
  const isLastYear = own.years.every((one) => one <= year.year)
  const facts = [plural(year.orders, 'order'), plural(year.items, 'item'), `${year.about ? 'about ' : ''}${plural(year.packages, 'package')}`]
  const amounts = [
    year.paid !== null && `${wholeMoney(year.paid, currency)} paid${year.refunds === null ? ' before refunds' : ''}`, year.vineValue !== null && `${wholeMoney(year.vineValue, currency)} Vine value`, year.haul !== null && `${wholeMoney(year.haul, currency)} in all`,
  ].filter(Boolean)

  return (
    <main className="page">
      <Top onBack={onBack} />
      <h1>Your {year.year}.</h1>
      <p className="lead numbers">{facts.join(', ')}.{amounts.length > 0 && <><br />{amounts.join(', ')}.</>}</p>
      {own.years.length > 1 && <div className="chips" role="group" aria-label="Year">{own.years.map((one) => <button type="button" key={one} aria-pressed={one === year.year} onClick={() => change({ year: one, currency: null })}>{one}</button>)}</div>}
      {year.currencies.length > 1 && <div className="chips" role="group" aria-label="Currency">{year.currencies.map((one) => <button type="button" key={one} aria-pressed={one === currency} onClick={() => change({ currency: one })}>{one}</button>)}</div>}
      <Questions library={library} sources={read.data.sources} tell={tell} />
      <div className="ways"><button type="button" className="pill" autoFocus={last === 'play'} onClick={onPlay}>Play my {year.year}</button><button type="button" className="pill light" onClick={onFiles}>Add more files</button></div>
      <p className="says" role="status">{note}</p>

      <details>
        <summary>Files and matches</summary>
        <ul className="rows">
          {read.data.sources.map(({ id, name, kind, lines, vine }) => <li key={id}><span><b>{KINDS[kind]}{vine ? ` ${vine.year}` : ''}</b><small>{name}, {plural(lines, 'line')}</small></span><button type="button" className="small-button" onClick={() => takeOut(id)} aria-label={`Take out ${name}`}>Take out</button></li>)}
        </ul>
        {matched > 0 && <p>{plural(matched, 'Vine order')} matched with your regular orders, so nothing counts twice.</p>}
        {until && until !== `${year.year}-12-31` && <p className="hint">This year isn't complete in your files. The average uses the days up to {shortDay(until)}.</p>}
        {until && isLastYear && <label className="inline">Count the days up to <input type="date" min={`${year.year}-01-01`} max={`${year.year}-12-31`} value={until} onChange={({ target }) => setUntil(target.value)} /></label>}
      </details>
      <Private {...props} />
      <Categories {...props} />
      <details>
        <summary>What counts</summary>
        <Switch isOn={settings.groceries} set={(groceries) => change({ groceries })}>Delivered groceries ({plural(review.groceryOrders, 'order')})</Switch>
        <Switch isOn={settings.giftCards} set={(giftCards) => change({ giftCards })}>Gift cards you bought{settings.giftCards ? ` (${review.giftCards.items})` : ''}</Switch>
        <Switch isOn={settings.stores} set={(stores) => change({ stores })}>Things bought inside a store ({plural(review.storeOrders, 'purchase')})</Switch>
        <p className="hint">Cancelled orders and digital orders never count.</p>
        <Notes {...review} currency={currency} />
      </details>
      <details>
        <summary>Saving and deleting</summary>
        <Switch isOn={isKept} set={keep}>Remember this in my browser</Switch>
        <p className="hint">Off, everything is gone when you close the page. On, it stays in this browser only. Turn it off again, and the saved copy is deleted.</p>
      </details>
      <button type="button" className="pill danger" onClick={onForget}>Delete my data</button>
      <p className="promise"><b>Your files are yours.</b> They stay on this device and are never uploaded. Not affiliated with Amazon.</p>
    </main>
  )
}

function Switch({ isOn, set, children }: { isOn: boolean; set: (isOn: boolean) => void; children: React.ReactNode }) {
  return <label className="switch"><input type="checkbox" checked={isOn} onChange={({ target }) => set(target.checked)} /><span>{children}</span></label>
}

/** What only the person can know. */
function Questions({ library, sources, tell }: { library: Library; sources: Source[]; tell: Props['tell'] }) {
  return library.questions.map(({ question, source: id }) => {
    const name = sources.find((source) => source.id === id)?.name ?? 'your file', year = sources.find((source) => source.id === id)?.vine?.year
    const [ask, options]: [string, [string, FileAnswers][]] = question === 'day-first' ? [`In ${name}, what does 03/04 mean?`, [['March 4', { dayFirst: false }], ['3 April', { dayFirst: true }]]]
      : question === 'two-reports' ? [`${name} is another Vine report for ${year}. Count it, too?`, [['Count both', { keep: true }], ['Only the other one', { keep: false }]]]
      : question === 'vine-year' ? [`Which year is ${name} for?`, [year! + 1, year!, year! - 1].map((one) => [String(one), { year: one }])]
      : [`Which currency is ${name} in?`, CODES.map((code) => [code, { currency: code }])]
    return <div className="sheet ask" key={`${question} ${id}`}><p><b>{ask}</b></p><div className="chips">{options.map(([label, how]) => <button type="button" key={label} onClick={() => tell(id, how)}>{label}</button>)}</div></div>
  })
}

/** Everything somebody bought in this year, once each. */
function thingsOf({ own: { library }, settings }: Pick<Props, 'own' | 'settings'>) {
  const gate = openGate(library, settings), found = new Map<string, { item: string; names: string[]; category: Category; isPrivate: boolean }>()
  for (const { day, lines } of library.orders) if (day.startsWith(`${settings.year}-`)) for (const line of lines) {
    if (line.count && line.kind !== 'fee' && !found.has(line.item)) found.set(line.item, { item: line.item, names: library.items.get(line.item)?.names.filter(Boolean) ?? [line.name], category: gate.category(line), isPrivate: gate.isPrivate(line) })
  }
  return [...found.values()].filter(({ names }) => names.length)
}

const MODES: [Settings['privateItems'], string, string][] = [['hidden', 'Hidden', 'Never named, only counted'], ['tease', 'Tease', 'How many there were, and nothing else'], ['chaos', 'Full chaos', 'Everything can be named']]

function Private({ own, settings, year, change }: Props) {
  const all = useMemo(() => thingsOf({ own, settings }), [own, settings]), hidden = all.filter(({ isPrivate }) => isPrivate)
  const mark = (item: string, isPrivate: boolean) => change({ fixes: fixItem(own.library, settings.fixes, item, { private: isPrivate }) })
  // Exactly the names that can come up. No word list catches everything, but this one is short enough to read.
  const names = useMemo(() => [...new Set<string>([year.priciest, year.cheapest, year.topVine, year.reordered, year.longestTitle, year.longestWait, ...(year.receipt?.lines ?? [])].flatMap((one) => one?.name ?? []).concat(year.crazy))], [year])
  const itemsOf = (name: string) => all.filter((one) => one.names.includes(name)).map(({ item }) => item)
  const hide = (name: string) => change({ fixes: itemsOf(name).reduce((fixes, item) => fixItem(own.library, fixes, item, { private: true }), settings.fixes) })
  return (
    <details>
      <summary>Private things ({count(hidden.length)})</summary>
      <div className="modes" role="radiogroup" aria-label="Private things">
        {MODES.map(([mode, label, meaning]) => <label key={mode}><input type="radio" name="private" checked={settings.privateItems === mode} onChange={() => change({ privateItems: mode })} /><span><b>{label}</b><small>{meaning}</small></span></label>)}
      </div>
      {hidden.length > 0 && <details><summary>Show what's marked as private</summary><ul className="rows">{hidden.map(({ item, names: [name] }) => <li key={item}><span>{name}</span><button type="button" className="small-button" onClick={() => mark(item, false)} aria-label={`Not private: ${name}`}>Not private</button></li>)}</ul></details>}
      {names.length > 0 && <details><summary>Names the show can use ({names.length})</summary><p className="hint">Hide one, and the next in line takes its place.</p><ul className="rows">{names.map((name) => <li key={name}><span>{name}</span><button type="button" className="small-button" onClick={() => hide(name)} aria-label={`Hide ${name}`}>Hide</button></li>)}</ul></details>}
    </details>
  )
}

const SOME = 25
function Categories({ own, settings, change }: Props) {
  const [search, setSearch] = useState(''), [most, setMost] = useState(SOME)
  const all = useMemo(() => thingsOf({ own, settings }), [own, settings])
  // Private things have a list of their own. Here, somebody could be looking over the shoulder.
  const found = all.filter(({ isPrivate, names, category }) => !isPrivate && [...names, category].some((text) => text.toLowerCase().includes(search.trim().toLowerCase())))
  const fix = (item: string, more: { category?: Category; private?: boolean }) => change({ fixes: fixItem(own.library, settings.fixes, item, more) })
  return (
    <details>
      <summary>Categories</summary>
      <p className="hint">They are guessed from the names. Fix what's wrong.</p>
      <input type="search" aria-label="Find a thing or a category" placeholder="Find a thing or a category" value={search} onChange={({ target }) => { setSearch(target.value); setMost(SOME) }} />
      <ul className="rows">
        {found.slice(0, most).map(({ item, names: [name], category }) => (
          <li key={item}>
            <span>{name}</span>
            <select aria-label={`Category of ${name}`} value={category} onChange={({ target }) => fix(item, { category: target.value as Category })}>{CATEGORIES.map((one) => <option key={one}>{one}</option>)}</select>
            <button type="button" className="small-button" onClick={() => fix(item, { private: true })} aria-label={`Mark as private: ${name}`}>Private</button>
          </li>
        ))}
      </ul>
      {found.length > most && <button type="button" className="small-button" onClick={() => setMost(most + 100)}>Show more ({count(found.length - most)})</button>}
      {!found.length && <p className="hint">Nothing found.</p>}
    </details>
  )
}

/** What somebody should know about the numbers, if there is anything. */
function Notes({ currency, ...review }: Year['review'] & { currency: string }) {
  const some = (n: number, thing: string, text: string) => (n ? `${plural(n, thing)} ${text}` : '')
  const notes = [
    review.lateDecember ? "Vine orders from late December can be in next year's report. Add that one, too, once it's there." : '',
    some(review.freeWaiting, 'free order', "hasn't shipped yet, so it isn't in a Vine report."), some(review.unknownAmounts, 'amount', 'is missing in the file and counts as nothing.'), some(review.missingQuantity, 'line', "doesn't say how many, so it counts as one."),
    review.vineCharges ? `${wholeMoney(review.vineCharges, currency)} was charged for Vine items. It isn't part of what you paid.` : '', some(review.skippedLines, 'line', "couldn't be read and is left out."), some(review.refundsToCheck.length, 'refund', "doesn't fit its order. It never takes off more than the order cost."),
    some(review.repeatedTotals.length, 'order', 'has the same total on every line, so it counts once.'), some(review.replacements, 'free replacement', 'counts as a package only.'),
  ].filter(Boolean)
  return notes.length ? <ul className="notes">{notes.map((note) => <li key={note}>{note}</li>)}</ul> : null
}
