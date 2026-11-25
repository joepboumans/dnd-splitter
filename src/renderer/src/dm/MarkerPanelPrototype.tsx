// PROTOTYPE (throwaway, wayfinder ticket "How should the Effect Marker panel look and where does it sit?", #178).
// Previews of the selected Effect Marker's controls, on the real DM Screen, switchable via `?variant=` and the bar at the
// bottom (Alt+←/→). Every control dispatches the real commands, so the Map follows.
// - `now`: today's panel in the right side.
// - `A`: the right panel, stacked: labels above controls, rotation as icons, Duration as a sentence card whose fields
//   open stacked one per line, with quick picks.
// - `B`: a bar along the bottom of the Map: one horizontal strip; the Duration fields open in a pop-up above it. The
//   right panel keeps its lists.
// - `B2`: B as a compact two-line box floating centred at the bottom of the Map; when the Map column is too narrow
//   for the box it docks as B's full-width bar. Its Duration pop-up picks whose turn first (the active Combatant by
//   default), which both the quick picks and the custom fields use.
// - `C`: inside the Effect Markers list: the selected marker's row expands in place, the other markers stay visible.
// Not for production: the switcher only renders in dev builds, and none of this is tested.
import './MarkerPanelPrototype.css'
import { ChevronLeft, ChevronRight, Clock, Eye, EyeOff, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { CombatView, DmScreenModel, EffectMarkerChanges, EffectMarkerView, TurnDuration } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { ColourField, NumberField } from './fields'
import { Panel } from './Panel'
import { selectMarker, type Selection } from './selectTool'
import { MARKER_NAMES } from './tools/rail'
import { roundsUntil, wholeRounds } from './TurnDurationFields'

export const MARKER_VARIANTS = ['now', 'A', 'B', 'B2', 'C'] as const
export type MarkerVariant = (typeof MARKER_VARIANTS)[number]
const NAMES: Record<MarkerVariant, string> = { now: 'Today', A: 'Side panel, stacked', B: 'Bar under the Map', B2: 'Box centred over the Map (bar when narrow)', C: 'Inside the Effect Markers list' }

// --- variant state: the URL's ?variant=, reload-stable ------------------------------------------------------------
const listeners = new Set<() => void>()
function read(): MarkerVariant {
  const v = new URLSearchParams(location.search).get('variant')
  return (MARKER_VARIANTS as readonly string[]).includes(v ?? '') ? (v as MarkerVariant) : 'A'
}
function write(v: MarkerVariant) {
  const params = new URLSearchParams(location.search)
  params.set('variant', v)
  history.replaceState(null, '', `${location.pathname}?${params}`)
  listeners.forEach((l) => l())
}
export function useMarkerVariant(): MarkerVariant {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), read)
}

