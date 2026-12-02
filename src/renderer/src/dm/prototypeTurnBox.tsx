/*
 * PROTOTYPE — throwaway, lives only on branch prototype/turn-banner-box. Never merge.
 * Question (wayfinder ticket "What does a compact Turn banner floating on the Map look like?"): the Turn banner leaves
 * the layout and floats in a top corner of the Map. Three variants, switched with ?turn=A..C or the pink bar
 * (Alt+← / Alt+→). The Send box (bottom-right) and the Map box (bottom centre) are already taken.
 */
import { useEffect, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'
import { turnBanner, type TurnBanner as Banner } from '../../../core/turnBanner'
import type { DmScreenModel } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { HpBox, HpReadout, UsedTick } from './combatControls'
import { Row, Who, type Popover } from './TurnBanner'

export type TurnVariant = 'A' | 'B' | 'C'
const VARIANTS: { key: TurnVariant; name: string }[] = [
  { key: 'A', name: 'Corner card, sections fold' },
  { key: 'B', name: 'One-line pill that opens' },
  { key: 'C', name: 'Open column, top-right' },
]
const STORE = 'prototype.turnVariant'

export function useTurnVariant(): [TurnVariant, (v: TurnVariant) => void] {
  const read = (): TurnVariant => {
    const v = (new URLSearchParams(location.search).get('turn') ?? localStorage.getItem(STORE) ?? 'A').toUpperCase()
    return VARIANTS.some((x) => x.key === v) ? (v as TurnVariant) : 'A'
  }
  const [variant, setVariant] = useState(read)
  const set = (v: TurnVariant) => {
    localStorage.setItem(STORE, v)
    const url = new URL(location.href)
    url.searchParams.set('turn', v)
    history.replaceState(null, '', url)
    setVariant(v)
  }
  return [variant, set]
}

export function TurnSwitcher({ variant, onChange }: { variant: TurnVariant; onChange: (v: TurnVariant) => void }) {
  const i = VARIANTS.findIndex((v) => v.key === variant)
  const step = (by: number) => onChange(VARIANTS[(i + by + VARIANTS.length) % VARIANTS.length].key)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
      if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      step(e.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })
  return (
    <div className="proto-switcher" aria-label="Prototype variant">
      <button onClick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
      <span>PROTOTYPE Turn {variant} ({VARIANTS[i].name})</span>
      <button onClick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
    </div>
  )
}

/** The pop-over for a line's full text, shared by every variant (the banner's own behaviour). */
function usePopover(): [Popover | null, (key: string, line: HTMLElement) => void] {
  const [popover, setPopover] = useState<Popover | null>(null)
  const toggle = (key: string, line: HTMLElement) => {
    if (popover?.key === key) return setPopover(null)
    const rect = line.getBoundingClientRect()
    setPopover({ key, top: rect.bottom + 2, left: rect.left })
  }
  return [popover, toggle]
}

/** Section rows stacked vertically, not flowed into columns. */
function Lines({ banner, only, dispatch, popover, toggle }: { banner: Banner; only?: string; dispatch: Dispatch; popover: Popover | null; toggle: (k: string, l: HTMLElement) => void }) {
  return (
    <>
      {banner.sections
        .filter((s) => s.rows.length > 0 && (!only || s.title === only))
        .map((section) => (
          <section key={section.title} className="proto-turn-section" aria-label={section.title}>
            {!only && (
              <h4>
                {section.title}
                {section.title === 'Lair' && banner.lair?.lair && (
                  <UsedTick label="Used this round" name={banner.lair.name} used={banner.lair.lair.used} onChange={(used) => dispatch({ type: 'setLairUsed', used })} />
                )}
              </h4>
            )}
            {section.rows.map((row, i) => (
              <Row key={i} row={row} rowKey={`${section.title}-${i}`} popover={popover} onToggle={toggle} dispatch={dispatch} />
            ))}
          </section>
        ))}
    </>
  )
}

const featureCount = (banner: Banner, title: string) => banner.sections.find((s) => s.title === title)?.rows.filter((r) => r.kind === 'feature').length ?? 0

