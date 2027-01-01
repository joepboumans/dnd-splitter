// The spells in one part of a PC's Combat options (#436): a line of small buttons for each level, and the one the DM opened under
// its line, as the PC casts it.
import { useContext, useId, type ReactNode } from 'react'
import { areaEffectOfSpell } from '../../../core/areaEffects'
import type { CombatOptionsPart, SpellOption } from '../../../core/combatOptions'
import { OptionChargesList, type OnSpend } from './Charges'
import { levelLabel, levelTitle } from './characterSheetParts'
import { PcSpellDetails } from './PcSpellDetails'
import { PlaceSheetSpellContext } from './placeEffect'
import { PlaceButton } from './StatBlockView'

/**
 * A spell's place in its part: its level, its key and which of that key it is, since one sheet may give a spell twice. It
 * stays the same when a tick adds another spell before it.
 */
export function placeOf(spells: SpellOption[], i: number): string {
  const { details, key, name } = spells[i]
  return JSON.stringify([details.level, key ?? name, spells.slice(0, i).filter((s) => (s.key ?? s.name) === (key ?? name)).length])
}

/**
 * `open` is the open spell's place in this part, see {@link placeOf}. `concentrate` draws the Concentrate button of a spell
 * without a Place button, while the PC is in Combat.
 */
export function CombatSpells({ pcId, levels, open, onToggle, onSpend, concentrate }: { pcId: string; levels: CombatOptionsPart['spells']; open: string | null; onToggle: (place: string) => void; onSpend: OnSpend; concentrate?: (spell: SpellOption) => ReactNode }) {
  const detailsId = useId()
  const placeSpell = useContext(PlaceSheetSpellContext)?.place
  /** The Place button of a spell that is a Spell with an area, cast by this PC. */
  const placeButton = ({ toPlace }: SpellOption, text?: string) =>
    placeSpell && toPlace && <PlaceButton effect={areaEffectOfSpell(toPlace)} how="It follows the mouse; turn a cone or line once it is placed." onPlace={() => placeSpell(toPlace, pcId)} text={text} />
  return levels.map(({ level, spells }) => {
    const opened = spells.find((_, i) => open === placeOf(spells, i))
    return (
      <div key={level} className="co-spells" role="group" aria-label={levelTitle(level)}>
        <span className="muted">{levelLabel(level)}</span>
        <ul>
          {spells.map((spell, i) => (
            <li key={i}>
              <span className="co-spell">
                <SpellButton spell={spell} open={spell === opened} detailsId={detailsId} onToggle={() => onToggle(placeOf(spells, i))} />
                {placeButton(spell)}
              </span>
              <OptionChargesList charges={spell.charges} onSpend={onSpend} />
            </li>
          ))}
        </ul>
        {opened && <PcSpellDetails spell={opened} id={detailsId} action={placeButton(opened, 'Place') ?? concentrate?.(opened)} onEsc={() => onToggle(open!)} />}
      </div>
    )
  })
}

function SpellButton({ spell, open, detailsId, onToggle }: { spell: SpellOption; open: boolean; detailsId: string; onToggle: () => void }) {
  return (
    <button className={`small${open ? ' active' : ''}`} aria-expanded={open} aria-controls={open ? detailsId : undefined} onClick={onToggle}>
      {spell.listed}
    </button>
  )
}
