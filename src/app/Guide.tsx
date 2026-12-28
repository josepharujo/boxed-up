import type { ReactNode } from 'react'

// How to get the files from Amazon, with small drawings of the buttons to look for. The drawings are our own, with nothing
// real in them. Whoever can't see them misses nothing, because the words next to them say the same.

/** Opens in a new tab, so nobody loses this one. */
export const Out = ({ to, className, children }: { to: string; className?: string; children: ReactNode }) => <a href={to} target="_blank" rel="noreferrer" className={className}>{children}<span className="unseen"> (opens in a new tab)</span></a>

function Step({ n, picture, children }: { n: number; picture: ReactNode; children: ReactNode }) {
  return <li><div className="shot" aria-hidden="true">{picture}</div><p><b className="n" aria-hidden="true">{n}</b><span>{children}</span></p></li>
}

const Gray = ({ wide }: { wide: number }) => <i className="gray" style={{ width: `${wide}%` }} />

export function OrdersGuide() {
  return (
    <section className="guide">
      <h2>Ask Amazon for your orders</h2>
      <p>It's free. Amazon usually needs a few days, sometimes up to 30.</p>
      <Out to="https://www.amazon.com/hz/privacy-central/data-requests/preview.html" className="pill go">Open Amazon's request page</Out>
      <ol className="steps">
        <Step n={1} picture={<><strong>Request Your Data</strong><Gray wide={86} /><span className="field tap">Your Orders<i>▾</i></span><span className="button tap">Submit Request</span></>}>
          Choose <b>Your Orders</b>, then press <b>Submit Request</b>.
        </Step>
        <Step n={2} picture={<><small>Email from Amazon</small><strong>Confirm your request</strong><Gray wide={92} /><Gray wide={64} /><span className="button tap">Confirm Data Request</span></>}>
          <b>Confirm it in the email from Amazon.</b> Nothing happens before that.
        </Step>
        <Step n={3} picture={<><small>Another email, days later</small><strong>Your data is ready</strong><Gray wide={78} /><span className="field tap">Your Orders.zip<i>↓</i></span></>}>
          Download the ZIP from the next email, come back here, and add it as it is.
        </Step>
      </ol>
    </section>
  )
}

export function VineGuide({ year }: { year: number }) {
  return (
    <details className="vine">
      <summary>Are you an Amazon Vine member?</summary>
      <p>Then add your Vine report, too. It's ready in a minute, so you can start with it while you wait for your orders.</p>
      <Out to="https://www.amazon.com/vine/account" className="pill light go">Open my Vine account</Out>
      <ol className="steps">
        <Step n={1} picture={<><strong>Vine tax information</strong><span className="row"><span className="field tap">{year}<i>▾</i></span><span className="secret">$ •••••</span></span><Gray wide={58} /></>}>
          Find <b>Taxable value by year</b> and pick the year.
        </Step>
        <Step n={2} picture={<><Gray wide={70} /><span className="field tap">Download itemized report for {year}<i>▾</i></span><Gray wide={46} /></>}>
          Press <b>Download itemized report</b>. Take the Excel file, not the PDF.
        </Step>
      </ol>
      <details>
        <summary>No such button?</summary>
        <p>Not every country has this report. It has been seen in the US, Canada, Germany, France, Spain and Italy. Your regular orders work without it.</p>
      </details>
    </details>
  )
}
