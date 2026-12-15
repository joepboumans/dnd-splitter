// PROTOTYPE (#265): what a new DM sees on first start. Three variants, switched from the bar at the bottom.
// Throwaway: lives on branch prototype/first-start, never merged.
import { Check, ChevronLeft, ChevronRight, Square } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import type { DmScreenModel } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import demoMapUrl from '../../../../prototypes/demo-map.png'
import './FirstStartPrototype.css'

const VARIANTS = [
  { key: 'A', name: 'Welcome screen' },
  { key: 'B', name: 'Guided tour' },
  { key: 'C', name: 'Checklist' },
] as const
type Key = (typeof VARIANTS)[number]['key']

export function FirstStartPrototype({ model, dispatch, onImportMap, onOpenProject }: { model: DmScreenModel | null; dispatch: Dispatch; onImportMap: () => void; onOpenProject: () => void }) {
  const [variant, setVariant] = useState<Key>(() => (localStorage.getItem('proto-first-start') as Key) ?? 'A')
  const [dismissed, setDismissed] = useState(false)
  useEffect(() => localStorage.setItem('proto-first-start', variant), [variant])
  const step = (d: number) => {
    const i = VARIANTS.findIndex((v) => v.key === variant)
    setVariant(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key)
    setDismissed(false)
  }
  const loadSample = async () => {
    const bytes = new Uint8Array(await (await fetch(demoMapUrl)).arrayBuffer())
    await dispatch({ type: 'importImageMap', bytes, name: 'Sample: Forest ruins' })
    await dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 40, offsetX: 0, offsetY: 0 } })
  }
  const current = VARIANTS.find((v) => v.key === variant)!
  return (
    <>
      {!dismissed && variant === 'A' && !model?.map && <Welcome onSample={loadSample} onImportMap={onImportMap} onOpenProject={onOpenProject} onSkip={() => setDismissed(true)} />}
      {!dismissed && variant === 'B' && <Tour onDone={() => setDismissed(true)} />}
      {!dismissed && variant === 'C' && <Checklist model={model} onSample={loadSample} onClose={() => setDismissed(true)} />}
      <div className="proto-switcher" role="toolbar" aria-label="Prototype variants">
        <button onClick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
        <span>PROTOTYPE {current.key} ({current.name}){dismissed ? ' · dismissed' : ''}</span>
        <button onClick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
        {dismissed && <button onClick={() => setDismissed(false)}>Show again</button>}
      </div>
    </>
  )
}

/** A: the empty DM Screen becomes a welcome page with three ways in and a picture of the two screens. */
function Welcome({ onSample, onImportMap, onOpenProject, onSkip }: { onSample: () => void; onImportMap: () => void; onOpenProject: () => void; onSkip: () => void }) {
  return (
    <div className="proto-welcome">
      <h1>Welcome to DnD Splitter</h1>
      <p className="lead">You prepare and run the game on this screen. Players see a second screen on the table, and only what you Send.</p>
      <div className="proto-screens" aria-hidden>
        <div className="screen dm"><b>DM Screen</b><span>everything, hidden Areas too</span></div>
        <div className="arrow">Send →</div>
        <div className="screen player"><b>Player Screen</b><span>only what you revealed</span></div>
      </div>
      <div className="proto-ways">
        <button className="way primary" onClick={onSample}><b>Try the sample Project</b><span>A forest ruin, Grid set, ready to reveal and Send</span></button>
        <button className="way" onClick={onImportMap}><b>Import your own Map</b><span>PNG, JPG or a .dd2vtt from Dungeondraft</span></button>
        <button className="way" onClick={onOpenProject}><b>Open a Project</b><span>One you saved before</span></button>
      </div>
      <button className="link" onClick={onSkip}>Skip, I know my way around</button>
    </div>
  )
}

