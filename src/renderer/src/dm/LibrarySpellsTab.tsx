import { MapPin, Pencil, Plus, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { damageColour, spellCatalogue, type CatalogueSpell } from '../../../core/areaEffects'
import { capitalise, type Spell } from '../../../core/library'
import { activeSpellFilterCount, filterSpells, NO_SPELL_FILTERS, searchSpells, spellFilterOptions, spellKey, spellTitle, type SpellFilters } from '../../../core/spells'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { Checklist } from './LibraryFiltersPanel'
import { SpellEditor } from './SpellEditor'
import { spellSummary } from './spellSearch'

/**
 * The Library drawer's Spells tab (ADR-0031): every Spell, built-in SRD 5.1 and the Library's own, with the Spell
 * search and the Spells filters. Place starts placing one from the caster; Enter in the search places the top one.
 */
export function LibrarySpellsTab({
  library,
  filters,
  onFiltersChange,
  recentSpells,
  casterName,
  onPlace,
  onChanged,
  onError,
}: {
  library: LibraryView
  /** Held by the DM Screen so they last until the app restarts. */
  filters: SpellFilters
  onFiltersChange: (filters: SpellFilters) => void
  /** The Project's Recent Spells, listed first while the search is empty. */
  recentSpells: readonly string[]
  /** Who a Spell placed now is cast from; null when it follows the mouse. */
  casterName: string | null
  onPlace: (spell: Spell) => void
  /** The Library after a Spell change. */
  onChanged: (library: LibraryView) => void
  onError: (error: string) => void
}) {
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** The Spell being edited (a built-in one is edited into a Library copy), 'new' while creating one, or null. */
  const [editing, setEditing] = useState<string | null>(null)
  const catalogue = useMemo(() => spellCatalogue(library.spells), [library.spells])
  const results = filterSpells(searchSpells(catalogue, query, recentSpells), filters)
  const recent = new Set(recentSpells.map(spellKey))
  const selected = catalogue.find((s) => s.id === selectedId) ?? null
  const filtered = query.trim() !== '' || activeSpellFilterCount(filters) > 0

  const afterEdit = (changed: LibraryView, id: string | null) => {
    setEditing(null)
    setSelectedId(id)
    onChanged(changed)
  }

  if (editing) {
    const spell = editing === 'new' ? null : (catalogue.find((s) => s.id === editing) ?? null)
    return <SpellEditor key={editing} spell={spell} builtIn={spell?.kind === 'srd'} onSaved={afterEdit} onCancel={() => setEditing(null)} />
  }

  return (
    <section className="library-spells" aria-label="Spells">
      <div className="row">
        <input
          type="search"
          aria-label="Spell search"
          placeholder='Name, shape, damage or source, e.g. "fire cone"'
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[0]) {
              e.preventDefault()
              onPlace(results[0])
            } else if (e.key === 'Escape') {
              // Clears the field first; Esc on an empty field leaves it, so the next Esc reaches the DM Screen.
              if (query) setQuery('')
              else e.currentTarget.blur()
            }
          }}
        />
        <button className="icon" aria-label="New Spell" onClick={() => setEditing('new')} title="New Spell">
          <Plus size={16} />
        </button>
      </div>
      <SpellFiltersPanel spells={catalogue} filters={filters} onChange={onFiltersChange} />
      <p className="muted small">{casterName ? <>Cast from <strong>{casterName}</strong>.</> : 'No caster: it follows the mouse.'}</p>
      {filtered && <p className="muted small">{`${results.length} of ${catalogue.length}`}</p>}
      {results.length === 0 && <p className="muted small">No Spell matches.</p>}
      <ul className="list library-spell-list" aria-label="Spells">
        {results.map((spell) => {
          const title = spellTitle(spell, catalogue)
          return (
            <li key={spell.id} className={spell.id === selectedId ? 'selected' : undefined}>
              <button className="icon small" aria-label={`Place ${title}`} onClick={() => onPlace(spell)} title={`Place ${title}\nThen click the Map. Esc cancels.`}>
                <MapPin size={14} />
              </button>
              <span className="token-swatch" style={{ background: damageColour(spell.damageType) }} title={spell.damageType ?? 'No damage type'} />
              <span className="name" onClick={() => setSelectedId(spell.id === selectedId ? null : spell.id)} title="Click to see the Spell">
                {title}
                {!query.trim() && recent.has(spellKey(spell.name)) && <span className="muted small"> · recent</span>}
              </span>
              <span className="muted small">{spellSummary(spell)}</span>
            </li>
          )
        })}
      </ul>
      {library.spellErrors.length > 0 && (
        <details className="small">
          <summary className="error">
            {library.spellErrors.length} Spell{library.spellErrors.length === 1 ? '' : 's'} skipped
          </summary>
          <ul className="list compact">
            {library.spellErrors.map((e) => (
              <li key={e.index}>
                <span>{e.label}</span>
                <span className="muted">{e.message}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {selected && (
        <SpellDetails
          spell={selected}
          onEdit={() => setEditing(selected.id)}
          onDelete={() =>
            void api.deleteSpell(selected.id).then((r) => {
              if (r.ok) afterEdit(r.library, null)
              else onError(r.error)
            })
          }
        />
      )}
    </section>
  )
}

/** The Spells filters (ADR-0031): Shape, Damage type, Source and Concentration, like the Library filters. */
function SpellFiltersPanel({ spells, filters, onChange }: { spells: readonly Spell[]; filters: SpellFilters; onChange: (filters: SpellFilters) => void }) {
  const [open, setOpen] = useState(false)
  const activeCount = activeSpellFilterCount(filters)
  const options = open ? spellFilterOptions(spells) : null
  const set = (change: Partial<SpellFilters>) => onChange({ ...filters, ...change })
  return (
    <div className="library-filters">
      <div className="row">
        <button className="small" aria-expanded={open} onClick={() => setOpen(!open)} title="Filter by Shape, Damage type, Source and Concentration">
          <SlidersHorizontal size={14} /> {activeCount ? `Filters (${activeCount})` : 'Filters'}
        </button>
        {activeCount > 0 && (
          <button className="small" onClick={() => onChange(NO_SPELL_FILTERS)} title="Turn every filter off">
            Clear
          </button>
        )}
      </div>
      {options && (
        <div className="library-filters-panel small" aria-label="Spells filters" role="group">
          <Checklist legend="Shape" items={options.shapes.map(({ value, count }) => ({ value, label: `${capitalise(value)} ${count}` }))} picked={filters.shapes} onChange={(shapes) => set({ shapes })} />
          <Checklist
            legend="Damage type"
            items={options.damageTypes.map(({ value, count }) => ({ value, label: `${value ? capitalise(value) : 'None'} ${count}` }))}
            picked={filters.damageTypes}
            onChange={(damageTypes) => set({ damageTypes })}
          />
          <Checklist
            legend="Source"
            items={options.sources.map(({ value, count }) => ({ value, label: `${value ?? 'No source'} ${count}` }))}
            picked={filters.sources}
            onChange={(sources) => set({ sources })}
          />
          <Checklist
            legend="Concentration"
            items={[
              { value: true, label: 'Concentration' },
              { value: false, label: 'No concentration' },
            ]}
            picked={filters.concentration}
            onChange={(concentration) => set({ concentration })}
          />
        </div>
      )}
    </div>
  )
}

function SpellDetails({ spell, onEdit, onDelete }: { spell: CatalogueSpell; onEdit: () => void; onDelete: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  useEffect(() => setConfirmDelete(false), [spell.id])
  const builtIn = spell.kind === 'srd'
  return (
    <div className="library-details" aria-label={`${spell.name} Spell`}>
      <div className="row">
        <button onClick={onEdit} aria-label={`Edit ${spell.name}`} title={builtIn ? 'Edit a Library copy, which then replaces this built-in Spell' : 'Edit this Spell'}>
          <Pencil size={14} /> Edit
        </button>
        {builtIn ? null : confirmDelete ? (
          <>
            <button className="danger" onClick={onDelete}>
              Delete {spell.name}
            </button>
            <button onClick={() => setConfirmDelete(false)}>Keep</button>
          </>
        ) : (
          <button
            className="danger icon"
            onClick={() => setConfirmDelete(true)}
            aria-label={`Delete ${spell.name}`}
            title="Remove it from the Library; Effect Markers already placed keep their own copy"
          >
            <Trash2 size={14} />
          </button>
        )}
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
