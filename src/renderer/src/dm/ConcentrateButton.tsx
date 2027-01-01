// Concentrate in the details of a spell on a PC's Character Sheet that has nothing to place, such as Bless (#442).
import { BrainIcon } from '@phosphor-icons/react'
import { concentrationOfSpell } from '../../../core/areaEffects'
import type { PcSpell } from '../../../core/pcSpells'
import type { CombatantView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'

/**
 * Marks the PC's Combatant `caster` as Concentrating on `spell`, for the duration the PC has it when that is in rounds or minutes;
 * once it is, says so too, and a click then starts the duration again. Nothing for a spell that takes the PC no concentration.
 */
export function ConcentrateButton({ spell: { name, details }, caster, dispatch }: { spell: PcSpell; caster: CombatantView; dispatch: Dispatch }) {
  const concentration = concentrationOfSpell(details)
  if (!concentration) return null
  const { rounds } = concentration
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
