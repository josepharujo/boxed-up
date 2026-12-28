import { createRoot } from 'react-dom/client'
import { App } from './app/App.tsx'
import { visit } from './app/visit.ts'
import { COUNTER } from './config.ts'

const count = navigator.webdriver ? null : visit({ site: COUNTER, host: location.hostname, from: document.referrer })
if (count) new Image().src = count

// Labels and receipts are drawn with the app's own letters, so those have to be there first. If one of them never
// comes, the show goes on without it.
const letters = Promise.all(['900 40px "DM Sans"', '500 40px "DM Sans"', '500 40px "DM Mono"'].map((font) => document.fonts.load(font)))
await Promise.race([letters, new Promise((done) => setTimeout(done, 3000))]).catch(() => {})
createRoot(document.getElementById('root')!).render(<App />)
