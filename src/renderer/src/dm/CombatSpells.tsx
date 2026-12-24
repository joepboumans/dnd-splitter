// The spells in one part of a PC's Combat options (#436): a line of small buttons for each level, and what the sheet says of
// the one the DM opened under its line.
import { useEffect, useId, useRef } from 'react'
import type { SheetSpell } from '../../../core/characterSheet'
import type { CombatOptionsPart, SpellOption } from '../../../core/combatOptions'
import { OptionChargesList, type OnSpend } from './Charges'
import { BLANK, levelLabel, ordinal } from './characterSheetParts'

export const levelTitle = (level: number | null) => (level === null ? 'Spells of an unknown level' : level === 0 ? 'Cantrips' : `${ordinal(level)} level spells`)

/**
 * A spell's place in its part: its level, its key and which of that key it is, since one sheet may give a spell twice. It
 * stays the same when a tick adds another spell before it.
 */
function placeOf(spells: SpellOption[], i: number): string {
  const { level, key, name } = spells[i]
  return JSON.stringify([level, key ?? name, spells.slice(0, i).filter((s) => (s.key ?? s.name) === (key ?? name)).length])
}

/** `open` is the open spell's place in this part, see {@link placeOf}. */
export function CombatSpells({ levels, open, onToggle, onSpend }: { levels: CombatOptionsPart['spells']; open: string | null; onToggle: (place: string) => void; onSpend: OnSpend }) {
  const detailsId = useId()
  return levels.map(({ level, spells }) => {
    const opened = spells.find((_, i) => open === placeOf(spells, i))
    return (
      <div key={level} className="co-spells" role="group" aria-label={levelTitle(level)}>
        <span className="muted">{levelLabel(level)}</span>
        <ul>
          {spells.map((spell, i) => (
            <li key={i}>
              <SpellButton spell={spell} open={spell === opened} detailsId={detailsId} onToggle={() => onToggle(placeOf(spells, i))} />
              <OptionChargesList charges={spell.charges} onSpend={onSpend} />
            </li>
          ))}
        </ul>
        {opened && <SpellDetails spell={opened} id={detailsId} />}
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

/** In the sheet's words; scrolled into view when it opens at the lower edge. */
function SpellDetails({ spell, id }: { spell: SheetSpell; id: string }) {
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
      <strong>{spell.name}</strong>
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