/** A: a card in the Map's top-left corner: who, then one tab per section; a tab unfolds its lines under the card. */
function CornerCard({ banner, dispatch }: { banner: Banner; dispatch: Dispatch }) {
  const [open, setOpen] = useState<string | null>(null)
  const [popover, toggle] = usePopover()
  const sections = banner.sections.filter((s) => s.rows.length > 0)
  return (
    <div className="proto-turn proto-turn-card" role="region" aria-label="Turn banner">
      <div className="proto-turn-who"><Who banner={banner} dispatch={dispatch} /></div>
      {sections.length > 0 && (
        <div className="proto-turn-tabs" role="tablist">
          {sections.map((s) => (
            <button key={s.title} role="tab" aria-selected={open === s.title} className={open === s.title ? 'active' : undefined} onClick={() => setOpen(open === s.title ? null : s.title)}>
              {s.title} {featureCount(banner, s.title) || ''}
            </button>
          ))}
        </div>
      )}
      {open && (
        <div className="proto-turn-body">
          <Lines banner={banner} only={open} dispatch={dispatch} popover={popover} toggle={toggle} />
        </div>
      )}
    </div>
  )
}

/** B: one line in the top-left corner (who, AC, HP, reaction); ▾ opens everything below it. */
function Pill({ banner, dispatch }: { banner: Banner; dispatch: Dispatch }) {
  const [open, setOpen] = useState(false)
  const [popover, toggle] = usePopover()
  const { active: c, statBlock } = banner
  const conditions = banner.conditions.length + (c.concentrating ? 1 : 0)
  return (
    <div className="proto-turn proto-turn-pill-wrap" role="region" aria-label="Turn banner">
      <div className="proto-turn-pill">
        <span className="muted small">R{banner.round}</span>
        <strong>{c.name}</strong>
        {statBlock && <span className="small">AC {statBlock.ac}</span>}
        {c.hp && <HpReadout hp={c.hp} />}
        {c.tokenId && <HpBox tokenId={c.tokenId} name={c.name} dispatch={dispatch} />}
        {c.reactionUsed !== null && <UsedTick label="Reaction used" name={c.name} used={c.reactionUsed} onChange={(used) => dispatch({ type: 'setReactionUsed', combatantId: c.id, used })} />}
        {conditions > 0 && <span className="proto-turn-count" title="Conditions this turn">{conditions} cond.</span>}
        <button className="icon" aria-expanded={open} aria-label={open ? 'Fold the turn' : 'Open the turn'} onClick={() => setOpen(!open)}>
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>
      {open && (
        <div className="proto-turn-drop">
          {conditions > 0 && <Who banner={banner} dispatch={dispatch} />}
          <Lines banner={banner} dispatch={dispatch} popover={popover} toggle={toggle} />
        </div>
      )}
    </div>
  )
}

/** C: an always-open column in the top-right corner, above the Send box; it scrolls when long. */
function Column({ banner, dispatch }: { banner: Banner; dispatch: Dispatch }) {
  const [popover, toggle] = usePopover()
  return (
    <div className="proto-turn proto-turn-column" role="region" aria-label="Turn banner">
      <div className="proto-turn-who"><Who banner={banner} dispatch={dispatch} /></div>
      <div className="proto-turn-scroll" onScroll={() => popover && toggle(popover.key, document.body)}>
        <Lines banner={banner} dispatch={dispatch} popover={popover} toggle={toggle} />
      </div>
    </div>
  )
}

export function TurnBox({ model, dispatch, variant }: { model: DmScreenModel; dispatch: Dispatch; variant: TurnVariant }) {
  const banner = turnBanner(model)
  if (!banner) return null
  const key = `${banner.round}:${banner.active.id}`
  if (variant === 'B') return <Pill key={key} banner={banner} dispatch={dispatch} />
  if (variant === 'C') return <Column key={key} banner={banner} dispatch={dispatch} />
  return <CornerCard key={key} banner={banner} dispatch={dispatch} />
}
