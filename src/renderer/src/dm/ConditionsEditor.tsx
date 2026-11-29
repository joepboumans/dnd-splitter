// Conditions in the turn order (ADR-0013): chips on each Combatant's row, an editor with the 15 5e conditions as toggles
// plus the Library's Custom Conditions (ADR-0025), free-text tags and an optional duration, and the notice when a
// duration (a Condition's or an Effect Marker's) runs out. Concentrating (GLOSSARY) sits beside them: its chip, its
// control in the editor, and the Concentration notices (saves to make, Effect Markers offered for removal). Live and
// undoable.
import { Bell, Brain, ImageOff, Pencil, X } from 'lucide-react'
import { useEffect, useState, type KeyboardEvent } from 'react'
import { concentrationLabel } from '../../../core/concentration'
import { customConditionKey, FIVE_E_CONDITIONS, fiveELabel, type ConditionIconTarget, type CustomCondition, type FiveECondition } from '../../../core/conditions'
import type { CombatantView, CombatView, ConcentrationView, ConditionView, TurnDuration } from '../../../core/types'
import type { Dispatch, LibraryResponse } from '../../../shared/api'
import { api } from '../api'
import { BUILT_IN_ICON_BOX, BUILT_IN_ICONS, customLetters } from '../render/conditionIcons'
import { customConditionOnEnter, matchingCustomConditions, moveHighlight } from './customConditionBox'
import { prepareConditionIcon } from './tokenImage'
import { TurnDurationFields, wholeRounds } from './TurnDurationFields'
import { useConditionIconUrl } from './useTokenImageUrl'

/** "until the start of Goblin 2's turn, Round 3". */
export function endsText(ends: NonNullable<ConditionView['ends']>): string {
  return `until the ${ends.at} of ${ends.combatantName}'s turn, Round ${ends.round}`
}

/** A chip's label with its turns left, "Petrified (5)", else just the label. */
function withTurnsLeft(label: string, turnsLeft: number | null): string {
  return turnsLeft === null ? label : `${label} (${turnsLeft})`
}

/** What a Condition chip reads: "Petrified (5)" with its turns left, else just its label. */
export function chipText(k: ConditionView): string {
  return withTurnsLeft(k.label, k.turnsLeft)
}

/** A chip's tooltip: its label, a Custom Condition's description, "(DM only)" for a tag, and its duration. */
function chipTitle(k: ConditionView): string {
  const seen = k.kind === 'tag' ? ' (DM only)' : ''
  const description = k.description ? `: ${k.description}` : ''
  return `${k.label}${seen}${description}${k.ends ? `, ${endsText(k.ends)}` : ''}`
}

/** The class that gives each kind of Condition chip its look. */
export const CHIP_CLASS: Record<ConditionView['kind'], string> = { '5e': 'five-e', custom: 'custom', tag: 'tag' }

/** "Concentrating: Hold Person (3)": the spell if named, and its turns left like a Condition's. */
function concentrationText(k: ConcentrationView): string {
  return withTurnsLeft(concentrationLabel(k), k.turnsLeft)
}

/** Its tooltip: what players see, and when it ends. */
function concentrationTitle(k: ConcentrationView): string {
  return `${k.spell ? `Concentrating on ${k.spell}` : 'Concentrating'}${k.ends ? `, ${endsText(k.ends)}` : ''} (players see only a symbol)`
}

/** A Concentrating chip, with a × to end the mark when `onEnd` is given. */
export function ConcentratingChip({ mark, name, onEnd }: { mark: ConcentrationView; name: string; onEnd?: () => void }) {
  return (
    <li className="condition-chip concentrating" title={concentrationTitle(mark)}>
      <Brain size={10} aria-hidden />
      {concentrationText(mark)}
      {onEnd && (
        <button className="chip-remove" aria-label={`End Concentrating on ${name}`} onClick={onEnd}>
          <X size={10} />
        </button>
      )}
    </li>
  )
}

/**
 * A Combatant's Concentrating mark and Conditions as chips, each with a × to remove it. The three kinds of Condition
 * look different: tags are marked as seen by the DM only, and a Custom Condition's description is in its tooltip.
 */
