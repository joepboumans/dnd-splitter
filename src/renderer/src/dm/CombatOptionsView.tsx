// A PC's Combat options (#413) as the DM reads them: spell slots, then a part each for what its turn allows.
import { useContext, useState, type ReactNode } from 'react'
import { combatOptions, type CombatOptions, type SpellOption } from '../../../core/combatOptions'
import type { CombatantView, PcView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { ChargeCounter, OptionChargesList, type OnSpend } from './Charges'
import { ordinal, Section } from './characterSheetParts'
import { CombatSpells, placeOf } from './CombatSpells'
import { ConcentrateButton } from './ConcentrateButton'
import { usePopoverEscape } from './dialogs'
import { PlaceSheetSpellContext } from './placeEffect'

/**
 * Nothing when the PC has no Character Sheet, or one that gives it nothing to do in a fight. `label` names it to screen
 * readers: the Detail window and the Turn box can show one PC at once, each with its own open spell. `combatant` is the PC's
 * own in the Combat, if it is in one: a concentration spell can then mark it.
 */
export function CombatOptionsView({ pc, combatant, dispatch, label = `Combat options of ${pc.name}` }: { pc: PcView; combatant?: CombatantView | null; dispatch: Dispatch; label?: string }) {
  const options = pc.sheet && combatOptions(pc.sheet, pc.tracking)
  if (!options) return null
  // Keyed by the import, so another PC or a Re-import starts with no spell open.
  return (
    <Options
      key={`${pc.id} ${pc.sheet?.importedAt}`}
      pcId={pc.id}
      label={label}
      options={options}
      onSpend={(of, spent) => dispatch({ type: 'setChargesSpent', pcId: pc.id, of, spent })}
      concentrate={combatant ? (spell) => <ConcentrateButton spell={spell} caster={combatant} dispatch={dispatch} /> : undefined}
    />
  )
}

function Options({ pcId, label, options, onSpend, concentrate }: { pcId: string; label: string; options: CombatOptions; onSpend: OnSpend; concentrate?: (spell: SpellOption) => ReactNode }) {
  const { slots, parts, needsReimport, untimedSpells } = options
  // One at a time, by its part and its place there.
  const [open, setOpen] = useState<{ title: string; place: string } | null>(null)
  // Gone from the options, as when its tick is taken away: closed, so that Esc is not spent on it.
  if (open && !parts.some(({ title, spells }) => title === open.title && spells.some((level) => level.spells.some((_, i) => placeOf(level.spells, i) === open.place)))) setOpen(null)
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
            {slots.map(({ level, total, count }, i) => (
              <li key={i}>
                <span className="muted">{ordinal(level)}</span>
                {count ? <ChargeCounter what={`${ordinal(level)} level spell slots`} count={count} onChange={(spent) => onSpend({ level }, spent)} /> : total}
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
            pcId={pcId}
            levels={spells}
            onSpend={onSpend}
            concentrate={concentrate}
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
