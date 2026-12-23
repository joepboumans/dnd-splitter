/**
 * PROTOTYPE (#356): does layout D fit at 1280x800 during Combat? Four Combat columns, F8 or the magenta bar switches.
 * Today: the column as #354 left it.
 * A Fold (the DM's pick): one column that drags wider, up to the hotbar. Every row keeps its saves; Traits, Legendary and Lair fold to bars; a selected Token is a
 *   tab beside the turn, so the turn is one click away.
 * B Rail: the turn order is a narrow rail of faces; the turn opens as a card beside it and can be put away.
 * C Tabs: whose turn it is and Next turn always on top; under it the turn order, the turn or the selection, one at a time.
 * In A, B and C: Send is one line, the Vault folds to its title bar when an item opens, and with the tracker closed a
 * small turn bar stays. The bar shows how much of the Map is free. Never merged.
 */
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ListOrdered, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { DmScreenModel } from '../../../../core/types'
import { PanelResizer } from '../PanelResizer'
import { useDevState } from '../devPanel/look'
import './combatFit.css'

export const FITS = ['Today', 'Fold', 'Rail', 'Tabs'] as const
export type Fit = (typeof FITS)[number]
/** The column picked, for the parts inside it; only App registers it, so closing a part does not switch it off. */
export const useFit = () => (useDevState().look.variants.Combat ?? 'Today') as Fit
export const FIT_NAMES: Record<Fit, string> = { Today: 'As #354', Fold: 'A Fold', Rail: 'B Rail', Tabs: 'C Tabs' }

export interface CombatFitProps {
  fit: Exclude<Fit, 'Today'>
  model: DmScreenModel
  /** Null while the tracker is closed. */
  tracker: ReactNode
  turn: ReactNode
  detail: ReactNode
  /** Who the detail pane shows; a new one brings it to the front. */
  detailId: string | null
  detailName: string
  onDeselect: () => void
  onTurn: (step: 1 | -1) => void
  onOpenTracker: () => void
}

/** Half the hotbar and the gaps: the column may grow until it would cover the tools. */
const HOTBAR_HALF = 275
const WIDTH_KEY = 'proto-combat-column'
/** The column's width: as the DM dragged it, but on a smaller window never over the hotbar. */
function useColumnWidth(on: boolean) {
  const [wanted, setWanted] = useState(() => Number(localStorage.getItem(WIDTH_KEY)) || 340)
  const [win, setWin] = useState(innerWidth)
  useEffect(() => {
    const seen = () => setWin(innerWidth)
    window.addEventListener('resize', seen)
    return () => window.removeEventListener('resize', seen)
  }, [])
  const width = Math.max(280, Math.min(wanted, win / 2 - HOTBAR_HALF))
  useEffect(() => {
    if (on) document.documentElement.style.setProperty('--column-w', `${width}px`)
    return () => void document.documentElement.style.removeProperty('--column-w')
  }, [on, width])
  return { width, setWanted, keep: (w: number) => localStorage.setItem(WIDTH_KEY, String(w)) }
}

const Prev = ({ onTurn }: Pick<CombatFitProps, 'onTurn'>) => <button className="icon" aria-label="Previous turn" title="Previous turn (Shift+N)" onClick={() => onTurn(-1)}><ChevronLeft size={16} /></button>

