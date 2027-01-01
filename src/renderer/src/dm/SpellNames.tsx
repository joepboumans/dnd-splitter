// The spells on a PC's Character Sheet by name, in the Details and in the sheet's window (#488): a click on one opens what the PC has of it.
import { Fragment, useId, type ReactNode } from 'react'
import { byLevel, type SheetSpellGroup } from '../../../core/characterSheet'
import type { PcSpell } from '../../../core/pcSpells'
import { levelLabel, levelTitle } from './characterSheetParts'
import { PcSpellDetails } from './PcSpellDetails'

/** A spell on the sheet, as its PC casts it. */
export interface ListedSpell extends PcSpell {
  key: string | null
  /** Why a known one is known; left out of those to prepare. */
  group?: SheetSpellGroup
  /** What tells it from the sheet's others, the same spell of another source too. */
  place: string
}

/** The open spell of a sheet, one at a time. */
export interface OpenSpell {
  /** {@link ListedSpell.place}; null when none is open. */
  place: string | null
  toggle: (place: string) => void
  /** Closes it on Esc; left out in a window, which takes that itself. */
  onEsc?: () => void
}

interface SpellNamesProps {
  spells: ListedSpell[]
  /** Whether each level is named. */
  levels: boolean
  open: OpenSpell
  /** What stands before a name. */
  before?: (spell: ListedSpell) => ReactNode
  /** What stands under it. */
  note?: (spell: ListedSpell) => ReactNode
}

/** By level, in as many columns as fit; the open one's details are as wide as the list, under the row of its name. */
export function SpellNames({ spells, levels, open, before, note }: SpellNamesProps) {
  const detailsId = useId()
  return byLevel(spells).map(({ level, spells }) => (
    <div key={level} role="group" aria-label={levelTitle(level)}>
      {levels && <span className="muted">{levelLabel(level)}</span>}
      <ul className="cs-spell-columns">
        {spells.map((spell) => {
          const opened = spell.place === open.place
          return (
            <Fragment key={spell.place}>
              <li>
                {before?.(spell)}
                <button className={`name${opened ? ' active' : ''}`} aria-expanded={opened} aria-controls={opened ? detailsId : undefined} onClick={() => open.toggle(spell.place)}>
                  {spell.listed}
                </button>
                {note?.(spell)}
              </li>
              {opened && (
                <li className="cs-open-spell">
                  <PcSpellDetails spell={spell} id={detailsId} onEsc={open.onEsc} />
                </li>
              )}
            </Fragment>
          )
        })}
      </ul>
    </div>
  ))
}
