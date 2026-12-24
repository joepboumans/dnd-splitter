// The spells in one part of a PC's Combat options (#436): a line of small buttons for each level, and what the sheet says of
// the one the DM opened under its line.
import { useContext, useEffect, useId, useMemo, useRef, type ReactNode } from 'react'
import { areaEffectOfSpell, spellCatalogue } from '../../../core/areaEffects'
import type { SheetSpell } from '../../../core/characterSheet'
import type { CombatOptionsPart, SpellOption } from '../../../core/combatOptions'
import { matchingSpell } from '../../../core/sheetSpellMatch'
import { OptionChargesList, type OnSpend } from './Charges'
import { BLANK, levelLabel, ordinal } from './characterSheetParts'
import { LibrarySpellsContext, PlaceSheetSpellContext } from './placeEffect'
import { PlaceButton } from './StatBlockView'

export const levelTitle = (level: number | null) => (level === null ? 'Spells of an unknown level' : level === 0 ? 'Cantrips' : `${ordinal(level)} level spells`)

/**
 * A spell's place in its part: its level, its key and which of that key it is, since one sheet may give a spell twice. It
 * stays the same when a tick adds another spell before it.
 */
function placeOf(spells: SpellOption[], i: number): string {
  const { level, key, name } = spells[i]
  return JSON.stringify([level, key ?? name, spells.slice(0, i).filter((s) => (s.key ?? s.name) === (key ?? name)).length])
}

/**
 * `open` is the open spell's place in this part, see {@link placeOf}. `concentrate` draws the Concentrate button of a spell
 * without a Place button, while the PC is in Combat.
 */
export function CombatSpells({ pcId, levels, open, onToggle, onSpend, concentrate }: { pcId: string; levels: CombatOptionsPart['spells']; open: string | null; onToggle: (place: string) => void; onSpend: OnSpend; concentrate?: (spell: SpellOption) => ReactNode }) {
  const detailsId = useId()
  const librarySpells = useContext(LibrarySpellsContext)
  const catalogue = useMemo(() => spellCatalogue(librarySpells), [librarySpells])
  const placeSpell = useContext(PlaceSheetSpellContext)?.place
  /** The Place button of a spell that is a Spell, cast by this PC. */
  const placeButton = (sheetSpell: SpellOption, text?: string) => {
    const spell = placeSpell && matchingSpell(sheetSpell, catalogue)
    return spell && <PlaceButton effect={areaEffectOfSpell(spell)} how="It follows the mouse; turn a cone or line once it is placed." onPlace={() => placeSpell(spell, pcId)} text={text} />
  }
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
        {opened && <SpellDetails spell={opened} id={detailsId} action={placeButton(opened, 'Place') ?? concentrate?.(opened)} />}
      </div>
    )
  })
}

function SpellButton({ spell, open, detailsId, onToggle }: { spell: SpellOption; open: boolean; detailsId: string; onToggle: () => void }) {
  return (
    <button className={`small${open ? ' active' : ''}`} aria-expanded={open} aria-controls={open ? detailsId : undefined} onClick={onToggle}>
      {spell.name}
    </button>
  )
}

/** In the sheet's words, with `action` beside its name; scrolled into view when it opens at the lower edge. */
function SpellDetails({ spell, id, action }: { spell: SheetSpell; id: string; action: ReactNode }) {
  const details = useRef<HTMLDivElement>(null)
  useEffect(() => details.current?.scrollIntoView({ block: 'nearest' }), [spell.name])
  const lines: [string, string | null][] = [
    ['Casting time', spell.time],
    ['Range', spell.range],
    ['Save', spell.save],
    ['Duration', spell.duration],
  ]
  return (
    <div ref={details} id={id} className="co-spell-details" role="group" aria-label={spell.name}>
      <div className="co-spell-head">
        <strong>{spell.name}</strong>
        {action}
      </div>
      <dl>
        {lines.map(([label, value]) => (
          <div key={label} className="sb-line">
            <dt>{label}</dt>
            <dd>{value ?? BLANK}</dd>
          </div>
        ))}
      </dl>
      {spell.description && <p className="sb-notes">{spell.description}</p>}
    </div>
  )
}
