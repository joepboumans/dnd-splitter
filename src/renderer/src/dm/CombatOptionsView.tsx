// A PC's Combat options (#413) as the DM reads them: spell slots, then a part each for what its turn allows.
import type { CharacterSheet } from '../../../core/characterSheet'
import { combatOptions, type OptionCharges } from '../../../core/combatOptions'
import { ordinal, Section } from './characterSheetParts'

/** Nothing when the sheet gives the PC nothing to do in a fight. */
export function CombatOptionsView({ pcName, sheet }: { pcName: string; sheet: CharacterSheet }) {
  const options = combatOptions(sheet)
  if (!options) return null
  const { slots, parts, needsReimport } = options
  return (
    <section className="stat-block combat-options" aria-label={`Combat options of ${pcName}`}>
      {needsReimport && (
        <p className="ended-notice" role="status">
          Imported before the app read actions, bonus actions and reactions. Re-import fills them in.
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
      {parts.map(({ title, rows }) => (
        <Section key={title} title={title}>
          <ul className="co-rows">
            {rows.map((row, i) => (
              <li key={i}>
                <strong>{row.name}</strong>
                {row.detail && <span className="muted">{row.detail}</span>}
                {row.charges.map((charges, i) => (
                  <span key={i} className="muted">
                    {chargesLine(charges)}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </Section>
      ))}
    </section>
  )
}

/** "2 uses · back after short rest", with the feature's name in front when the option has another. */
function chargesLine({ feature, sameName, max, recovery }: OptionCharges): string {
  const count = !max ? 'uses not on the sheet' : /^\d+$/.test(max) ? `${max} ${max === '1' ? 'use' : 'uses'}` : `uses: ${max}`
  return (sameName ? '' : `${feature}: `) + [count, recovery && `back after ${recovery}`].filter(Boolean).join(' · ')
}