export function MarkerVariantSwitcher() {
  const variant = useMarkerVariant()
  const step = (d: 1 | -1) => write(MARKER_VARIANTS[(MARKER_VARIANTS.indexOf(variant) + d + MARKER_VARIANTS.length) % MARKER_VARIANTS.length])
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

// --- shared bits ------------------------------------------------------------------------------------------------------
const SIZE_LABEL = { sphere: 'Radius', cone: 'Length', line: 'Length', cube: 'Side' } as const
const ORIGIN = { sphere: 'centre', cone: 'tip', line: 'start', cube: 'centre of one face' } as const
const name = (m: EffectMarkerView) => m.label || MARKER_NAMES[m.kind]
const updater = (m: EffectMarkerView, dispatch: Dispatch) => (changes: EffectMarkerChanges) => dispatch({ type: 'updateEffectMarker', markerId: m.id, changes })

/** "Ends at the start of Animal Handler 2's turn · Round 14", short enough for one or two lines. */
function endsText(m: EffectMarkerView, combat: CombatView): { main: string; sub?: string } {
  const e = m.expiry
  if (!e) return { main: 'Until deleted' }
  if (e.instantaneous) return { main: 'Instantaneous', sub: 'cleared when the turn moves on' }
  const owner = combat.combatants.find((c) => c.id === e.combatantId)
  return { main: `${e.at === 'start' ? 'Start' : 'End'} of ${owner?.name ?? 'a Combatant who left'}'s turn`, sub: `Round ${e.round}` }
}

function initialDuration(m: EffectMarkerView, combat: CombatView): TurnDuration | null {
  const e = m.expiry
  if (e && !e.instantaneous && combat.combatants.some((c) => c.id === e.combatantId)) return { combatantId: e.combatantId, at: e.at, rounds: roundsUntil(combat, e) }
  const fallback = combat.combatants.find((c) => c.active)?.id ?? combat.combatants[0]?.id
  return fallback ? { combatantId: fallback, at: 'start', rounds: 10 } : null
}

/** Quick picks: 1 Round, 1 minute (10 Rounds), until deleted; all from the active Combatant's turn start. */
function QuickPicks({ m, combat, dispatch, onDone }: { m: EffectMarkerView; combat: CombatView; dispatch: Dispatch; onDone?: () => void }) {
  const active = combat.combatants.find((c) => c.active)?.id ?? combat.combatants[0]?.id
  const set = (d: TurnDuration | null) => {
    dispatch({ type: 'updateEffectMarker', markerId: m.id, changes: { duration: d && wholeRounds(d) } })
    onDone?.()
  }
  return (
    <div className="row wrap proto-picks">
      {active && <button className="small" onClick={() => set({ combatantId: active, at: 'start', rounds: 1 })}>1 Round</button>}
      {active && <button className="small" onClick={() => set({ combatantId: active, at: 'start', rounds: 10 })}>1 minute</button>}
      <button className="small" onClick={() => set(null)}>Until deleted</button>
    </div>
  )
}

/** The duration fields one per line, so long Combatant names fit at any panel width. */
function StackedDurationFields({ m, combat, dispatch, onDone }: { m: EffectMarkerView; combat: CombatView; dispatch: Dispatch; onDone?: () => void }) {
  const [d, setD] = useState(() => initialDuration(m, combat))
  if (!d) return null
  return (
    <div className="proto-dgrid">
      <span>Ends at the</span>
      <select value={d.at} onChange={(e) => setD({ ...d, at: e.target.value as TurnDuration['at'] })}>
        <option value="start">start of the turn</option>
        <option value="end">end of the turn</option>
      </select>
      <span>of</span>
      <select value={d.combatantId} onChange={(e) => setD({ ...d, combatantId: e.target.value })}>
        {combat.combatants.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <span>after</span>
      <span className="row">
        <input className="rounds" type="number" min={1} value={d.rounds} onChange={(e) => setD({ ...d, rounds: Number(e.target.value) })} />
        Round{d.rounds === 1 ? '' : 's'}
      </span>
      <span />
      <span className="row">
        <button
          className="small primary"
          onClick={() => {
            dispatch({ type: 'updateEffectMarker', markerId: m.id, changes: { duration: wholeRounds(d) } })
            onDone?.()
          }}
        >
          Set duration
        </button>
        {onDone && (
          <button className="small" onClick={onDone}>
            Cancel
          </button>
        )}
      </span>
    </div>
  )
}

function RotationButtons({ m, update }: { m: EffectMarkerView; update: (c: EffectMarkerChanges) => void }) {
  return (
    <span className="row proto-rot">
      <button className="icon" title="Rotate 45° left" onClick={() => update({ rotation: m.rotation - 45 })}>
        <RotateCcw size={14} />
      </button>
      <NumberField label="" suffix="°" value={m.rotation} step={15} onCommit={(rotation) => update({ rotation })} />
      <button className="icon" title="Rotate 45° right" onClick={() => update({ rotation: m.rotation + 45 })}>
        <RotateCw size={14} />
      </button>
    </span>
  )
}

function EyeButton({ m, update }: { m: EffectMarkerView; update: (c: EffectMarkerChanges) => void }) {
  return (
    <button className={`icon player-visibility ${m.hiddenFromPlayers ? 'hidden' : ''}`} title={m.hiddenFromPlayers ? 'Hidden from players: click to show' : 'Shown to players: click to hide'} onClick={() => update({ hiddenFromPlayers: !m.hiddenFromPlayers })}>
      {m.hiddenFromPlayers ? <EyeOff size={14} /> : <Eye size={14} />}
    </button>
  )
}

function LabelInput({ m, update }: { m: EffectMarkerView; update: (c: EffectMarkerChanges) => void }) {
  return <input key={m.label} className="proto-label" defaultValue={m.label} placeholder="Label, e.g. Fireball" onBlur={(e) => e.target.value !== m.label && update({ label: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
}

// --- A: right panel, stacked ----------------------------------------------------------------------------------------
export function MarkerPanelA({ marker: m, combat, dispatch, onClose }: { marker: EffectMarkerView; combat: CombatView | null; dispatch: Dispatch; onClose: () => void }) {
  const update = updater(m, dispatch)
  const [editing, setEditing] = useState(false)
  const ends = combat && endsText(m, combat)
  return (
    <Panel title={name(m)} label="Selected Effect Marker" onClose={onClose}>
      <div className="proto-a">
        <div className="row proto-a-head">
          <span className="muted small">
            {MARKER_NAMES[m.kind]} · Origin at the {ORIGIN[m.kind]}
          </span>
          <EyeButton m={m} update={update} />
          <button className="icon danger" title="Delete Effect Marker (Delete)" onClick={() => dispatch({ type: 'removeEffectMarker', markerId: m.id })}>
            <Trash2 size={14} />
          </button>
        </div>
        <div className="row proto-a-look">
          <ColourField value={m.colour} onCommit={(colour) => update({ colour })} />
          <LabelInput m={m} update={update} />
        </div>
        <div className="proto-a-pair">
          <label>
            <small>{SIZE_LABEL[m.kind]}</small>
            <NumberField label="" suffix="ft" value={m.sizeFt} step={5} min={5} onCommit={(sizeFt) => update({ sizeFt })} />
          </label>
          {m.kind === 'line' && (
            <label>
              <small>Width</small>
              <NumberField label="" suffix="ft" value={m.widthFt} step={5} min={5} onCommit={(widthFt) => update({ widthFt })} />
            </label>
          )}
        </div>
        {m.kind !== 'sphere' && (
          <label className="proto-a-block">
            <small>Rotation</small>
            <RotationButtons m={m} update={update} />
          </label>
        )}
        {combat && ends && (
          <div className="proto-a-block">
            <small>Duration</small>
            <div className="proto-card">
              <Clock size={14} />
              <div>
                <div>{ends.main}</div>
                {ends.sub && <div className="muted small">{ends.sub}</div>}
              </div>
              {!editing && (
                <button className="small" onClick={() => setEditing(true)}>
                  Change
                </button>
              )}
            </div>
            {editing && (
              <>
                <QuickPicks m={m} combat={combat} dispatch={dispatch} onDone={() => setEditing(false)} />
                <StackedDurationFields m={m} combat={combat} dispatch={dispatch} onDone={() => setEditing(false)} />
              </>
            )}
          </div>
        )}
        <p className="muted small">Drag to move · R / Shift+R rotates 15° · Delete removes it</p>
      </div>
    </Panel>
  )
}

// --- B: a bar under the Map -------------------------------------------------------------------------------------------
export function MarkerBarB({ model, markerId, dispatch, onClose }: { model: DmScreenModel; markerId: string | null; dispatch: Dispatch; onClose: () => void }) {
  const m = model.effectMarkers.find((x) => x.id === markerId)
  const [editing, setEditing] = useState(false)
  if (!m) return null
  const update = updater(m, dispatch)
  const combat = model.combat
  const ends = combat && endsText(m, combat)
  return (
    <div className="proto-bar" aria-label="Selected Effect Marker">
      <span className="proto-bar-group">
        <ColourField value={m.colour} onCommit={(colour) => update({ colour })} />
        <span className="proto-bar-kind">{MARKER_NAMES[m.kind]}</span>
        <LabelInput m={m} update={update} />
      </span>
      <span className="proto-bar-group">
        <small>{SIZE_LABEL[m.kind]}</small>
        <NumberField label="" suffix="ft" value={m.sizeFt} step={5} min={5} onCommit={(sizeFt) => update({ sizeFt })} />
        {m.kind === 'line' && (
          <>
            <small>Width</small>
            <NumberField label="" suffix="ft" value={m.widthFt} step={5} min={5} onCommit={(widthFt) => update({ widthFt })} />
          </>
        )}
      </span>
      {m.kind !== 'sphere' && (
        <span className="proto-bar-group">
          <small>Rotation</small>
          <RotationButtons m={m} update={update} />
        </span>
      )}
      {combat && ends && (
        <span className="proto-bar-group proto-bar-duration">
          <Clock size={14} />
          <button className="small" onClick={() => setEditing(!editing)} title="Change the duration">
            {ends.main}
            {ends.sub && ` · ${ends.sub}`}
          </button>
          {editing && (
            <div className="proto-pop">
              <QuickPicks m={m} combat={combat} dispatch={dispatch} onDone={() => setEditing(false)} />
              <StackedDurationFields m={m} combat={combat} dispatch={dispatch} onDone={() => setEditing(false)} />
            </div>
          )}
        </span>
      )}
      <span className="proto-bar-group proto-bar-end">
        <EyeButton m={m} update={update} />
        <button className="icon danger" title="Delete Effect Marker (Delete)" onClick={() => dispatch({ type: 'removeEffectMarker', markerId: m.id })}>
          <Trash2 size={14} />
        </button>
        <button className="small" onClick={onClose} title="Clear the selection (Esc)">
          ✕
        </button>
      </span>
    </div>
  )
}

// --- C: inside the Effect Markers list ------------------------------------------------------------------------------
export function MarkerListC({ model, dispatch, selection, setSelection }: { model: DmScreenModel; dispatch: Dispatch; selection: Selection; setSelection: (s: Selection) => void }) {
  return (
    <Panel title={`Effect Markers (${model.effectMarkers.length})`} label="Effect Markers">
      <ul className="list proto-c">
        {model.effectMarkers.map((m) => {
          const open = m.id === selection.markerId
          const update = updater(m, dispatch)
          return (
            <li key={m.id} className={open ? 'selected proto-c-open' : ''}>
              <div className="row proto-c-line" onClick={() => setSelection(open ? { ...selection, markerId: null } : selectMarker(m.id))}>
                <EyeButton m={m} update={update} />
                <span className="swatch" style={{ background: m.colour }} />
                <span className="name">
                  {name(m)} · {m.sizeFt} ft
                </span>
                {model.combat && <span className="muted small">{endsText(m, model.combat).sub ?? endsText(m, model.combat).main}</span>}
              </div>
              {open && <MarkerEditorC m={m} combat={model.combat} dispatch={dispatch} />}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function MarkerEditorC({ m, combat, dispatch }: { m: EffectMarkerView; combat: CombatView | null; dispatch: Dispatch }) {
  const update = updater(m, dispatch)
  const [custom, setCustom] = useState(false)
  const ends = combat && endsText(m, combat)
  return (
    <div className="proto-c-body">
      <span>Label</span>
      <span className="row">
        <ColourField value={m.colour} onCommit={(colour) => update({ colour })} />
        <LabelInput m={m} update={update} />
      </span>
      <span>{SIZE_LABEL[m.kind]}</span>
      <span className="row">
        <NumberField label="" suffix="ft" value={m.sizeFt} step={5} min={5} onCommit={(sizeFt) => update({ sizeFt })} />
        {m.kind === 'line' && <NumberField label="×" suffix="ft" value={m.widthFt} step={5} min={5} onCommit={(widthFt) => update({ widthFt })} />}
      </span>
      {m.kind !== 'sphere' && (
        <>
          <span>Turn</span>
          <RotationButtons m={m} update={update} />
        </>
      )}
      {combat && ends && (
        <>
          <span>Ends</span>
          <div>
            <div>
              {ends.main}
              {ends.sub && <span className="muted"> · {ends.sub}</span>}
            </div>
            <div className="row wrap">
              <QuickPicks m={m} combat={combat} dispatch={dispatch} />
              <button className="small" onClick={() => setCustom(!custom)}>
                Custom…
              </button>
            </div>
            {custom && <StackedDurationFields m={m} combat={combat} dispatch={dispatch} onDone={() => setCustom(false)} />}
          </div>
        </>
      )}
      <span />
      <span className="row">
        <button className="small danger" onClick={() => dispatch({ type: 'removeEffectMarker', markerId: m.id })}>
          <Trash2 size={12} /> Delete
        </button>
      </span>
    </div>
  )
}

// --- B2: a box centred over the bottom of the Map, a docked bar when the Map column is narrow ------------------------
/** Whose turn first (active Combatant by default), then quick picks and the custom start/end + Rounds, all from it. */
function DurationPopB2({ m, combat, dispatch, onDone }: { m: EffectMarkerView; combat: CombatView; dispatch: Dispatch; onDone: () => void }) {
  const [d, setD] = useState(() => {
    const i = initialDuration(m, combat)
    const active = combat.combatants.find((c) => c.active)?.id
    return i && !m.expiry && active ? { ...i, combatantId: active } : i
  })
  if (!d) return null
  const set = (x: TurnDuration | null) => {
    dispatch({ type: 'updateEffectMarker', markerId: m.id, changes: { duration: x && wholeRounds(x) } })
    onDone()
  }
  return (
    <div className="proto-pop proto-pop-b2">
      <div className="proto-dgrid">
        <span>Whose turn</span>
        <select value={d.combatantId} onChange={(e) => setD({ ...d, combatantId: e.target.value })}>
          {combat.combatants.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.active ? ' (now)' : ''}
            </option>
          ))}
        </select>
        <span>Quick</span>
        <span className="row wrap proto-picks">
          <button className="small" onClick={() => set({ ...d, at: 'start', rounds: 1 })}>1 Round</button>
          <button className="small" onClick={() => set({ ...d, at: 'start', rounds: 10 })}>1 minute</button>
          <button className="small" onClick={() => set(null)}>Until deleted</button>
        </span>
        <span>Or ends at the</span>
        <span className="row">
          <select value={d.at} onChange={(e) => setD({ ...d, at: e.target.value as TurnDuration['at'] })}>
            <option value="start">start</option>
            <option value="end">end</option>
          </select>
          <span className="muted">after</span>
          <input className="rounds" type="number" min={1} value={d.rounds} onChange={(e) => setD({ ...d, rounds: Number(e.target.value) })} />
          <span className="muted">Round{d.rounds === 1 ? '' : 's'}</span>
        </span>
        <span />
        <span className="row">
          <button className="small primary" onClick={() => set(d)}>Set duration</button>
          <button className="small" onClick={onDone}>Cancel</button>
        </span>
      </div>
    </div>
  )
}

export function MarkerBoxB2({ model, markerId, dispatch, onClose }: { model: DmScreenModel; markerId: string | null; dispatch: Dispatch; onClose: () => void }) {
  const m = model.effectMarkers.find((x) => x.id === markerId)
  const [editing, setEditing] = useState(false)
  if (!m) return null
  const update = updater(m, dispatch)
  const combat = model.combat
  const ends = combat && endsText(m, combat)
  return (
    <div className="proto-b2-dock">
      <div className="proto-b2" aria-label="Selected Effect Marker">
        <div className="proto-b2-line">
          <ColourField value={m.colour} onCommit={(colour) => update({ colour })} />
          <span className="proto-bar-kind">{MARKER_NAMES[m.kind]}</span>
          <LabelInput m={m} update={update} />
          <EyeButton m={m} update={update} />
          <button className="icon danger" title="Delete Effect Marker (Delete)" onClick={() => dispatch({ type: 'removeEffectMarker', markerId: m.id })}>
            <Trash2 size={14} />
          </button>
          <button className="small" onClick={onClose} title="Clear the selection (Esc)">
            ✕
          </button>
        </div>
        <div className="proto-b2-line">
          <small>{SIZE_LABEL[m.kind]}</small>
          <NumberField label="" suffix="ft" value={m.sizeFt} step={5} min={5} onCommit={(sizeFt) => update({ sizeFt })} />
          {m.kind === 'line' && (
            <>
              <small>Width</small>
              <NumberField label="" suffix="ft" value={m.widthFt} step={5} min={5} onCommit={(widthFt) => update({ widthFt })} />
            </>
          )}
          {m.kind !== 'sphere' && <RotationButtons m={m} update={update} />}
          {combat && ends && (
            <span className="proto-bar-group">
              <Clock size={14} />
              <button className="small" onClick={() => setEditing(!editing)} title="Change the duration">
                {ends.main}
                {ends.sub && ` · ${ends.sub}`}
              </button>
              {editing && <DurationPopB2 m={m} combat={combat} dispatch={dispatch} onDone={() => setEditing(false)} />}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
