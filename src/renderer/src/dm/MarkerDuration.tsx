import type { CombatView, EffectMarkerView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { NumberField } from './fields'

/**
 * An Effect Marker's duration in Combat (ADR-0013): when it ends, how many Rounds from now, or none at all. Shown only
 * during Combat; the DM can always delete the marker early.
 */
export function MarkerDuration({ marker, combat, dispatch }: { marker: EffectMarkerView; combat: CombatView | null; dispatch: Dispatch }) {
  if (!combat) return null
  const expiry = marker.expiry
  const owner = expiry && combat.combatants.find((c) => c.id === expiry.combatantId)
  const setRounds = (rounds: number) =>
    dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { duration: { rounds, ...(owner?.tokenId ? { tokenId: owner.tokenId } : {}) } } })
  const ends = !expiry
    ? 'Stays until you delete it.'
    : expiry.instantaneous
      ? 'Instantaneous: cleared when the turn moves on.'
      : `Ends at the ${expiry.at} of ${owner?.name ?? 'a Combatant who left'}'s turn, Round ${expiry.round}.`
  return (
    <div className="field" aria-label="Duration">
      <span>Duration</span>
      <p className="small">{ends}</p>
      <div className="row">
        <NumberField label="Rounds from now" value={expiry && !expiry.instantaneous ? Math.max(1, expiry.round - combat.round) : 10} step={1} min={1} onCommit={(r) => r >= 1 && setRounds(Math.round(r))} />
        {expiry && (
          <button className="small" onClick={() => dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { duration: null } })}>
            Keep it
          </button>
        )}
      </div>
    </div>
  )
}