export function CombatFit(p: CombatFitProps) {
  const { fit, model, tracker, turn, detail, detailId, detailName, onDeselect, onTurn, onOpenTracker } = p
  const { width, setWanted, keep } = useColumnWidth(fit === 'Fold')
  const handle = fit === 'Fold' && <PanelResizer panel="combatTracker" width={width} onResize={setWanted} onCommit={keep} />
  const active = model.combat?.combatants.find((c) => c.active)
  const [show, setShow] = useState<'order' | 'turn' | 'detail'>('turn')
  const [wide, setWide] = useState(false)
  const [card, setCard] = useState(true)
  // Selecting someone shows them; the turn comes back when they are deselected or the turn changes.
  useEffect(() => setShow(detailId ? 'detail' : 'turn'), [detailId])
  useEffect(() => setShow('turn'), [active?.id])
  const front = show === 'detail' && !detail ? 'turn' : show

  const selectedTab = detail && (
    <span className="fit-tab" data-on={front === 'detail'}>
      <button role="tab" aria-selected={front === 'detail'} title={detailName} onClick={() => setShow('detail')}>{detailName}</button>
      <button className="fit-x" aria-label="Deselect" title="Deselect (Esc)" onClick={onDeselect}><X size={12} /></button>
    </span>
  )
  const turnTab = (label: string) => active && (
    <span className="fit-tab" data-on={front === 'turn'}>
      <button role="tab" aria-selected={front === 'turn'} title={label} onClick={() => setShow('turn')}>{label}</button>
    </span>
  )
  const turnBar = active && (
    <div className="fit-turnbar" role="group" aria-label="Turn">
      <Prev onTurn={onTurn} />
      <div className="fit-who"><b title={active.name}>{active.name}</b><span className="muted small">Round {model.combat!.round}{active.hp ? ` · ${active.hp.current}/${active.hp.max} HP` : ''}</span></div>
      <button className="primary" aria-label="Next turn" title="Next turn (N)" onClick={() => onTurn(1)}>Next <ChevronRight size={14} /></button>
      {!tracker && <button className="icon" aria-label="Open the Combat Tracker" title="Open the Combat Tracker (T)" onClick={onOpenTracker}><ListOrdered size={16} /></button>}
    </div>
  )

  // Closed during Combat: a small bar, so whose turn it is and Next turn never go away.
  if (!tracker)
    return (
      <div className="combat-column fit closed">
        {turnBar}
        {detail}
      </div>
    )
  if (!active) return <div className="combat-column fit">{tracker}{detail}{handle}</div>
  if (fit === 'Tabs')
    return (
      <div className="combat-column fit">
        {turnBar}
        <div className="fit-tabs" role="tablist" aria-label="Combat">
          <span className="fit-tab" data-on={front === 'order'}><button role="tab" aria-selected={front === 'order'} onClick={() => setShow('order')}>Turn order</button></span>
          {turnTab('Turn')}
          {selectedTab}
        </div>
        {front === 'order' ? tracker : front === 'detail' ? detail : turn}
      </div>
    )
  if (fit === 'Rail')
    return (
      <>
        <div className={`combat-column fit rail-column${wide ? ' wide' : ''}`}>
          <button className="fit-widen" aria-label={wide ? 'Narrow turn order' : 'Full turn order'} title={wide ? 'Only the faces' : 'Every row in full, with its HP box'} onClick={() => setWide(!wide)}>{wide ? <><ChevronsLeft size={14} /> Narrow</> : <>R{model.combat!.round} <ChevronsRight size={14} /></>}</button>
          {tracker}
        </div>
        {card || (detail && front === 'detail') ? (
          <div className={`combat-column fit turn-card${wide ? ' beside-wide' : ''}`}>
            <div className="fit-tabs" role="tablist" aria-label="Combat">
              {turnTab(active.name)}
              {selectedTab}
              <button className="fit-x fit-away" aria-label="Put the turn away" title="Put it away; the rail stays" onClick={() => (setCard(false), setShow('turn'))}><ChevronsLeft size={14} /></button>
            </div>
            {front === 'detail' ? detail : turn}
          </div>
        ) : (
          <button className={`fit-card-tab${wide ? ' beside-wide' : ''}`} title={`Show ${active.name}'s turn`} aria-label="Show the turn" onClick={() => setCard(true)}><ChevronsRight size={14} /></button>
        )}
      </>
    )
  return (
    <div className="combat-column fit">
      {tracker}
      {detail && <div className="fit-tabs" role="tablist" aria-label="Combat">{turnTab(active.name)}{selectedTab}</div>}
      {front === 'detail' ? detail : turn}
      {handle}
    </div>
  )
}

/** The share of the window where the Map itself is on top, from a grid of points; the prototype's bar does not count. */
export function mapFree(): number {
  let free = 0
  let all = 0
  for (let y = 10; y < innerHeight; y += 20)
    for (let x = 10; x < innerWidth; x += 20) {
      const top = document.elementsFromPoint(x, y).find((e) => !e.closest('.layout-bar'))
      all++
      if (top && (top.tagName === 'CANVAS' || top.matches('.map-host, .note-pins, .note-pins *'))) free++
    }
  return Math.round((free / all) * 100)
}

export function MapFree() {
  const [share, setShare] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setShare(mapFree()), 1200)
    return () => clearInterval(t)
  }, [])
  return <span className="map-free" title="How much of the window shows the Map">Map {share}% free</span>
}