export function ConditionChips({ combatant: c, dispatch }: { combatant: CombatantView; dispatch: Dispatch }) {
  if (c.conditions.length === 0 && !c.concentrating) return null
  return (
    <ul className="condition-chips" aria-label={`Conditions on ${c.name}`}>
      {c.concentrating && <ConcentratingChip mark={c.concentrating} name={c.name} onEnd={() => dispatch({ type: 'clearConcentration', combatantId: c.id })} />}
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
 * Toggles for the 15 5e conditions, a box for a Custom Condition, a box for a tag and the Concentrating control. A
 * duration set here goes on each Condition or Concentrating mark added while it is set: it ends at the start or end of
 * the chosen Combatant's turn, after N Rounds (1: that Combatant's next turn). Set duration gives an existing
 * Concentrating mark that duration, or takes its duration off, without ending it.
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
      <CustomConditionBox combatant={c} dispatch={dispatch} ends={ends} />
      <FiveEIcons />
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
        {c.concentrating && (
          <button
            className="small"
            aria-label={`Set the duration of ${c.name}'s Concentrating`}
            title={ends ? 'Give its Concentrating mark the duration below, without ending it' : 'Take the duration off its Concentrating mark, without ending it'}
            onClick={() => void dispatch({ type: 'setConcentrationDuration', combatantId: c.id, ends: ends ?? null })}
          >
            Set duration
          </button>
        )}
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
 * The Custom Condition box (ADR-0025): typing shows the Library's matching Custom Conditions, and a click on one puts
 * it on; Up and Down highlight one, and Enter puts on the highlighted one, else the one of exactly the typed name. A name not in the list is put on and saved to the Library at once, with the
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

  const [highlight, setHighlight] = useState<number | null>(null)
  const key = customConditionKey(name)
  const matching = matchingCustomConditions(name, saved)
  const known = saved.find((s) => customConditionKey(s.name) === key)
  const has = (n: string) => c.conditions.some((k) => k.kind === 'custom' && customConditionKey(k.name) === customConditionKey(n))

  const put = async (condition: CustomCondition) => {
    const r = await dispatch({ type: 'addCondition', combatantId: c.id, custom: condition, ...(ends ? { ends } : {}) })
    setError(r.ok ? null : r.error)
    if (!r.ok) return false
    setName('')
    setDescription('')
    setHighlight(null)
    return true
  }
  const add = async () => {
    const pick = customConditionOnEnter(name, matching, highlight)
    if (!pick) return
    if ('saved' in pick) return void put(pick.saved)
    const entry: CustomCondition = { name: pick.typed, ...(description.trim() ? { description: description.trim() } : {}) }
    if (await put(entry)) showLibrary(await api.addCustomCondition(entry))
  }
  /** Up and Down move the highlight through the suggestions, Enter adds; the keys stay in the box. */
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') void add()
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      setHighlight(moveHighlight(highlight, e.key === 'ArrowDown' ? 1 : -1, matching.length))
    }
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
          onChange={(e) => {
            setName(e.target.value)
            setHighlight(null)
            setError(null)
          }}
          onKeyDown={onKey}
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
          {matching.map((s, i) =>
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
                <button
                  className={`small custom-condition-pick${i === highlight ? ' highlighted' : ''}`}
                  aria-current={i === highlight ? 'true' : undefined}
                  title={s.description ?? s.name}
                  disabled={has(s.name)}
                  onClick={() => void put(s)}
                >
                  {s.name}
                </button>
                <button className="chip-remove" aria-label={`Edit the description of ${s.name}`} title="Edit the description" onClick={() => setEditing({ name: s.name, description: s.description ?? '' })}>
                  <Pencil size={10} />
                </button>
                <IconPreview target={{ kind: 'custom', name: s.name }} icon={s.icon} />
                <button className="small" aria-label={`Icon for ${s.name}`} title="Upload a PNG, WebP or JPEG as its Condition Icon" onClick={() => void uploadIcon({ kind: 'custom', name: s.name }).then((r) => r && showLibrary(r))}>
                  Icon…
                </button>
                {s.icon && (
                  <button className="chip-remove" aria-label={`Remove the icon of ${s.name}`} title="Show its two letters again" onClick={() => void api.setConditionIcon({ kind: 'custom', name: s.name }, null).then(showLibrary)}>
                    <ImageOff size={10} />
                  </button>
                )}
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

/**
 * Lets the DM pick a PNG, WebP or JPEG, crops it to a centred square and shrinks it to 128 px WebP, then stores it in
 * the Library as `target`'s Condition Icon (ADR-0032). Null when the pick was cancelled.
 */
async function uploadIcon(target: ConditionIconTarget): Promise<LibraryResponse | null> {
  const picked = await api.pickConditionIcon()
  if (!picked.ok) return picked
  if (!picked.bytes) return null
  try {
    return await api.setConditionIcon(target, await prepareConditionIcon(picked.bytes))
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

/** A Condition Icon as the editor shows it: the uploaded image, the built-in symbol, or a Custom Condition's two letters. */
function IconPreview({ target, icon }: { target: ConditionIconTarget; icon: string | undefined }) {
  const url = useConditionIconUrl(icon)
  if (icon) return url ? <img className="condition-icon-preview" src={url} alt="" /> : <span className="condition-icon-preview" />
  if (target.kind === '5e') {
    return (
      <svg className="condition-icon-preview" viewBox={`0 0 ${BUILT_IN_ICON_BOX} ${BUILT_IN_ICON_BOX}`} aria-hidden>
        <path fill="currentColor" d={BUILT_IN_ICONS[target.condition].path} />
      </svg>
    )
  }
  return (
    <span className="condition-icon-preview letters" aria-hidden>
      {customLetters(target.name)}
    </span>
  )
}

/**
 * The 5e conditions' Condition Icons (ADR-0032), folded away: each with "Icon…" to upload one in place of the
 * built-in symbol, and, once replaced, "Back to built-in". Kept in the Library, for every Project.
 */
function FiveEIcons() {
  const [open, setOpen] = useState(false)
  const [icons, setIcons] = useState<Partial<Record<FiveECondition, string>>>({})
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    let current = true
    void api.loadLibrary().then((r) => current && r.ok && setIcons(r.library.fiveEIcons))
    return () => {
      current = false
    }
  }, [open])
  const show = (r: LibraryResponse | null) => {
    if (!r) return
    if (r.ok) setIcons(r.library.fiveEIcons)
    setError(r.ok ? null : r.error)
  }
  return (
    <details className="five-e-icons" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Condition Icons</summary>
      {error && <p className="error">{error}</p>}
      {open && (
        <ul aria-label="5e Condition Icons">
          {FIVE_E_CONDITIONS.map((id) => (
            <li key={id} className="row">
              <IconPreview target={{ kind: '5e', condition: id }} icon={icons[id]} />
              <span>{fiveELabel(id)}</span>
              <button className="small" aria-label={`Icon for ${fiveELabel(id)}`} title="Upload a PNG, WebP or JPEG in place of the built-in icon" onClick={() => void uploadIcon({ kind: '5e', condition: id }).then(show)}>
                Icon…
              </button>
              {icons[id] && (
                <button className="small" aria-label={`Back to built-in for ${fiveELabel(id)}`} onClick={() => void api.setConditionIcon({ kind: '5e', condition: id }, null).then(show)}>
                  Back to built-in
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </details>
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
