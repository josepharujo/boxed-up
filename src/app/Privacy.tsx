import { useRef } from 'react'
import { MAKER } from '../config.ts'
import { Out } from './Guide.tsx'

/** A small link at the bottom that opens a note about what is counted. */
export function Privacy() {
  const note = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" className="link" onClick={() => note.current?.showModal()}>Privacy</button>
      <dialog ref={note} className="note" aria-labelledby="privacy" onClick={({ target }) => { if (target === note.current) note.current.close() }}>
        <div>
          <h2 id="privacy">Privacy</h2>
          <p><b>Your order files are never collected.</b> Your browser reads them on this device. They aren't uploaded, and nobody else can see them. They're gone when you close the page, unless you choose to have your browser remember them.</p>
          <p><b>Visits are counted.</b> <Out to="https://www.goatcounter.com/help/privacy">GoatCounter</Out> counts how many people open this website. It notes the time, the site you came from, your browser and system, and your country and region. It uses no cookies and doesn't store your IP address.</p>
          <p><b>Hosting.</b> GitHub runs the website and logs IP addresses for security.</p>
          <p>Questions? Find me at <Out to={MAKER.site.link}>{MAKER.site.name}</Out>.</p>
          <button type="button" className="pill" onClick={() => note.current?.close()}>Got it</button>
        </div>
      </dialog>
    </>
  )
}
