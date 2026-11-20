// PROTOTYPE (throwaway, wayfinder ticket "What should the DM Screen show when the turn changes?").
// Two previews of what Next/Previous show the DM, on the real DM Screen, switchable via `?variant=` and the bar at the
// bottom (Alt+←/→):
// - `now`: today's behaviour, the Detail window opens for the new active Combatant (also for PCs).
// - `F`: a Turn banner above the Map (between the Combat Tracker and the right panel), always open: the active
//   Combatant, then its Actions and Traits, then Legendary and Lair actions. Every section is as tall as the Combatant
//   column and flows into further columns sideways. It never opens the Detail window.
// Rounds 1-3 tried a turn card, an expanding row, a Map banner, tracker headers and top-bar tabs (git history).
// Not for production: the switcher only renders in dev builds, and none of this is tested.
import './TurnChangePrototype.css'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { StatBlockFeature } from '../../../core/library'
import type { CombatantView, ConditionView, DmScreenModel, TokenView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { HpBox, LegendaryCounter, UsedTick } from './combatControls'
import { PlaceEffectContext } from './placeEffect'
import { PlaceButtons } from './StatBlockView'

export const TURN_VARIANTS = ['now', 'F'] as const
export type TurnVariant = (typeof TURN_VARIANTS)[number]
const NAMES: Record<TurnVariant, string> = { now: 'Today: Detail window opens', F: 'Turn banner above the Map' }

// --- variant state: the URL's ?variant=, reload-stable ------------------------------------------------------------
const listeners = new Set<() => void>()
function read(): TurnVariant {
  const v = new URLSearchParams(location.search).get('variant')
  return (TURN_VARIANTS as readonly string[]).includes(v ?? '') ? (v as TurnVariant) : 'F'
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

/** "+4 to hit · 5 ft. · 11 (2d8 + 2) piercing", or the first words of the text. */
function oneLiner(text: string): string {
  const hit = text.match(/([+-]\d+) to hit/)?.[1]
  const reach = text.match(/(reach|range) ([\d/]+ ft\.?)/)?.[2]
  const dmg = text.match(/Hit:\s*(\d+ \([^)]+\)\s*\w+)/)?.[1]
  const dc = text.match(/DC (\d+) (\w+)/)
  const parts = [hit && `${hit} to hit`, reach, dmg, dc && `DC ${dc[1]} ${dc[2]}`].filter(Boolean)
  return parts.length ? parts.join(' · ') : text.length > 70 ? `${text.slice(0, 70)}…` : text
}

/** Conditions that end at the start or end of this Combatant's own turn: the ones to deal with now. */
function endingNow(c: CombatantView, all: CombatantView[]): ConditionView[] {
  return all.flatMap((x) => x.conditions).filter((k) => k.ends?.combatantId === c.id)
}

function Conditions({ c, model }: { c: CombatantView; model: DmScreenModel }) {
  const ending = endingNow(c, model.combat?.combatants ?? [])
  if (!c.conditions.length && !ending.length) return null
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

/** One feature on one line: Place buttons for an area, name, one-liner. A click opens the full text in a pop-over. */
function FeatureLine({ f, casterTokenId }: { f: StatBlockFeature; casterTokenId: string | null }) {
  const [open, setOpen] = useState(false)
  const place = useContext(PlaceEffectContext)
  return (
    <div className="proto-line" onClick={() => setOpen(!open)} title={f.text}>
      {place && (
        <span onClick={(e) => e.stopPropagation()}>
          <PlaceButtons feature={f} onPlace={(effect) => place(effect, casterTokenId)} />
        </span>
      )}
      <b>{f.name}</b>
      <span className="muted"> {oneLiner(f.text)}</span>
      {open && (
        <div className="proto-pop" onClick={(e) => (e.stopPropagation(), setOpen(false))}>
          <b>{f.name}.</b> {f.text}
        </div>
      )}
    </div>
  )
}

const ROW_PX = 22
const HEADING_PX = 22

/**
 * A section of the banner: as many one-line rows as fit in `height` (the Combatant column's height), then a new column
 * to the right. It grows sideways, never taller.
 */
function FlowSection({ title, extra, height, children }: { title: string; extra?: ReactNode; height: number; children: ReactNode[] }) {
  const rows = Math.max(1, Math.floor((height - HEADING_PX) / ROW_PX))
  return (
    <section className="proto-sec" aria-label={title}>
      <h4>
        {title} {extra}
      </h4>
      <div className="proto-flow" style={{ gridTemplateRows: `repeat(${rows}, ${ROW_PX}px)` }}>
        {children}
      </div>
    </section>
  )
}

const lines = (list: StatBlockFeature[] | undefined, casterTokenId: string | null, keyPrefix: string) =>
  (list ?? []).map((f) => <FeatureLine key={`${keyPrefix}-${f.name}`} f={f} casterTokenId={casterTokenId} />)
const sub = (key: string, label: ReactNode) => (
  <div key={key} className="proto-sub">
    {label}
  </div>
)

// --- Variant F: the Turn banner above the Map, between the Combat Tracker and the right panel -------------------------
export function TurnBannerF({ model, dispatch }: { model: DmScreenModel; dispatch: Dispatch }) {
  const variant = useTurnVariant()
  const whoRef = useRef<HTMLElement>(null)
  const [height, setHeight] = useState(110)
  useLayoutEffect(() => {
    const el = whoRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setHeight(Math.max(88, el.offsetHeight)))
    observer.observe(el)
    return () => observer.disconnect()
  })
  const active = model.combat ? activeOf(model) : null
  if (variant !== 'F' || !model.combat || !active) return null
  const { c, token } = active
  const s = token?.statBlock
  const id = token?.id ?? null
  const isMonster = c.kind === 'monster'
  const legendary = model.combat.combatants.filter((x) => x.legendary && !x.dead)
  const lair = model.combat.combatants.find((x) => x.kind === 'lair' && x.lair)
  const actions = [
    ...lines(s?.actions, id, 'a'),
    ...(s?.bonusActions?.length ? [sub('sb', 'Bonus actions'), ...lines(s.bonusActions, id, 'b')] : []),
    ...(s?.reactions?.length ? [sub('sr', 'Reactions'), ...lines(s.reactions, id, 'r')] : []),
  ]
  return (
    // Keyed by the active Combatant, so pop-overs close on a new turn.
    <div className="proto-banner" key={c.id} role="region" aria-label="Turn banner">
      <section className="proto-who" ref={whoRef}>
        <div className="muted small">Round {model.combat.round}</div>
        <div className="proto-name">{c.name}</div>
        {isMonster && (
          <div className="proto-stats">
            <span>AC {s?.ac}</span>
            <span>
              HP {c.hp?.current}/{c.hp?.max}
              {c.hp && c.hp.temp > 0 && ` +${c.hp.temp}`}
            </span>
            {token && <HpBox tokenId={token.id} name={c.name} dispatch={dispatch} />}
          </div>
        )}
        {isMonster && <div className="muted small">{s?.speed}</div>}
        {c.reactionUsed !== null && (
          <UsedTick label="Reaction used" name={c.name} used={c.reactionUsed} onChange={(used) => dispatch({ type: 'setReactionUsed', combatantId: c.id, used })} />
        )}
        {c.kind === 'pc' && <div className="muted small">PC's turn</div>}
        {c.kind === 'lair' && <div className="muted small">Lair's turn (initiative 20)</div>}
        <Conditions c={c} model={model} />
      </section>
      {isMonster && (
        <FlowSection title="Actions" height={height}>
          {actions.length ? actions : [<div key="none" className="muted small">None.</div>]}
        </FlowSection>
      )}
      {isMonster && !!s?.traits?.length && (
        <FlowSection title="Traits" height={height}>
          {lines(s.traits, id, 't')}
        </FlowSection>
      )}
      {legendary.length > 0 && (
        <FlowSection title="Legendary" height={height}>
          {legendary.flatMap((x) => {
            const t = model.tokens.find((k) => k.id === x.tokenId) ?? null
            const own = x.active ? ' proto-own-turn' : ''
            return [
              <div key={`h${x.id}`} className={`proto-sub${own}`} title={x.active ? 'Its own turn: legendary actions are taken at the end of other creatures’ turns' : undefined}>
                {x.name} <LegendaryCounter combatant={x} legendary={x.legendary!} dispatch={dispatch} />
              </div>,
              ...(t?.statBlock.legendaryActions ?? []).map((f) => (
                <div key={`${x.id}-${f.name}`} className={own.trim() || undefined}>
                  <FeatureLine f={f} casterTokenId={t?.id ?? null} />
                </div>
              )),
            ]
          })}
        </FlowSection>
      )}
      {lair && (
        <FlowSection title="Lair" height={height} extra={<UsedTick label="Used this round" name={lair.name} used={lair.lair!.used} onChange={(used) => dispatch({ type: 'setLairUsed', used })} />}>
          {lair.lair!.groups.flatMap((g) => [
            ...(lair.lair!.groups.length > 1 || g.name ? [sub(`g${g.name ?? ''}`, g.name ?? 'This place')] : []),
            ...lines(g.actions, g.tokenId, `l${g.name ?? ''}`),
          ])}
        </FlowSection>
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
