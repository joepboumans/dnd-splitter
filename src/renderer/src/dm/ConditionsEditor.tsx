// Conditions in the turn order (ADR-0013): chips on each Combatant's row and the notice when a duration (a Condition's or
// an Effect Marker's) runs out. Concentrating (GLOSSARY) sits beside them: its chip and the Concentration notices (saves
// to make, Effect Markers offered for removal). The Conditions box (ConditionsBox.tsx) puts them on. Live and undoable.
import { BellIcon, BrainIcon, ClockIcon, XIcon } from '@phosphor-icons/react'
import { concentrationLabel } from '../../../core/concentration'
import type { CombatantView, CombatView, ConcentrationView, ConditionView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'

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

/** A chip's tooltip: its label, a Custom Condition's description, "(DM only)" for a Tag, and its duration. */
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

/** A Concentrating chip, with a × to end the mark when `onEnd` is given, and a clock to set its duration when `onSetDuration` is. */
export function ConcentratingChip({ mark, name, onEnd, onSetDuration }: { mark: ConcentrationView; name: string; onEnd?: () => void; onSetDuration?: () => void }) {
  return (
    <li className="condition-chip concentrating" title={concentrationTitle(mark)}>
      <BrainIcon size={10} aria-hidden />
      {concentrationText(mark)}
      {onSetDuration && (
        <button className="chip-remove" aria-label={`Set the duration of ${name}'s Concentrating`} title="Set duration, without ending it" onClick={onSetDuration}>
          <ClockIcon size={10} />
        </button>
      )}
      {onEnd && (
        <button className="chip-remove" aria-label={`End Concentrating on ${name}`} onClick={onEnd}>
          <XIcon size={10} />
        </button>
      )}
    </li>
  )
}

/**
 * A Combatant's Concentrating mark and Conditions as chips, each with a × to remove it. The three kinds of Condition
 * look different: Tags are marked as seen by the DM only, and a Custom Condition's description is in its tooltip. In
 * the Conditions box, the Concentrating chip also sets its duration.
 */
export function ConditionChips({ combatant: c, dispatch, onSetConcentrationDuration }: { combatant: CombatantView; dispatch: Dispatch; onSetConcentrationDuration?: () => void }) {
  if (c.conditions.length === 0 && !c.concentrating) return null
  return (
    <ul className="condition-chips" aria-label={`Conditions on ${c.name}`}>
      {c.concentrating && <ConcentratingChip mark={c.concentrating} name={c.name} onEnd={() => dispatch({ type: 'clearConcentration', combatantId: c.id })} onSetDuration={onSetConcentrationDuration} />}
      {c.conditions.map((k) => (
        <li key={k.id} className={`condition-chip ${CHIP_CLASS[k.kind]}`} title={chipTitle(k)}>
          {chipText(k)}
          <button className="chip-remove" aria-label={`Remove ${k.label} from ${c.name}`} onClick={() => dispatch({ type: 'removeCondition', conditionId: k.id })}>
            <XIcon size={10} />
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Names the Conditions and Effect Markers that ran out on the last Next turn; it stays until the turn moves on. */
export function EndedNotice({ combat }: { combat: CombatView }) {
  const ended = combat.ended.map((e) => (e.kind === 'effectMarker' ? `${e.label} (Effect Marker removed)` : `${e.label} on ${e.combatantName}`))
  if (ended.length === 0) return null
  return (
    <p className="ended-notice" role="status">
      <BellIcon size={12} /> Ended: {ended.join(', ')}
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
            <BrainIcon size={12} /> {n.combatantName}: Concentration save, DC {n.dc}
            <button className="small" title="It kept Concentrating" onClick={() => dismiss(n.id)}>
              Kept
            </button>
            <button className="small" title="It stops Concentrating" onClick={() => dispatch({ type: 'loseConcentration', noticeId: n.id })}>
              Lost
            </button>
          </div>
        ) : (
          <div key={n.id} className="ended-notice concentration-notice" role="status">
            <BrainIcon size={12} /> {n.combatantName} stopped concentrating{n.spell ? ` on ${n.spell}` : ''}. Its Effect Markers:
            {n.markers.map((m) => (
              <button key={m.id} className="small" aria-label={`Remove ${m.label}`} onClick={() => dispatch({ type: 'removeEffectMarker', markerId: m.id })}>
                <XIcon size={10} /> {m.label}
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
