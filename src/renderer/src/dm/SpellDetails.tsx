import { PencilSimpleIcon } from '@phosphor-icons/react'
import type { CatalogueSpell } from '../../../core/areaEffects'
import { ConfirmDeleteButton } from './ConfirmDeleteButton'
import { spellSummary } from './spellSearch'

/** A Spell's card in its Item window (#337), with Edit, and Delete for one that is not built in. */
export function SpellDetails({ spell, onEdit, onDelete }: { spell: CatalogueSpell; onEdit: () => void; onDelete: () => void }) {
  const builtIn = spell.kind === 'srd'
  return (
    <div className="library-details" aria-label={`${spell.name} Spell`}>
      <div className="row wrap">
        <button onClick={onEdit} aria-label={`Edit ${spell.name}`} title={builtIn ? 'Edit a Library copy, which then replaces this built-in Spell' : 'Edit this Spell'}>
          <PencilSimpleIcon size={14} /> Edit
        </button>
        {!builtIn && <ConfirmDeleteButton name={spell.name} title="Remove it from the Library; Effect Markers already placed keep their own copy" onDelete={onDelete} />}
      </div>
      <h3>{spell.name}</h3>
      {spell.source && <p className="muted small">{spell.source}</p>}
      <p className="small">
        {spellSummary(spell)}
        {spell.duration ? ` · ${spell.duration}` : ''}
        {spell.concentration ? ' · Concentration' : ''}
      </p>
      {spell.text && <p className="small spell-text">{spell.text}</p>}
    </div>
  )
}
