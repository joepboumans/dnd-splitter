// Concentrate in the details of a spell on a PC's Character Sheet that has nothing to place, such as Bless (#442).
import { BrainIcon } from '@phosphor-icons/react'
import { withoutRitual, type SheetSpell } from '../../../core/characterSheet'
import { sheetConcentration } from '../../../core/sheetConcentration'
import type { CombatantView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'

/**
 * Marks the PC's Combatant `caster` as Concentrating on `spell`, for the sheet's duration when that is in rounds or minutes;
 * once it is, says so too, and a click then starts the duration again. Nothing for a spell without concentration.
 */
export function ConcentrateButton({ spell, caster, dispatch }: { spell: SheetSpell; caster: CombatantView; dispatch: Dispatch }) {
  const concentration = sheetConcentration(spell.duration)
  if (!concentration) return null
  const { rounds } = concentration
  const name = withoutRitual(spell.name)
  return (
    <>
      {caster.concentrating?.spell === name && (
        <span className="condition-chip concentrating" role="status">
          <BrainIcon size={12} aria-hidden /> Concentrating
        </span>
      )}
      <button
        className="small"
        aria-label={`Concentrate on ${name}`}
        title={`Mark ${caster.name} as Concentrating on ${name}${rounds ? `, for ${rounds} ${rounds === 1 ? 'Round' : 'Rounds'}` : ''}. This replaces any mark it has.`}
        onClick={() => dispatch({ type: 'setConcentration', combatantId: caster.id, spell: name, ...(rounds ? { ends: { combatantId: caster.id, at: 'start', rounds } } : {}) })}
      >
        <BrainIcon size={12} aria-hidden /> Concentrate
      </button>
    </>
  )
}
