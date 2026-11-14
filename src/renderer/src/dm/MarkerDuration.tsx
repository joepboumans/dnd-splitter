import { useState } from 'react'
import type { CombatView, EffectMarkerView, TurnDuration } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { roundsUntil, TurnDurationFields, wholeRounds } from './TurnDurationFields'

/**
 * An Effect Marker's duration in Combat (ADR-0013): when it ends, or none at all. Picked like a Condition's: the start
 * or end of a chosen Combatant's turn after a number of Rounds, the start of its caster's turn unless the DM changes
 * it. Shown only during Combat; the DM can always delete the marker early.
 */
export function MarkerDuration({ marker, combat, dispatch }: { marker: EffectMarkerView; combat: CombatView | null; dispatch: Dispatch }) {
  if (!combat) return null
  // Keyed on the expiry so the fields show the stored duration again after every change.
  return <DurationEditor key={`${marker.id} ${JSON.stringify(marker.expiry ?? null)}`} marker={marker} combat={combat} dispatch={dispatch} />
}

function DurationEditor({ marker, combat, dispatch }: { marker: EffectMarkerView; combat: CombatView; dispatch: Dispatch }) {
  const expiry = marker.expiry
  const owner = expiry && combat.combatants.find((c) => c.id === expiry.combatantId)
  const timed = expiry && !expiry.instantaneous && owner ? expiry : null
  const fallback = combat.combatants.find((c) => c.active)?.id ?? combat.combatants[0]?.id
  const [duration, setDuration] = useState<TurnDuration | null>(
    timed ? { combatantId: timed.combatantId, at: timed.at, rounds: roundsUntil(combat, timed) } : fallback ? { combatantId: fallback, at: 'start', rounds: 10 } : null,
  )
  const ends = !expiry
    ? 'Stays until you delete it.'
    : expiry.instantaneous
      ? 'Instantaneous: cleared when the turn moves on.'
      : `Ends at the ${expiry.at} of ${owner?.name ?? 'a Combatant who left'}'s turn, Round ${expiry.round}.`
  const setDurationOnMarker = (d: TurnDuration | null) => dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { duration: d && wholeRounds(d) } })
  return (
    <div className="field" aria-label="Duration">
      <span>Duration</span>
      <p className="small">{ends}</p>
      {duration && (
        <div className="row wrap condition-duration">
          <span>Ends at the</span>
          <TurnDurationFields value={duration} combat={combat} onChange={setDuration} />
        </div>
      )}
      <div className="row">
        {duration && (
          <button className="small" onClick={() => setDurationOnMarker(duration)}>
            Set duration
          </button>
        )}
        {expiry && (
          <button className="small" onClick={() => setDurationOnMarker(null)}>
            Keep it
          </button>
        )}
      </div>
    </div>
  )
}
