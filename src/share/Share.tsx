import { useEffect, useMemo, useRef, useState } from 'react'
import { Out } from '../app/Guide.tsx'
import { Top } from '../app/Top.tsx'
import { MAKER } from '../config.ts'
import type { Stage } from '../show/scene/stage.ts'
import { LOOKS } from '../show/slides.tsx'
import { personalityOf, type Choices, type ShowData } from '../show/words/index.ts'
import { cardFacts, drawCard, onCard, SIZES, USUAL, type Format } from './card.ts'
import { portrait } from './portrait.ts'

interface Props {
  data: ShowData
  stage: Stage | null
  choices: Choices
  onAgain: () => void
  onClose: () => void
}

/** Makes a picture to share. What's in the preview is exactly what's in the file. */
export function Share({ data, stage, choices, onAgain, onClose }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), [format, setFormat] = useState<Format>('tall'), [picked, setPicked] = useState(USUAL), [isMoneyShown, setMoneyShown] = useState(false), [says, setSays] = useState('')
  const facts = useMemo(() => cardFacts(data, choices), [data, choices]), [role, colors] = LOOKS[personalityOf(data)?.id ?? 'regular']
  const shown = useMemo(() => onCard(facts, picked, isMoneyShown), [facts, picked, isMoneyShown])
  const art = useMemo(() => { try { return stage && (format === 'tall' ? portrait(stage, role, colors, 1080, 640) : portrait(stage, role, colors, 520, 640)) } catch { return null } }, [stage, role, colors, format])
  useEffect(() => drawCard(canvas.current!, { year: data.year, facts: shown, format, colors, art }), [data.year, shown, format, colors, art])

  const name = `my-${data.year}-boxed-up-${format}.png`
  const file = () => new Promise<File>((yes, no) => canvas.current!.toBlob((blob) => (blob ? yes(new File([blob], name, { type: 'image/png' })) : no(new Error('No picture'))), 'image/png'))
  const save = async () => {
    try {
      const address = URL.createObjectURL(await file())
      Object.assign(document.createElement('a'), { href: address, download: name }).click()
      setTimeout(() => URL.revokeObjectURL(address), 60_000)
      setSays(`Saved with your downloads. Tag ${MAKER.instagram.handle} when you post it!`)
    } catch { setSays("That didn't work. Take a screenshot instead.") }
  }
  const canShare = useMemo(() => { try { return Boolean(navigator.canShare?.({ files: [new File([''], name, { type: 'image/png' })] })) } catch { return false } }, [name])
  const share = async () => { try { await navigator.share({ files: [await file()] }) } catch { /* they changed their mind */ } }
  const toggle = (id: string) => setPicked((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]))
  const box = ({ id, label, text }: (typeof facts)[number]) => <label className="switch" key={id}><input type="checkbox" checked={picked.includes(id)} onChange={() => toggle(id)} /><span>{label}<small>{text}</small></span></label>

  return (
    <main className="page share">
      <Top onBack={onClose} />
      <h1>Keep it. Or show it off.</h1>
      <div className="two">
        <canvas ref={canvas} width={SIZES[format][0]} height={SIZES[format][1]} className={`card ${format}`} role="img" aria-label={`Your card: my ${data.year}. ${shown.map(({ label, text }) => `${label}: ${text}`).join('. ')}. Make your own: follow ${MAKER.instagram.handle} on Instagram.`} />
        <div>
          <div className="chips" role="group" aria-label="Shape"><button type="button" aria-pressed={format === 'tall'} onClick={() => setFormat('tall')}>Story</button><button type="button" aria-pressed={format === 'square'} onClick={() => setFormat('square')}>Square</button></div>
          <div className="ways"><button type="button" className="pill" onClick={() => void save()}>Save picture</button>{canShare && <button type="button" className="pill light" onClick={() => void share()}>Share</button>}<button type="button" className="pill light" onClick={onAgain}>Watch again</button></div>
          <p className="says" role="status">{says}</p>
          <section className="follow">
            <h2>All I ask is a follow.</h2>
            <p>I'm {MAKER.name}, and I made this. If you enjoyed it, follow me on Instagram to see more tools like this, coming soon.</p>
            <div>
              <Out to={MAKER.instagram.link} className="main"><small>Follow on Instagram</small>{MAKER.instagram.handle}</Out>
              <Out to={MAKER.tiktok.link}><small>Also on TikTok</small>{MAKER.tiktok.handle}</Out>
            </div>
          </section>
          <fieldset><legend>On the card</legend>{facts.filter(({ isMoney, isName }) => !isMoney && !isName).map(box)}</fieldset>
          <fieldset>
            <legend>Money</legend>
            <label className="switch"><input type="checkbox" checked={isMoneyShown} onChange={({ target }) => { setMoneyShown(target.checked); if (target.checked) setPicked((now) => [...new Set([...now, ...facts.filter(({ isMoney }) => isMoney).map(({ id }) => id)])]) }} /><span>Show dollar amounts</span></label>
            {isMoneyShown && facts.filter(({ isMoney }) => isMoney).map(box)}
          </fieldset>
          {facts.some(({ isName }) => isName) && <fieldset><legend>Product names</legend><p className="hint">Not on the card unless you add them.</p>{facts.filter(({ isName }) => isName).map(box)}</fieldset>}
        </div>
      </div>
      <p className="promise">Made by <Out to={MAKER.site.link}>{MAKER.site.name}</Out>. The picture is made on your device. Not affiliated with Amazon.</p>
    </main>
  )
}
