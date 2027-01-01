// What a prepared caster picks from, folded at the end of its Character Sheet: the DM ticks what is prepared today, which
// puts it among the Combat options (#440).
import { takesLong } from '../../../core/combatOptions'
import { IconTick } from './IconTick'
import { SpellNames, type ListedSpell, type OpenSpell } from './SpellNames'

export interface CanPrepareProps {
  spells: ListedSpell[]
  /** The keys of those ticked. */
  prepared: string[]
  onPrepare: (key: string, prepared: boolean) => void
  openSpell: OpenSpell
  /** Whether the list is. */
  open: boolean
  onFold: () => void
}

/** Without keys the sheet is an old one: nothing can be ticked, and the Combat options ask for a Re-import. */
export const canPrepareTitle = (spells: Pick<ListedSpell, 'key'>[], prepared: string[]) => `Can prepare (${spells.length})${spells.some(({ key }) => key !== null) ? ` · ${prepared.length} ticked` : ''}`

export function CanPrepare({ spells, prepared, onPrepare, openSpell, open, onFold }: CanPrepareProps) {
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
      {/* Away while folded, so that an open spell in it takes no Esc. */}
      {open && (
        <SpellNames
          spells={spells}
          levels
          open={openSpell}
          before={(spell) => <Tick spell={spell} prepared={prepared} onPrepare={onPrepare} />}
          note={(spell) => spell.key !== null && takesLong(spell) && <span className="muted">{spell.details.castingTime}: not in the Combat options</span>}
        />
      )}
    </details>
  )
}

function Tick({ spell: { name, key }, prepared, onPrepare }: { spell: ListedSpell } & Pick<CanPrepareProps, 'prepared' | 'onPrepare'>) {
  if (key === null) return null
  const ticked = prepared.includes(key)
  return (
    <button className="toggle icon small" aria-label={`${name} prepared`} aria-pressed={ticked} title={ticked ? 'Prepared' : 'Tick when it is prepared today'} onClick={() => onPrepare(key, !ticked)}>
      <IconTick ticked={ticked} />
    </button>
  )
}
