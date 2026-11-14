// Conditions in the turn order (ADR-0013): chips on each Combatant's row, an editor with the 15 5e conditions as toggles
// plus free-text tags and an optional duration, and the notice when a duration runs out. Live and undoable.
import { Bell, X } from 'lucide-react'
import { useState } from 'react'
import { FIVE_E_CONDITIONS, fiveELabel } from '../../../core/conditions'
import type { CombatantView, CombatView, ConditionDuration, ConditionView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'

/** "until the start of Goblin 2's turn, Round 3". */
function endsText(ends: NonNullable<ConditionView['ends']>): string {
  return `until the ${ends.at} of ${ends.combatantName}'s turn, Round ${ends.round}`
}

/** A Combatant's Conditions as chips, each with a × to remove it. Tags are marked as seen by the DM only. */
export function ConditionChips({ combatant: c, dispatch }: { combatant: CombatantView; dispatch: Dispatch }) {
  if (c.conditions.length === 0) return null
  return (
    <ul className="condition-chips" aria-label={`Conditions on ${c.name}`}>
      {c.conditions.map((k) => (
        <li key={k.id} className={`condition-chip ${k.kind === 'tag' ? 'tag' : 'five-e'}`} title={`${k.label}${k.kind === 'tag' ? ' (DM only)' : ''}${k.ends ? `, ${endsText(k.ends)}` : ''}`}>
          {k.label}
          {k.ends && <span className="condition-ends"> · {k.ends.at === 'start' ? '▸' : '◂'}{k.ends.combatantName} R{k.ends.round}</span>}
          <button className="chip-remove" aria-label={`Remove ${k.label} from ${c.name}`} onClick={() => dispatch({ type: 'removeCondition', conditionId: k.id })}>
            <X size={10} />
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Toggles for the 15 5e conditions and a box for a tag. A duration set here goes on each Condition added while it is
 * set: it ends at the start or end of the chosen Combatant's turn, after N Rounds (1: that Combatant's next turn).
 */
export function ConditionEditor({ combatant: c, combat, dispatch }: { combatant: CombatantView; combat: CombatView; dispatch: Dispatch }) {
  const [tag, setTag] = useState('')
  const [timed, setTimed] = useState(false)
  const [until, setUntil] = useState(c.id)
  const [at, setAt] = useState<'start' | 'end'>('end')
  const [rounds, setRounds] = useState(1)
  const target = combat.combatants.some((x) => x.id === until) ? until : c.id
  const ends: ConditionDuration | undefined = timed ? { combatantId: target, at, rounds: Math.max(1, Math.round(rounds) || 1) } : undefined
  const addTag = () => {
    if (!tag.trim()) return
    void dispatch({ type: 'addCondition', combatantId: c.id, tag, ...(ends ? { ends } : {}) }).then((r) => r.ok && setTag(''))
  }
  return (
    <div className="condition-editor" aria-label={`Condition editor for ${c.name}`}>
      <div className="condition-toggles">
        {FIVE_E_CONDITIONS.map((id) => {
          const on = c.conditions.find((k) => k.kind === '5e' && k.name === id)
          return (
            <button
              key={id}
              className={`small condition-toggle${on ? ' on' : ''}`}
              aria-pressed={!!on}
              onClick={() => dispatch(on ? { type: 'removeCondition', conditionId: on.id } : { type: 'addCondition', combatantId: c.id, condition: id, ...(ends ? { ends } : {}) })}
            >
              {fiveELabel(id)}
            </button>
          )
        })}
      </div>
      <div className="row">
        <input value={tag} placeholder="Tag (DM only)" aria-label={`New tag on ${c.name}`} onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTag()} />
        <button className="small" onClick={addTag} disabled={!tag.trim()}>
          Add tag
        </button>
      </div>
      <div className="row wrap condition-duration">
        <label className="check">
          <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} aria-label="Ends after a duration" />
          Ends at the
        </label>
        <select value={at} disabled={!timed} aria-label="Start or end of the turn" onChange={(e) => setAt(e.target.value as 'start' | 'end')}>
          <option value="start">start</option>
          <option value="end">end</option>
        </select>
        <span>of</span>
        <select value={target} disabled={!timed} aria-label="Whose turn" onChange={(e) => setUntil(e.target.value)}>
          {combat.combatants.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <span>'s turn after</span>
        <input className="rounds" type="number" min={1} value={rounds} disabled={!timed} aria-label="Rounds" onChange={(e) => setRounds(Number(e.target.value))} />
        <span>Round{rounds === 1 ? '' : 's'}</span>
      </div>
    </div>
  )
}

/** Names the Conditions and Effect Markers that ran out on the last Next turn; it stays until the turn moves on. */
export function ConditionNotice({ combat }: { combat: CombatView }) {
  const ended = [...combat.endedConditions.map((e) => `${e.label} on ${e.combatantName}`), ...combat.endedEffectMarkers.map((label) => `${label} (Effect Marker removed)`)]
  if (ended.length === 0) return null
  return (
    <p className="condition-notice" role="status">
      <Bell size={12} /> Ended: {ended.join(', ')}
    </p>
  )
}
