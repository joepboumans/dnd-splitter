// A PC's Combat options (#413) as the DM reads them: spell slots, then a part each for what its turn allows.
import { useState } from 'react'
import type { CharacterSheet } from '../../../core/characterSheet'
import { combatOptions, type CombatOptions } from '../../../core/combatOptions'
import type { SheetTracking } from '../../../core/sheetTracking'
import type { Dispatch } from '../../../shared/api'
import { ChargeCounter, OptionChargesList, type OnSpend } from './Charges'
import { ordinal, Section } from './characterSheetParts'
import { CombatSpells } from './CombatSpells'
import { usePopoverEscape } from './dialogs'

/**
 * Nothing when the sheet gives the PC nothing to do in a fight. `label` names it to screen readers: the Detail window and the
 * Turn box can show one PC at once, each with its own open spell.
 */
export function CombatOptionsView({ pcId, pcName, sheet, tracking, dispatch, label = `Combat options of ${pcName}` }: { pcId: string; pcName: string; sheet: CharacterSheet; tracking?: SheetTracking; dispatch: Dispatch; label?: string }) {
  const options = combatOptions(sheet, tracking)
  if (!options) return null
  // Keyed by the import, so another PC or a Re-import starts with no spell open.
  return <Options key={`${pcName} ${sheet.importedAt}`} label={label} options={options} onSpend={(of, spent) => dispatch({ type: 'setChargesSpent', pcId, of, spent })} />
}

function Options({ label, options, onSpend }: { label: string; options: CombatOptions; onSpend: OnSpend }) {
  const { slots, parts, needsReimport, untimedSpells } = options
  // One at a time, by its part and its place there.
  const [open, setOpen] = useState<{ title: string; place: string } | null>(null)
  usePopoverEscape(() => setOpen(null), open !== null)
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
            {slots.map(({ level, total, count }, i) => (
              <li key={i}>
                <span className="muted">{ordinal(level)}</span>
                {count ? <ChargeCounter kind={`${ordinal(level)} level spell slots`} count={count} onChange={(spent) => onSpend({ level }, spent)} /> : total}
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
                  <OptionChargesList charges={row.charges} onSpend={onSpend} />
                </li>
              ))}
            </ul>
          )}
          <CombatSpells
            levels={spells}
            onSpend={onSpend}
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
