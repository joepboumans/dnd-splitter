// Conditions in the turn order (ADR-0013): chips on each Combatant's row, an editor with the 15 5e conditions as toggles
// plus the Library's Custom Conditions (ADR-0025), free-text tags and an optional duration, and the notice when a
// duration (a Condition's or an Effect Marker's) runs out. Live and undoable.
import { Bell, Pencil, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { customConditionKey, FIVE_E_CONDITIONS, fiveELabel, type CustomCondition } from '../../../core/conditions'
import type { CombatantView, CombatView, ConditionView, TurnDuration } from '../../../core/types'
import type { Dispatch, LibraryResponse } from '../../../shared/api'
import { api } from '../api'
import { TurnDurationFields, wholeRounds } from './TurnDurationFields'

/** "until the start of Goblin 2's turn, Round 3". */
export function endsText(ends: NonNullable<ConditionView['ends']>): string {
  return `until the ${ends.at} of ${ends.combatantName}'s turn, Round ${ends.round}`
}

/** What a Condition chip reads: "Petrified (5)" with its turns left, else just its label. */
export function chipText(k: ConditionView): string {
  return k.turnsLeft === null ? k.label : `${k.label} (${k.turnsLeft})`
}

/** A chip's tooltip: its label, a Custom Condition's description, "(DM only)" for a tag, and its duration. */
function chipTitle(k: ConditionView): string {
  const seen = k.kind === 'tag' ? ' (DM only)' : ''
  const description = k.description ? `: ${k.description}` : ''
  return `${k.label}${seen}${description}${k.ends ? `, ${endsText(k.ends)}` : ''}`
}

const CHIP_CLASS: Record<ConditionView['kind'], string> = { '5e': 'five-e', custom: 'custom', tag: 'tag' }

/**
 * A Combatant's Conditions as chips, each with a × to remove it. The three kinds look different: tags are marked as
 * seen by the DM only, and a Custom Condition's description is in its tooltip.
 */
export function ConditionChips({ combatant: c, dispatch }: { combatant: CombatantView; dispatch: Dispatch }) {
  if (c.conditions.length === 0) return null
  return (
    <ul className="condition-chips" aria-label={`Conditions on ${c.name}`}>
      {c.conditions.map((k) => (
        <li key={k.id} className={`condition-chip ${CHIP_CLASS[k.kind]}`} title={chipTitle(k)}>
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
 * Toggles for the 15 5e conditions, a box for a Custom Condition and a box for a tag. A duration set here goes on each Condition added while it is
 * set: it ends at the start or end of the chosen Combatant's turn, after N Rounds (1: that Combatant's next turn).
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
      <CustomConditionBox combatant={c} dispatch={dispatch} ends={ends} />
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
        <TurnDurationFields value={shown} combat={combat} disabled={!timed} onChange={setDuration} />
      </div>
    </div>
  )
}

/**
 * The Custom Condition box (ADR-0025): typing shows the Library's matching Custom Conditions, and a click on one, or
 * Enter on its exact name, puts it on. A name not in the list is put on and saved to the Library at once, with the
 * description typed beside it. Each suggestion's description can be edited, and its × forgets it; chips already
 * placed stay.
 */
function CustomConditionBox({ combatant: c, dispatch, ends }: { combatant: CombatantView; dispatch: Dispatch; ends: TurnDuration | undefined }) {
  const [saved, setSaved] = useState<CustomCondition[]>([])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [editing, setEditing] = useState<{ name: string; description: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    void api.loadLibrary().then((r) => current && r.ok && setSaved(r.library.customConditions))
    return () => {
      current = false
    }
  }, [])
  const showLibrary = (r: LibraryResponse) => {
    if (r.ok) setSaved(r.library.customConditions)
    setError(r.ok ? null : r.error)
  }

  const key = customConditionKey(name)
  const matching = saved.filter((s) => customConditionKey(s.name).includes(key))
  const known = saved.find((s) => customConditionKey(s.name) === key)
  const has = (n: string) => c.conditions.some((k) => k.kind === 'custom' && customConditionKey(k.name) === customConditionKey(n))

  const put = async (condition: CustomCondition) => {
    const r = await dispatch({ type: 'addCondition', combatantId: c.id, custom: condition, ...(ends ? { ends } : {}) })
    if (!r.ok) return false
    setName('')
    setDescription('')
    return true
  }
  const add = async () => {
    if (!key) return
    if (known) return void put(known)
    const entry: CustomCondition = { name: name.trim(), ...(description.trim() ? { description: description.trim() } : {}) }
    if (await put(entry)) showLibrary(await api.addCustomCondition(entry))
  }
  const saveDescription = async () => {
    if (!editing) return
    showLibrary(await api.updateCustomCondition(editing.name, editing.description))
    setEditing(null)
  }

  return (
    <div className="custom-conditions">
      <div className="row">
        <input
          value={name}
          placeholder="Custom Condition (players see it)"
          aria-label={`New Custom Condition on ${c.name}`}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
        />
        <button className="small" onClick={() => void add()} disabled={!key}>
          Add
        </button>
      </div>
      {key && !known && (
        <input
          value={description}
          placeholder="Description (optional)"
          aria-label="Description of the new Custom Condition"
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
        />
      )}
      {error && <p className="error">{error}</p>}
      {matching.length > 0 && (
        <ul className="custom-condition-suggestions" aria-label="Saved Custom Conditions">
          {matching.map((s) =>
            editing && customConditionKey(editing.name) === customConditionKey(s.name) ? (
              <li key={s.name} className="row">
                <input
                  autoFocus
                  value={editing.description}
                  aria-label={`Description of ${s.name}`}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void saveDescription()
                    if (e.key === 'Escape') setEditing(null)
                  }}
                />
                <button className="small" onClick={() => void saveDescription()}>
                  Save
                </button>
              </li>
            ) : (
              <li key={s.name} className="row">
                <button className="small custom-condition-pick" title={s.description ?? s.name} disabled={has(s.name)} onClick={() => void put(s)}>
                  {s.name}
                </button>
                <button className="chip-remove" aria-label={`Edit the description of ${s.name}`} title="Edit the description" onClick={() => setEditing({ name: s.name, description: s.description ?? '' })}>
                  <Pencil size={10} />
                </button>
                <button className="chip-remove" aria-label={`Forget ${s.name}`} title="Take it off the Library's list; chips already placed stay" onClick={() => void api.deleteCustomCondition(s.name).then(showLibrary)}>
                  <X size={10} />
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  )
}

/** Names the Conditions and Effect Markers that ran out on the last Next turn; it stays until the turn moves on. */
export function EndedNotice({ combat }: { combat: CombatView }) {
  const ended = combat.ended.map((e) => (e.kind === 'condition' ? `${e.label} on ${e.combatantName}` : `${e.label} (Effect Marker removed)`))
  if (ended.length === 0) return null
  return (
    <p className="ended-notice" role="status">
      <Bell size={12} /> Ended: {ended.join(', ')}
    </p>
  )
}
