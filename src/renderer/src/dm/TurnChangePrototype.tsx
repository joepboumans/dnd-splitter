// PROTOTYPE (throwaway, wayfinder ticket "What should the DM Screen show when the turn changes?").
// Two previews of what Next/Previous show the DM, on the real DM Screen, switchable via `?variant=` and the bar at the
// bottom (Alt+←/→):
// - `now`: today's behaviour, the Detail window opens for the new active Combatant (also for PCs).
// - `F`: a Turn banner in its own row under the top bar, always open: the active Combatant, then its Actions and Traits
//   side by side, then Legendary and Lair actions. It never opens the Detail window.
// Rounds 1-3 tried a turn card, an expanding row, a Map banner, tracker headers and top-bar tabs (git history).
// Not for production: the switcher only renders in dev builds, and none of this is tested.
import './TurnChangePrototype.css'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { StatBlockFeature } from '../../../core/library'
import type { CombatantView, ConditionView, DmScreenModel, TokenView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { HpBox, LegendaryCounter, UsedTick } from './combatControls'
import { PlaceEffectContext } from './placeEffect'
import { PlaceButtons } from './StatBlockView'

export const TURN_VARIANTS = ['now', 'F'] as const
export type TurnVariant = (typeof TURN_VARIANTS)[number]
const NAMES: Record<TurnVariant, string> = { now: 'Today: Detail window opens', F: 'Turn banner, always open' }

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

/** One-liners for features, each with the Stat Block's Place buttons for an area; a click shows the full text. */
function FeatureLines({ list, casterTokenId }: { list: StatBlockFeature[]; casterTokenId: string | null }) {
  const [open, setOpen] = useState<string | null>(null)
  const place = useContext(PlaceEffectContext)
  return (
    <ul className="proto-actions">
      {list.map((f) => (
        <li key={f.name} onClick={() => setOpen(open === f.name ? null : f.name)} title="Click for the full text">
          {place && (
            <span onClick={(e) => e.stopPropagation()}>
              <PlaceButtons feature={f} onPlace={(effect) => place(effect, casterTokenId)} />
            </span>
          )}
          <b>{f.name}</b>
          <span className="muted"> {oneLiner(f.text)}</span>
          {open === f.name && <div className="proto-full">{f.text}</div>}
        </li>
      ))}
    </ul>
  )
}

function Column({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="proto-col" aria-label={title}>
      <h4>
        {title} {extra}
      </h4>
      {children}
    </section>
  )
}

// --- Variant F: the Turn banner under the top bar ---------------------------------------------------------------------
export function TurnBannerF({ model, dispatch }: { model: DmScreenModel; dispatch: Dispatch }) {
  const variant = useTurnVariant()
  const active = model.combat ? activeOf(model) : null
  if (variant !== 'F' || !model.combat || !active) return null
  const { c, token } = active
  const s = token?.statBlock
  const isMonster = c.kind === 'monster'
  const legendary = model.combat.combatants.filter((x) => x.legendary && !x.dead)
  const lair = model.combat.combatants.find((x) => x.kind === 'lair' && x.lair)
  const sub = (label: string, list?: StatBlockFeature[]) =>
    list?.length ? (
      <>
        <div className="proto-sub">{label}</div>
        <FeatureLines list={list} casterTokenId={token?.id ?? null} />
      </>
    ) : null
  return (
    // Keyed by the active Combatant, so every column starts scrolled to the top on a new turn.
    <div className="proto-banner" key={c.id} role="region" aria-label="Turn banner">
      <section className="proto-col proto-who">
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
        <Column title="Actions">
          {s?.actions?.length ? <FeatureLines list={s.actions} casterTokenId={token?.id ?? null} /> : <div className="muted small">None.</div>}
          {sub('Bonus actions', s?.bonusActions)}
          {sub('Reactions', s?.reactions)}
        </Column>
      )}
      {isMonster && !!s?.traits?.length && (
        <Column title="Traits">
          <FeatureLines list={s.traits} casterTokenId={token?.id ?? null} />
        </Column>
      )}
      {legendary.length > 0 && (
        <Column title="Legendary actions">
          {legendary.map((x) => {
            const t = model.tokens.find((k) => k.id === x.tokenId) ?? null
            return (
              <div key={x.id} className={x.active ? 'proto-own-turn' : undefined} title={x.active ? 'Its own turn: legendary actions are taken at the end of other creatures’ turns' : undefined}>
                <div className="proto-sub">
                  {x.name} <LegendaryCounter combatant={x} legendary={x.legendary!} dispatch={dispatch} />
                </div>
                <FeatureLines list={t?.statBlock.legendaryActions ?? []} casterTokenId={t?.id ?? null} />
              </div>
            )
          })}
        </Column>
      )}
      {lair && (
        <Column title="Lair actions" extra={<UsedTick label="Used this round" name={lair.name} used={lair.lair!.used} onChange={(used) => dispatch({ type: 'setLairUsed', used })} />}>
          {lair.lair!.groups.map((g) => (
            <div key={g.name ?? ''}>
              <div className="proto-sub">{g.name ?? 'This place'}</div>
              <FeatureLines list={g.actions} casterTokenId={g.tokenId} />
            </div>
          ))}
        </Column>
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
