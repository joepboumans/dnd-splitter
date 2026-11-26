// The selected Effect Marker's controls, in a Map box. Its duration (ADR-0013) is picked in a pop-up above the box.
import { Clock, Eye, EyeOff, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import type { CombatView, EffectMarkerChanges, EffectMarkerView, TurnDuration } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { ColourField, NumberField } from './fields'
import { MapBox } from './MapBox'
import { useCloseOutside } from './MoveToMap'
import { MARKER_NAMES } from './tools/rail'
import { roundsUntil, wholeRounds } from './TurnDurationFields'

const SIZE_LABEL = { sphere: 'Radius', cone: 'Length', line: 'Length', cube: 'Side' } as const
const ORIGIN = { sphere: 'centre', cone: 'tip', line: 'start', cube: 'centre of one face' } as const
const ROTATE_HINT = 'R / Shift+R rotates 15°'

export function EffectMarkerBox({ marker: m, combat, mapWidth, dispatch, onClose }: { marker: EffectMarkerView; combat: CombatView | null; mapWidth: number; dispatch: Dispatch; onClose: () => void }) {
  const update = (changes: EffectMarkerChanges) => dispatch({ type: 'updateEffectMarker', markerId: m.id, changes })
  return (
    <MapBox label="Selected Effect Marker" mapWidth={mapWidth}>
      <div className="map-box-line">
        <ColourField value={m.colour} onCommit={(colour) => update({ colour })} />
        <span className="muted" title={`Origin at the ${ORIGIN[m.kind]}. Drag it on the Map to move it.`}>
          {MARKER_NAMES[m.kind]}
        </span>
        <input
          key={m.label}
          className="map-box-label"
          aria-label="Label"
          defaultValue={m.label}
          placeholder="Label, e.g. Fireball"
          onBlur={(e) => e.target.value !== m.label && update({ label: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <button
          className={`icon player-visibility ${m.hiddenFromPlayers ? 'hidden' : ''}`}
          title={m.hiddenFromPlayers ? 'Hidden from players: click to show' : 'Shown to players: click to hide'}
          onClick={() => update({ hiddenFromPlayers: !m.hiddenFromPlayers })}
        >
          {m.hiddenFromPlayers ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
        <button className="icon danger" title="Delete Effect Marker (Delete)" onClick={() => dispatch({ type: 'removeEffectMarker', markerId: m.id })}>
          <Trash2 size={14} />
        </button>
        <button className="small" onClick={onClose} title="Clear the selection (Esc)" aria-label="Clear selection">
          ✕
        </button>
      </div>
      <div className="map-box-line">
        <NumberField label={SIZE_LABEL[m.kind]} suffix="ft" value={m.sizeFt} step={5} min={5} onCommit={(sizeFt) => update({ sizeFt })} />
        {m.kind === 'line' && <NumberField label="Width" suffix="ft" value={m.widthFt} step={5} min={5} onCommit={(widthFt) => update({ widthFt })} />}
        {m.kind !== 'sphere' && (
          <span className="row">
            <button className="icon" title={`Rotate 45° left (${ROTATE_HINT})`} onClick={() => update({ rotation: m.rotation - 45 })}>
              <RotateCcw size={14} />
            </button>
            <NumberField label="" suffix="°" value={m.rotation} step={15} onCommit={(rotation) => update({ rotation })} />
            <button className="icon" title={`Rotate 45° right (${ROTATE_HINT})`} onClick={() => update({ rotation: m.rotation + 45 })}>
              <RotateCw size={14} />
            </button>
          </span>
        )}
        {combat && <DurationButton marker={m} combat={combat} dispatch={dispatch} />}
      </div>
    </MapBox>
  )
}

/** "Start of Animal Handler 2's turn · Round 14", "Instantaneous" or "Until deleted". */
function durationText(m: EffectMarkerView, combat: CombatView): string {
  const e = m.expiry
  if (!e) return 'Until deleted'
  if (e.instantaneous) return 'Instantaneous'
  const owner = combat.combatants.find((c) => c.id === e.combatantId)
  return `${e.at === 'start' ? 'Start' : 'End'} of ${owner?.name ?? 'a Combatant who left'}'s turn · Round ${e.round}`
}

function DurationButton({ marker, combat, dispatch }: { marker: EffectMarkerView; combat: CombatView; dispatch: Dispatch }) {
  const [open, setOpen] = useState(false)
  // The button is inside, so a press on it toggles the pop-up rather than closing and reopening it.
  const ref = useRef<HTMLSpanElement>(null)
  return (
    <span className="map-box-duration" ref={ref}>
      <Clock size={14} />
      <button className="small" title={marker.expiry?.instantaneous ? 'Cleared when the turn moves on. Click to change the duration' : 'Change the duration'} onClick={() => setOpen(!open)}>
        {durationText(marker, combat)}
      </button>
      {open && <DurationPopup containerRef={ref} marker={marker} combat={combat} dispatch={dispatch} onDone={() => setOpen(false)} />}
    </span>
  )
}

/**
 * Whose turn first, then a quick pick or a custom start/end after N Rounds of that turn. Defaults to the marker's own
 * Combatant when it has a timed duration, else the active one. A pick, Set duration, Cancel, Esc or a press outside
 * closes it.
 */
function DurationPopup({ containerRef, marker, combat, dispatch, onDone }: { containerRef: RefObject<HTMLElement | null>; marker: EffectMarkerView; combat: CombatView; dispatch: Dispatch; onDone: () => void }) {
  useCloseOutside(containerRef, onDone)
  const [d, setD] = useState<TurnDuration | null>(() => {
    const e = marker.expiry
    if (e && !e.instantaneous && combat.combatants.some((c) => c.id === e.combatantId)) return { combatantId: e.combatantId, at: e.at, rounds: roundsUntil(combat, e) }
    const fallback = combat.combatants.find((c) => c.active)?.id ?? combat.combatants[0]?.id
    return fallback ? { combatantId: fallback, at: 'start', rounds: 10 } : null
  })
  const set = (x: TurnDuration | null) => {
    dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { duration: x && wholeRounds(x) } })
    onDone()
  }
  return (
    <div className="map-box-popup" role="dialog" aria-label="Duration">
      {d ? (
        <div className="map-box-grid">
          <span>Whose turn</span>
          <select aria-label="Whose turn" value={d.combatantId} onChange={(e) => setD({ ...d, combatantId: e.target.value })}>
            {combat.combatants.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.active ? ' (now)' : ''}
              </option>
            ))}
          </select>
          <span>Quick</span>
          <span className="row wrap">
            <button className="small" onClick={() => set({ ...d, at: 'start', rounds: 1 })}>
              1 Round
            </button>
            <button className="small" onClick={() => set({ ...d, at: 'start', rounds: 10 })}>
              1 minute
            </button>
            <button className="small" onClick={() => set(null)}>
              Until deleted
            </button>
          </span>
          <span>Ends at the</span>
          <span className="row">
            <select aria-label="Start or end of the turn" value={d.at} onChange={(e) => setD({ ...d, at: e.target.value as TurnDuration['at'] })}>
              <option value="start">start</option>
              <option value="end">end</option>
            </select>
            <span className="muted">after</span>
            <input className="rounds" type="number" min={1} aria-label="Rounds" value={d.rounds} onChange={(e) => setD({ ...d, rounds: Number(e.target.value) })} />
            <span className="muted">Round{d.rounds === 1 ? '' : 's'}</span>
          </span>
          <span />
          <span className="row">
            <button className="small primary" onClick={() => set(d)}>
              Set duration
            </button>
            <button className="small" onClick={onDone}>
              Cancel
            </button>
          </span>
        </div>
      ) : (
        <button className="small" onClick={() => set(null)}>
          Until deleted
        </button>
      )}
    </div>
  )
}
