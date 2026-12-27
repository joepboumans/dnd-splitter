// What a prepared caster picks from, folded at the end of its Character Sheet: the DM ticks what is prepared today, which
// puts it among the Combat options (#440).
import { byLevel, type SheetSpell } from '../../../core/characterSheet'
import { takesLong } from '../../../core/combatOptions'
import { levelLabel, levelTitle } from './characterSheetParts'
import { IconTick } from './IconTick'

export interface CanPrepareProps {
  spells: SheetSpell[]
  /** The keys of those ticked. */
  prepared: string[]
  onPrepare: (key: string, prepared: boolean) => void
  open: boolean
  onFold: () => void
}

/** Without keys the sheet is an old one: nothing can be ticked, and the Combat options ask for a Re-import. */
export const canPrepareTitle = (spells: SheetSpell[], prepared: string[]) => `Can prepare (${spells.length})${spells.some(({ key }) => key !== null) ? ` · ${prepared.length} ticked` : ''}`

export function CanPrepare({ spells, prepared, onPrepare, open, onFold }: CanPrepareProps) {
  return (
    <details className="cs-can-prepare" open={open}>
      <summary
        onClick={(e) => {
          // React opens it, so that it stays so while the Details are away.
          e.preventDefault()
          onFold()
        }}
      >
        {canPrepareTitle(spells, prepared)}
      </summary>
      {byLevel(spells).map(({ level, spells }) => (
        <div key={level} role="group" aria-label={levelTitle(level)}>
          <span className="muted">{levelLabel(level)}</span>
          <ul>
            {spells.map((spell, i) => (
              <li key={i}>
                <Row spell={spell} ticked={spell.key !== null && prepared.includes(spell.key)} onPrepare={onPrepare} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  )
}

/** One spell; a click on its name ticks it too. */
function Row({ spell, ticked, onPrepare }: { spell: SheetSpell; ticked: boolean; onPrepare: CanPrepareProps['onPrepare'] }) {
  const { name, key, time } = spell
  if (key === null) return <span className="name">{name}</span>
  return (
    <label title={ticked ? 'Prepared' : 'Tick when it is prepared today'}>
      <button className="toggle icon small" aria-label={name} aria-pressed={ticked} onClick={() => onPrepare(key, !ticked)}>
        <IconTick ticked={ticked} />
      </button>
      <span className="name">{name}</span>
      {takesLong(spell) && <span className="muted">{time}: not in the Combat options</span>}
    </label>
  )
}
