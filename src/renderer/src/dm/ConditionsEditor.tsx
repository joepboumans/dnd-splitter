// Conditions in the turn order (ADR-0013): chips on each Combatant's row, an editor with the 15 5e conditions as toggles
// plus free-text tags and an optional duration, and the notice when a duration (a Condition's or an Effect Marker's)
// runs out. Concentrating (GLOSSARY) sits beside them: its chip, its control in the editor, and the Concentration
// notices (saves to make, Effect Markers offered for removal). Live and undoable.
import { Bell, Brain, X } from 'lucide-react'
import { useState } from 'react'
import { FIVE_E_CONDITIONS, fiveELabel } from '../../../core/conditions'
import type { CombatantView, CombatView, ConcentrationView, ConditionView, TurnDuration } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { TurnDurationFields, wholeRounds } from './TurnDurationFields'

/** "until the start of Goblin 2's turn, Round 3". */
export function endsText(ends: NonNullable<ConditionView['ends']>): string {
  return `until the ${ends.at} of ${ends.combatantName}'s turn, Round ${ends.round}`
}

/** What a Condition chip reads: "Petrified (5)" with its turns left, else just its label. */
export function chipText(k: ConditionView): string {
  return k.turnsLeft === null ? k.label : `${k.label} (${k.turnsLeft})`
}

/** "Concentrating: Hold Person (3)": the spell if named, and its turns left like a Condition's. */
export function concentrationText(k: ConcentrationView): string {
  const label = k.spell ? `Concentrating: ${k.spell}` : 'Concentrating'
  return k.turnsLeft === null ? label : `${label} (${k.turnsLeft})`
}

/** Its tooltip: what players see, and when it ends. */
export function concentrationTitle(k: ConcentrationView): string {
  return `${k.spell ? `Concentrating on ${k.spell}` : 'Concentrating'}${k.ends ? `, ${endsText(k.ends)}` : ''} (players see only a symbol)`
}

/**
 * A Combatant's Concentrating mark and Conditions as chips, each with a × to remove it. Tags are marked as seen by the
 * DM only.
 */
export function ConditionChips({ combatant: c, dispatch }: { combatant: CombatantView; dispatch: Dispatch }) {
  if (c.conditions.length === 0 && !c.concentrating) return null
  return (
    <ul className="condition-chips" aria-label={`Conditions on ${c.name}`}>
      {c.concentrating && (
        <li className="condition-chip concentrating" title={concentrationTitle(c.concentrating)}>
          <Brain size={10} aria-hidden />
          {concentrationText(c.concentrating)}
          <button className="chip-remove" aria-label={`End Concentrating on ${c.name}`} onClick={() => dispatch({ type: 'clearConcentration', combatantId: c.id })}>
            <X size={10} />
          </button>
        </li>
      )}
      {c.conditions.map((k) => (
        <li key={k.id} className={`condition-chip ${k.kind === 'tag' ? 'tag' : 'five-e'}`} title={`${k.label}${k.kind === 'tag' ? ' (DM only)' : ''}${k.ends ? `, ${endsText(k.ends)}` : ''}`}>
          {chipText(k)}
          <button className="chip-remove" aria-label={`Remove ${k.label} from ${c.name}`} onClick={() => dispatch({ type: 'removeCondition', conditionId: k.id })}>
            <X size={10} />
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Toggles for the 15 5e conditions, a box for a tag and the Concentrating control. A duration set here goes on each
 * Condition or Concentrating mark added while it is set: it ends at the start or end of the chosen Combatant's turn, after N Rounds (1: that Combatant's next turn).
 */
export function ConditionEditor({ combatant: c, combat, dispatch }: { combatant: CombatantView; combat: CombatView; dispatch: Dispatch }) {
  const [tag, setTag] = useState('')
  const [timed, setTimed] = useState(false)
  const [duration, setDuration] = useState<TurnDuration>({ combatantId: c.id, at: 'end', rounds: 1 })
  const shown = combat.combatants.some((x) => x.id === duration.combatantId) ? duration : { ...duration, combatantId: c.id }
  const ends: TurnDuration | undefined = timed ? wholeRounds(shown) : undefined
  const addTag = () => {
    if (!tag.trim()) return
    void dispatch({ type: 'addCondition', combatantId: c.id, tag, ...(ends ? { ends } : {}) }).then((r) => r.ok && setTag(''))
  }
  const [spell, setSpell] = useState('')
  const concentrate = () => void dispatch({ type: 'setConcentration', combatantId: c.id, ...(spell.trim() ? { spell } : {}), ...(ends ? { ends } : {}) }).then((r) => r.ok && setSpell(''))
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
      <div className="row">
        <input
          value={spell}
          placeholder="Concentration spell (optional)"
          aria-label={`Concentration spell of ${c.name}`}
          onChange={(e) => setSpell(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && concentrate()}
        />
        <button className="small" onClick={concentrate} title={c.concentrating ? 'Replaces its Concentrating mark, which ends it' : 'Mark it Concentrating; players see only a symbol'}>
          <Brain size={12} /> Concentrate
        </button>
      </div>
      <div className="row wrap condition-duration">
        <label className="check">
          <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} aria-label="Ends after a duration" />
          Ends at the
        </label>
        <TurnDurationFields value={shown} combat={combat} disabled={!timed} onChange={setDuration} />
      </div>
    </div>
  )
}

/** Names the Conditions and Effect Markers that ran out on the last Next turn; it stays until the turn moves on. */
export function EndedNotice({ combat }: { combat: CombatView }) {
  const ended = combat.ended.map((e) => (e.kind === 'effectMarker' ? `${e.label} (Effect Marker removed)` : `${e.label} on ${e.combatantName}`))
  if (ended.length === 0) return null
  return (
    <p className="ended-notice" role="status">
      <Bell size={12} /> Ended: {ended.join(', ')}
    </p>
  )
}

/**
 * The Concentration notices (DM only): a save to make after damage, with Kept and Lost, and once a mark ended, the
 * Effect Markers that Combatant cast, each with Remove. Nothing is removed by itself.
 */
export function ConcentrationNotices({ combat, dispatch }: { combat: CombatView; dispatch: Dispatch }) {
  if (combat.concentrationNotices.length === 0) return null
  const dismiss = (noticeId: string) => dispatch({ type: 'dismissConcentrationNotice', noticeId })
  return (
    <>
      {combat.concentrationNotices.map((n) =>
        n.kind === 'save' ? (
          <div key={n.id} className="ended-notice concentration-notice" role="status">
            <Brain size={12} /> {n.combatantName}: Concentration save, DC {n.dc}
            <button className="small" title="It kept Concentrating" onClick={() => dismiss(n.id)}>
              Kept
            </button>
            <button className="small" title="It stops Concentrating" onClick={() => dispatch({ type: 'loseConcentration', noticeId: n.id })}>
              Lost
            </button>
          </div>
        ) : (
          <div key={n.id} className="ended-notice concentration-notice" role="status">
            <Brain size={12} /> {n.combatantName} stopped concentrating{n.spell ? ` on ${n.spell}` : ''}. Its Effect Markers:
            {n.markers.map((m) => (
              <button key={m.id} className="small" aria-label={`Remove ${m.label}`} onClick={() => dispatch({ type: 'removeEffectMarker', markerId: m.id })}>
                <X size={10} /> {m.label}
              </button>
            ))}
            <button className="small" aria-label="Keep them" title="Keep these Effect Markers" onClick={() => dismiss(n.id)}>
              Keep
            </button>
          </div>
        ),
      )}
    </>
  )
}