const TOUR: { at: string; title: string; text: string }[] = [
  { at: '[aria-label="File"]', title: 'Start with a Map', text: 'Import a Map image or a .dd2vtt here, or open a saved Project.' },
  { at: '.map-area', title: 'This is your DM Screen', text: 'You see the whole Map, hidden Areas too. Players never see this window.' },
  { at: '.rail', title: 'Tools', text: 'Draw Areas, reveal them, place Effect Markers and move the Player Viewport. Each tool has a key; hover to see it.' },
  { at: '[aria-label="Player Screen"]', title: 'The table screen', text: 'Open the Player Screen on the monitor lying on the table.' },
  { at: '.send-box', title: 'Nothing shows until you Send', text: 'Change as much as you like; players only see it when you Send. Revert throws your changes away.' },
  { at: '[aria-label="Library"]', title: 'Monsters', text: 'Search the Library and place monsters as Tokens.' },
  { at: '[aria-label="Combat Tracker"]', title: 'Combat', text: 'Start combat from the Combat Tracker: initiative, HP, Conditions and turns.' },
  { at: '[aria-label="Help"]', title: 'Lost?', text: 'Every shortcut is listed under Help (?). This tour can be reopened from there.' },
]

/** B: a spotlight walks over the real controls, one bubble per step. */
function Tour({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const s = TOUR[i]
  useLayoutEffect(() => {
    const measure = () => setRect(document.querySelector(s.at)?.getBoundingClientRect() ?? null)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [s.at])
  const pad = 6
  const hole = rect && { left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }
  const bubbleLeft = rect ? Math.min(window.innerWidth - 340, rect.right + 16 > window.innerWidth - 340 ? Math.max(16, rect.left) : rect.right + 16) : window.innerWidth / 2 - 160
  const bubbleTop = rect ? Math.min(window.innerHeight - 180, rect.right + 16 > window.innerWidth - 340 ? rect.bottom + 16 : rect.top) : window.innerHeight / 2 - 80
  return (
    <div className="proto-tour">
      {hole ? <div className="hole" style={hole} /> : <div className="dim" />}
      <div className="bubble" style={{ left: bubbleLeft, top: bubbleTop }}>
        <small>{i + 1} / {TOUR.length}{!rect && ' · (not on screen yet)'}</small>
        <h3>{s.title}</h3>
        <p>{s.text}</p>
        <div className="row">
          <button className="link" onClick={onDone}>Skip tour</button>
          <span style={{ flex: 1 }} />
          <button disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
          {i < TOUR.length - 1 ? <button className="primary" onClick={() => setI(i + 1)}>Next</button> : <button className="primary" onClick={onDone}>Done</button>}
        </div>
      </div>
    </div>
  )
}

/** C: a small docked checklist that ticks itself off as the DM does each thing for real. */
function Checklist({ model, onSample, onClose }: { model: DmScreenModel | null; onSample: () => void; onClose: () => void }) {
  const [open, setOpen] = useState(true)
  const items: { label: string; done: boolean; hint: string }[] = [
    { label: 'Import a Map', done: !!model?.maps.length, hint: 'File → Import Map, or try the sample' },
    { label: 'Set the Grid', done: !!model?.map && model.calibration.pixelsPerSquare !== 70, hint: 'Calibrate tool: drag over one Square' },
    { label: 'Draw an Area', done: !!model?.areas.length, hint: 'Rectangle or Polygon tool' },
    { label: 'Reveal it', done: !!model?.areas.some((a) => a.revealed), hint: 'Double-click the Area' },
    { label: 'Send to players', done: !!model?.shownMapId, hint: 'Send box, bottom right, or Enter' },
    { label: 'Place a monster', done: !!model?.tokens.length, hint: 'Library (L) → Place' },
    { label: 'Start combat', done: !!model?.combat, hint: 'Combat Tracker (T) → Start combat' },
  ]
  const done = items.filter((i) => i.done).length
  return (
    <aside className={`proto-checklist${open ? '' : ' closed'}`} aria-label="Getting started">
      <header>
        <button className="link" onClick={() => setOpen(!open)} aria-expanded={open}>
          Getting started <b>{done}/{items.length}</b>
        </button>
        <div className="bar"><div style={{ width: `${(done / items.length) * 100}%` }} /></div>
        <button className="small" onClick={onClose} aria-label="Close checklist">✕</button>
      </header>
      {open && (
        <ol>
          {items.map((it) => (
            <li key={it.label} className={it.done ? 'done' : ''}>
              {it.done ? <Check size={14} /> : <Square size={14} />}
              <span><b>{it.label}</b><small>{it.hint}</small></span>
            </li>
          ))}
          {!model?.maps.length && <li><button className="small" onClick={onSample}>Load the sample Map</button></li>}
        </ol>
      )}
    </aside>
  )
}
