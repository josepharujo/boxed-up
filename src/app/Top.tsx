import { Icon } from '../show/Icon.tsx'

/** The way back, on every page that isn't the first one. */
export function Top({ onBack }: { onBack: () => void }) {
  return <nav className="top"><button type="button" className="round light" onClick={onBack} aria-label="Back"><Icon name="back" /></button></nav>
}
