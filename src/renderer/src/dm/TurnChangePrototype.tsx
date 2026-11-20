// PROTOTYPE (throwaway, wayfinder ticket "What should the DM Screen show when the turn changes?").
// Variants of what Next/Previous show the DM, on the real DM Screen, switchable via `?variant=` and the bar at the
// bottom (Alt+←/→). `now` is today's behaviour (the Detail window opens, also for PCs); the others never auto-open it.
// D and E are B/C hybrids asked for after the first round: C's header bar, moved to the top of the Combat Tracker.
// F is E (sections as tabs) moved into the app's top bar, plus Legendary and Lair tabs on every turn.
// Not for production: the switcher only renders in dev builds, and none of this is tested.
import './TurnChangePrototype.css'
import { ChevronDown, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react'
import { useContext, useEffect, useState, useSyncExternalStore } from 'react'
import type { StatBlockFeature } from '../../../core/library'
import type { CombatantView, ConditionView, DmScreenModel, TokenView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { HpBox, LegendaryCounter, UsedTick } from './combatControls'
import { PlaceEffectContext } from './placeEffect'
import { PlaceButtons } from './StatBlockView'

export const TURN_VARIANTS = ['now', 'A', 'B', 'C', 'D', 'E', 'F'] as const
export type TurnVariant = (typeof TURN_VARIANTS)[number]
const NAMES: Record<TurnVariant, string> = { now: 'Today: Detail window opens', A: 'Turn card', B: 'Active row expands', C: 'Turn banner', D: 'Tracker header + action list', E: 'Tracker header + tabs', F: 'Top bar + tabs, Legendary & Lair' }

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

/** "+4 to hit, 5 ft · 5 (1d6 + 2) slashing", or the first words of the text. */
function oneLiner(text: string): string {
  const hit = text.match(/([+-]\d+) to hit/)?.[1]
  const reach = text.match(/(reach|range) ([\d/]+ ft\.?)/)?.[2]
  const dmg = text.match(/Hit:\s*(\d+ \([^)]+\)\s*\w+)/)?.[1]
  const dc = text.match(/DC (\d+) (\w+)/)
  const parts = [hit && `${hit} to hit`, reach, dmg, dc && `DC ${dc[1]} ${dc[2]}`].filter(Boolean)
  return parts.length ? parts.join(' · ') : text.length > 70 ? `${text.slice(0, 70)}…` : text
}

const SECTIONS = [
  ['actions', 'Actions'],
  ['bonusActions', 'Bonus'],
  ['reactions', 'Reactions'],
  ['legendaryActions', 'Legendary'],
  ['traits', 'Traits'],
] as const
type SectionKey = (typeof SECTIONS)[number][0]

function features(token: TokenView | null, only?: SectionKey[]) {
  const s = token?.statBlock
  if (!s) return []
  return SECTIONS.filter(([k]) => (only ? only.includes(k) : k !== 'traits' && k !== 'legendaryActions')).flatMap(([k, label]) =>
    (s[k] ?? []).map((f) => ({ ...f, section: k === 'actions' || only?.length === 1 ? '' : label })),
  )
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

function ActionList({ token, compact, only }: { token: TokenView | null; compact?: boolean; only?: SectionKey[] }) {
  return <FeatureLines list={features(token, only)} casterTokenId={token?.id ?? null} compact={compact} />
}

/** One-liners for features, each with the Stat Block's Place buttons for an area; a click shows the full text. */
function FeatureLines({ list, casterTokenId, compact }: { list: (StatBlockFeature & { section?: string })[]; casterTokenId: string | null; compact?: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const place = useContext(PlaceEffectContext)
  if (!list.length) return <div className="muted small">No actions.</div>
  return (
    <ul className={`proto-actions${compact ? ' compact' : ''}`}>
      {list.map((f) => (
        <li key={f.section + f.name} onClick={(e) => (e.stopPropagation(), setOpen(open === f.name ? null : f.name))} title="Click for the full text">
          {place && (
            <span onClick={(e) => e.stopPropagation()}>
              <PlaceButtons feature={f} onPlace={(effect) => place(effect, casterTokenId)} />
            </span>
          )}
          <b>{f.name}</b>
          {f.section && <span className="muted small"> {f.section}</span>}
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

// --- Variants D and E: C's header bar at the top of the Combat Tracker (B's place, C's shape) -------------------------
export function TrackerTurnHeader({ model, dispatch }: { model: DmScreenModel; dispatch: Dispatch }) {
  const variant = useTurnVariant()
  const [open, setOpen] = useState(true)
  const [tab, setTab] = useState<SectionKey>('actions')
  const active = activeOf(model)
  if ((variant !== 'D' && variant !== 'E') || !active) return null
  const { c, token } = active
  const s = token?.statBlock
  const tabs = SECTIONS.filter(([k]) => (s?.[k]?.length ?? 0) > 0)
  return (
    <div className="proto-d">
      <div className="proto-d-bar">
        <b>{c.name}</b>
        {c.kind === 'monster' && (
          <>
            <span>AC {s?.ac}</span>
            <span>
              HP {c.hp?.current}/{c.hp?.max}
              {c.hp && c.hp.temp > 0 && ` +${c.hp.temp}`}
            </span>
            {token && <HpBox tokenId={token.id} name={c.name} dispatch={dispatch} />}
            <span className="muted small">{s?.speed}</span>
            {c.reactionUsed === false && <span className="muted small">reaction ready</span>}
          </>
        )}
        {c.kind === 'pc' && <span className="muted small">PC's turn</span>}
        {c.kind === 'lair' && <span className="muted small">Lair action</span>}
        {variant === 'D' && c.kind === 'monster' && (
          <button className="small proto-d-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Show'} actions <ChevronDown size={12} style={{ transform: open ? 'rotate(180deg)' : undefined }} />
          </button>
        )}
      </div>
      <Conditions c={c} model={model} />
      {c.kind === 'monster' && variant === 'D' && open && <ActionList token={token} compact only={['actions', 'bonusActions', 'reactions', 'legendaryActions']} />}
      {c.kind === 'monster' && variant === 'E' && (
        <>
          <div className="proto-tabs" role="tablist">
            {tabs.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                {label} <span className="muted small">{s![k]!.length}</span>
              </button>
            ))}
          </div>
          <ActionList token={token} compact only={[tabs.some(([k]) => k === tab) ? tab : (tabs[0]?.[0] ?? 'actions')]} />
        </>
      )}
    </div>
  )
}

/** The drop-down starts at the Map's left edge, so it never covers the Combat Tracker's Round/Previous/Next. */
function dropLeft(): number {
  const map = document.querySelector('.map-area')?.getBoundingClientRect().left ?? 0
  const bar = document.querySelector('.proto-f')?.getBoundingClientRect().left ?? 0
  return Math.max(0, map - bar)
}

// --- Variant F: E in the app's top bar, with Legendary and Lair tabs on every turn ------------------------------------
type TopTab = SectionKey | 'legendary' | 'lair'
export function TopBarTurnF({ model, dispatch }: { model: DmScreenModel; dispatch: Dispatch }) {
  const variant = useTurnVariant()
  const [tab, setTab] = useState<TopTab | null>('actions')
  const active = model.combat ? activeOf(model) : null
  const activeId = active?.c.id
  const isMonster = active?.c.kind === 'monster'
  // A monster's turn opens its Actions; a PC's or the Lair's closes the monster tabs (Legendary/Lair stay if open).
  useEffect(() => {
    setTab((t) => (isMonster ? 'actions' : t === 'legendary' || t === 'lair' ? t : null))
  }, [activeId, isMonster])
  if (variant !== 'F' || !model.combat || !active) return null
  const { c, token } = active
  const s = token?.statBlock
  const own = isMonster ? SECTIONS.filter(([k]) => k !== 'legendaryActions' && (s?.[k]?.length ?? 0) > 0) : []
  const legendary = model.combat.combatants.filter((x) => x.legendary && !x.dead)
  const lair = model.combat.combatants.find((x) => x.kind === 'lair' && x.lair)
  const pick = (t: TopTab) => setTab(tab === t ? null : t)
  return (
    <div className="proto-f">
      <div className="proto-f-bar">
        <b>{c.name}</b>
        {isMonster && (
          <>
            <span>AC {s?.ac}</span>
            <span>
              HP {c.hp?.current}/{c.hp?.max}
              {c.hp && c.hp.temp > 0 && ` +${c.hp.temp}`}
            </span>
            {token && <HpBox tokenId={token.id} name={c.name} dispatch={dispatch} />}
            <span className="muted small">{s?.speed}</span>
            {c.reactionUsed === false && <span className="muted small">reaction ready</span>}
          </>
        )}
        {c.kind === 'pc' && <span className="muted small">PC's turn</span>}
        {c.kind === 'lair' && <span className="muted small">Lair's turn</span>}
        <Conditions c={c} model={model} />
        <span className="proto-tabs proto-f-tabs" role="tablist">
          {own.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => pick(k)}>
              {label} <span className="muted small">{s![k]!.length}</span>
            </button>
          ))}
          {(legendary.length > 0 || lair) && own.length > 0 && <span className="proto-f-sep" />}
          {legendary.length > 0 && (
            <button role="tab" aria-selected={tab === 'legendary'} className={tab === 'legendary' ? 'on' : ''} onClick={() => pick('legendary')}>
              Legendary <span className="muted small">{legendary.reduce((n, x) => n + x.legendary!.perRound - x.legendary!.used, 0)} left</span>
            </button>
          )}
          {lair && (
            <button role="tab" aria-selected={tab === 'lair'} className={tab === 'lair' ? 'on' : ''} onClick={() => pick('lair')}>
              Lair {lair.lair!.used && <span className="muted small">used</span>}
            </button>
          )}
        </span>
      </div>
      {tab && (
        <div className="proto-f-drop" style={{ left: dropLeft() }}>
          {tab === 'legendary' &&
            legendary.map((x) => {
              const t = model.tokens.find((k) => k.id === x.tokenId) ?? null
              return (
                <section key={x.id}>
                  <h4>
                    {x.name} <LegendaryCounter combatant={x} legendary={x.legendary!} dispatch={dispatch} />
                  </h4>
                  <FeatureLines list={t?.statBlock.legendaryActions ?? []} casterTokenId={t?.id ?? null} compact />
                </section>
              )
            })}
          {tab === 'lair' && lair && (
            <>
              <UsedTick label="Used this round" name={lair.name} used={lair.lair!.used} onChange={(used) => dispatch({ type: 'setLairUsed', used })} />
              {lair.lair!.groups.map((g) => (
                <section key={g.name ?? ''}>
                  <h4>{g.name ?? 'This place'}</h4>
                  <FeatureLines list={g.actions} casterTokenId={g.tokenId} compact />
                </section>
              ))}
            </>
          )}
          {tab !== 'legendary' && tab !== 'lair' && own.some(([k]) => k === tab) && <ActionList token={token} compact only={[tab]} />}
        </div>
      )}
    </div>
  )
}
