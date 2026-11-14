// A duration that ends at the start or end of a chosen Combatant's turn after a number of Rounds (ADR-0013): the
// fields shared by Conditions and Effect Markers.
import type { CombatView, TurnDuration } from '../../../core/types'

/** "[start|end] of [Combatant]'s turn after [N] Rounds"; the caller puts "Ends at the" before it. */
export function TurnDurationFields({
  value,
  combat,
  disabled = false,
  onChange,
}: {
  value: TurnDuration
  combat: CombatView
  disabled?: boolean
  onChange: (value: TurnDuration) => void
}) {
  return (
    <>
      <select value={value.at} disabled={disabled} aria-label="Start or end of the turn" onChange={(e) => onChange({ ...value, at: e.target.value as TurnDuration['at'] })}>
        <option value="start">start</option>
        <option value="end">end</option>
      </select>
      <span>of</span>
      <select value={value.combatantId} disabled={disabled} aria-label="Whose turn" onChange={(e) => onChange({ ...value, combatantId: e.target.value })}>
        {combat.combatants.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <span>'s turn after</span>
      <input className="rounds" type="number" min={1} value={value.rounds} disabled={disabled} aria-label="Rounds" onChange={(e) => onChange({ ...value, rounds: Number(e.target.value) })} />
      <span>Round{value.rounds === 1 ? '' : 's'}</span>
    </>
  )
}

/** A duration as the Session takes it: a whole number of Rounds, 1 or more. */
export function wholeRounds(value: TurnDuration): TurnDuration {
  return { ...value, rounds: Math.max(1, Math.round(value.rounds) || 1) }
}

/**
 * How many Rounds from now a turn boundary is (1: that Combatant's next turn), read back from the turn order as
 * `boundaryAfter` counts it.
 */
export function roundsUntil(combat: CombatView, ends: { combatantId: string; round: number }): number {
  const active = combat.combatants.findIndex((c) => c.active)
  const target = combat.combatants.findIndex((c) => c.id === ends.combatantId)
  const first = target > active ? combat.round : combat.round + 1
  return Math.max(1, ends.round - first + 1)
}
