// A PC's Combat options (#413) as the DM reads them: spell slots, then a part each for what its turn allows.
import { useContext, useState } from 'react'
import type { CharacterSheet } from '../../../core/characterSheet'
import { combatOptions, type CombatOptions } from '../../../core/combatOptions'
import type { SheetTracking } from '../../../core/sheetTracking'
import { ChargesLines, ordinal, Section } from './characterSheetParts'
import { CombatSpells } from './CombatSpells'
import { usePopoverEscape } from './dialogs'
import { PlaceSheetSpellContext } from './placeEffect'

/**
 * Nothing when the sheet gives the PC nothing to do in a fight. `label` names it to screen readers: the Detail window and the
 * Turn box can show one PC at once, each with its own open spell.
 */
export function CombatOptionsView({ pcId, pcName, sheet, tracking, label = `Combat options of ${pcName}` }: { pcId: string; pcName: string; sheet: CharacterSheet; tracking?: SheetTracking; label?: string }) {
  const options = combatOptions(sheet, tracking)
  if (!options) return null
  // Keyed by the import, so another PC or a Re-import starts with no spell open.
  return <Options key={`${pcName} ${sheet.importedAt}`} pcId={pcId} label={label} options={options} />
}

function Options({ pcId, label, options }: { pcId: string; label: string; options: CombatOptions }) {
  const { slots, parts, needsReimport, untimedSpells } = options
  // One at a time, by its part and its place there.
  const [open, setOpen] = useState<{ title: string; place: string } | null>(null)
  const placing = useContext(PlaceSheetSpellContext)?.placing ?? false
  // While placing, Esc cancels that first and leaves the spell's details to read.
  usePopoverEscape(() => setOpen(null), open !== null && !placing)
  return (
    <section className="stat-block combat-options" aria-label={label}>
      {needsReimport && (
        <p className="ended-notice" role="status">
          Imported before the app read all that is in the Combat options. Re-import fills in the rest.
        </p>
      )}
      {slots.length > 0 && (
        <div className="co-slots">
          <span className="muted">Spell slots</span>
          <ul className="cs-slots" aria-label="Spell slots">
            {slots.map(({ level, total }) => (
              <li key={level}>
                <span className="muted">{ordinal(level)}</span>
                {total}
              </li>
            ))}
          </ul>
        </div>
      )}
      {parts.map(({ title, rows, spells }) => (
        <Section key={title} title={title}>
          {rows.length > 0 && (
            <ul className="co-rows">
              {rows.map((row, i) => (
                <li key={i}>
                  <strong>{row.name}</strong>
                  {row.detail && <span className="muted">{row.detail}</span>}
                  <ChargesLines charges={row.charges} />
                </li>
              ))}
            </ul>
          )}
          <CombatSpells
            pcId={pcId}
            levels={spells}
            open={open?.title === title ? open.place : null}
            onToggle={(place) => setOpen(open?.title === title && open.place === place ? null : { title, place })}
          />
        </Section>
      ))}
      {untimedSpells > 0 && (
        <p className="muted small co-missing" role="status">
          {untimedSpells === 1 ? '1 spell is missing here: the sheet gives no casting time for it.' : `${untimedSpells} spells are missing here: the sheet gives no casting time for them.`} See Spells in the Character Sheet.
        </p>
      )}
    </section>
  )
}
