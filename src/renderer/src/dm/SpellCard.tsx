// How a spell is drawn wherever the DM reads one: a Spell of the Library (#488), and a spell of a PC's Combat options.
import type { ReactNode } from 'react'
import type { Spell } from '../../../core/library'
import { spellLines, spellSummary } from './spellSearch'

/** A Spell laid out as a Stat Block is: what it is, its details, its text. Only to read, so the same in an Item window, a Note and side by side with another. */
export function SpellCard({ spell }: { spell: Spell }) {
  const lines = spellLines(spell)
  return (
    <article className="stat-block spell-card" aria-label={`${spell.name} Spell`}>
      <header className="sb-header">
        <div>
          <h3>{spell.name}</h3>
          <p className="sb-type">{spellSummary(spell)}</p>
          {spell.source && <p className="sb-source">{spell.source}</p>}
        </div>
      </header>
      {lines.length > 0 && (
        <>
          <hr />
          <SpellLines lines={lines} />
        </>
      )}
      {spell.text && (
        <>
          <hr />
          <p className="sb-notes">{spell.text}</p>
        </>
      )}
    </article>
  )
}

/** A spell's details, a line for each: what it is called, then what it says. */
export function SpellLines({ lines }: { lines: readonly (readonly [label: string, value: ReactNode])[] }) {
  return (
    <dl>
      {lines.map(([label, value]) => (
        <div key={label} className="sb-line">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
