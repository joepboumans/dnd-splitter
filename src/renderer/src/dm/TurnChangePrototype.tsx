// PROTOTYPE (throwaway, wayfinder ticket "What should the DM Screen show when the turn changes?").
// Four variants of what Next/Previous show the DM, on the real DM Screen, switchable via `?variant=` and the bar at the
// bottom (Alt+←/→). `now` is today's behaviour (the Detail window opens, also for PCs). A, B and C never auto-open it.
// Not for production: the switcher only renders in dev builds, and none of this is tested.
import './TurnChangePrototype.css'
import { ChevronDown, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { CombatantView, ConditionView, DmScreenModel, TokenView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { HpBox } from './combatControls'

export const TURN_VARIANTS = ['now', 'A', 'B', 'C'] as const
export type TurnVariant = (typeof TURN_VARIANTS)[number]
const NAMES: Record<TurnVariant, string> = { now: 'Today: Detail window opens', A: 'Turn card', B: 'Active row expands', C: 'Turn banner' }

// --- variant state: the URL's ?variant=, reload-stable ------------------------------------------------------------
const listeners = new Set<() => void>()
function read(): TurnVariant {
  const v = new URLSearchParams(location.search).get('variant')
  return (TURN_VARIANTS as readonly string[]).includes(v ?? '') ? (v as TurnVariant) : 'A'
}
function write(v: TurnVariant) {
  const params = new URLSearchParams(location.search)
  params.set('variant', v)
  history.replaceState(null, '', `${location.pathname}?${params}`)
  listeners.forEach((l) => l())
}
export function useTurnVariant(): TurnVariant {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), read)
}
/** Whether a turn change should select the new active Combatant (and so open the Detail window), as today. */
export function turnOpensDetail(): boolean {
  return read() === 'now'
}

// --- shared bits ------------------------------------------------------------------------------------------------------
function activeOf(model: DmScreenModel): { c: CombatantView; token: TokenView | null } | null {
  const c = model.combat?.combatants.find((x) => x.active)
  if (!c) return null
  return { c, token: c.tokenId ? (model.tokens.find((t) => t.id === c.tokenId) ?? null) : null }
}

/** "+4 to hit, 5 ft · 5 (1d6 + 2) slashing", or the first words of the text. */
function oneLiner(text: string): string {
  const hit = text.match(/([+-]\d+) to hit/)?.[1]
  const reach = text.match(/(reach|range) ([\d/]+ ft\.?)/)?.[2]
  const dmg = text.match(/Hit:\s*(\d+ \([^)]+\)\s*\w+)/)?.[1]
  const dc = text.match(/DC (\d+) (\w+)/)
  const parts = [hit && `${hit} to hit`, reach, dmg, dc && `DC ${dc[1]} ${dc[2]}`].filter(Boolean)
  return parts.length ? parts.join(' · ') : text.length > 70 ? `${text.slice(0, 70)}…` : text
}

function features(token: TokenView | null) {
  const s = token?.statBlock
  if (!s) return []
  return [
    ...(s.actions ?? []).map((f) => ({ ...f, section: '' })),
    ...(s.bonusActions ?? []).map((f) => ({ ...f, section: 'Bonus' })),
    ...(s.reactions ?? []).map((f) => ({ ...f, section: 'Reaction' })),
  ]
}

/** Conditions that end at the start or end of this Combatant's own turn: the ones to deal with now. */
function endingNow(c: CombatantView, all: CombatantView[]): ConditionView[] {
  return all.flatMap((x) => x.conditions).filter((k) => k.ends?.combatantId === c.id)
}

function Conditions({ c, model }: { c: CombatantView; model: DmScreenModel }) {
  const ending = endingNow(c, model.combat?.combatants ?? [])
  return (
    <span className="proto-conds">
      {c.conditions.map((k) => (
        <span key={k.id} className="proto-chip">
          {k.label}
        </span>
      ))}
      {ending.map((k) => (
        <span key={`e${k.id}`} className="proto-chip ending" title="Ends at the start or end of this turn">
          {k.label} ends {k.ends!.at === 'start' ? 'now' : 'at end of turn'}
        </span>
      ))}
    </span>
  )
}

function ActionList({ token, compact }: { token: TokenView | null; compact?: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const list = features(token)
  if (!list.length) return <div className="muted small">No actions.</div>
  return (
    <ul className={`proto-actions${compact ? ' compact' : ''}`}>
      {list.map((f) => (
        <li key={f.section + f.name} onClick={(e) => (e.stopPropagation(), setOpen(open === f.name ? null : f.name))} title="Click for the full text">
          <b>{f.name}</b>
          {f.section && <span className="muted small"> {f.section}</span>}
          {f.effect && <span className="proto-area" title="Has an area to place"> ◎</span>}
          <span className="muted"> {oneLiner(f.text)}</span>
          {open === f.name && <div className="proto-full">{f.text}</div>}
        </li>
      ))}
    </ul>
  )
}

// --- Variant A: a compact Turn card overlapping the Combat Tracker's edge ---------------------------------------------
export function TurnCardA({ model, dispatch, onOpenFull }: { model: DmScreenModel; dispatch: Dispatch; onOpenFull: (tokenId: string) => void }) {
  const active = activeOf(model)
  if (!active) return null
  const { c, token } = active
  if (c.kind !== 'monster') {
    return (
      <div className="proto-a pill">
        <b>{c.name}</b>'s turn <Conditions c={c} model={model} />
      </div>
    )
  }
  return (
    <div className="proto-a card">
      <div className="proto-a-head">
        <b>{c.name}</b>
        <span className="muted small">Round {model.combat!.round}</span>
        <button className="small" title="Open the full Stat Block in the Detail window" onClick={() => token && onOpenFull(token.id)}>
          <Maximize2 size={12} /> Full
        </button>
      </div>
      <div className="proto-stats">
        <span>AC {token?.statBlock.ac}</span>
        <span>
          HP {c.hp?.current}/{c.hp?.max}
          {c.hp && c.hp.temp > 0 && ` +${c.hp.temp}`}
        </span>
        {token && <HpBox tokenId={token.id} name={c.name} dispatch={dispatch} />}
        <span className="muted">{token?.statBlock.speed}</span>
      </div>
      <Conditions c={c} model={model} />
      <ActionList token={token} />
    </div>
  )
}

// --- Variant B: the active row in the Combat Tracker grows in place ---------------------------------------------------
export function ActiveRowExtraB({ token, combatant }: { token: TokenView | null; combatant: CombatantView }) {
  const variant = useTurnVariant()
  if (variant !== 'B' || combatant.kind !== 'monster') return null
  return (
    <div className="proto-b" onClick={(e) => e.stopPropagation()}>
      <div className="muted small">
        Speed {token?.statBlock.speed}
        {endingNow(combatant, [combatant]).map((k) => (
          <span key={k.id} className="proto-chip ending">
            {k.label} ends {k.ends!.at === 'start' ? 'now' : 'at end of turn'}
          </span>
        ))}
      </div>
      <ActionList token={token} compact />
    </div>
  )
}

// --- Variant C: a thin Turn banner across the top of the Map -----------------------------------------------------------
export function TurnBannerC({ model, dispatch, onOpenFull }: { model: DmScreenModel; dispatch: Dispatch; onOpenFull: (tokenId: string) => void }) {
  const [menu, setMenu] = useState(false)
  const active = activeOf(model)
  useEffect(() => setMenu(false), [active?.c.id])
  if (!active) return null
  const { c, token } = active
  return (
    <div className="proto-c">
      <span className="muted">Round {model.combat!.round}</span>
      <b>{c.name}</b>
      {c.kind === 'monster' && (
        <>
          <span>AC {token?.statBlock.ac}</span>
          <span>
            HP {c.hp?.current}/{c.hp?.max}
          </span>
          {token && <HpBox tokenId={token.id} name={c.name} dispatch={dispatch} />}
          {c.reactionUsed === false && <span className="muted small">reaction ready</span>}
        </>
      )}
      {c.kind === 'pc' && <span className="muted">PC</span>}
      <Conditions c={c} model={model} />
      {c.kind === 'monster' && (
        <span className="proto-c-menu">
          <button className="small" onClick={() => setMenu(!menu)}>
            Actions <ChevronDown size={12} />
          </button>
          <button className="small" title="Open the full Stat Block" onClick={() => token && onOpenFull(token.id)}>
            <Maximize2 size={12} />
          </button>
          {menu && (
            <div className="proto-c-drop">
              <ActionList token={token} />
            </div>
          )}
        </span>
      )}
    </div>
  )
}

// --- the floating switcher (dev builds only) --------------------------------------------------------------------------
export function TurnVariantSwitcher() {
  const variant = useTurnVariant()
  const step = (d: 1 | -1) => write(TURN_VARIANTS[(TURN_VARIANTS.indexOf(variant) + d + TURN_VARIANTS.length) % TURN_VARIANTS.length])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (!e.altKey || t.closest('input, textarea, [contenteditable]')) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        e.stopPropagation()
        step(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })
  if (!(import.meta as unknown as { env: { DEV: boolean } }).env.DEV) return null
  return (
    <div className="proto-switcher" title="PROTOTYPE: Alt+←/→ to switch">
      <button onClick={() => step(-1)} aria-label="Previous variant">
        <ChevronLeft size={14} />
      </button>
      <span>
        {variant} ({NAMES[variant]})
      </span>
      <button onClick={() => step(1)} aria-label="Next variant">
        <ChevronRight size={14} />
      </button>
    </div>
  )
}
