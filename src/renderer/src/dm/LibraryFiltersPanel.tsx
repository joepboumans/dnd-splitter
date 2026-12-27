import { SlidersHorizontalIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { capitalise, CR_VALUES, crLabel, CREATURE_SIZES, filterOptions, activeFilterCount, NO_FILTERS, type LibraryFilters, type Spell, type StatBlock } from '../../../core/library'
import { activeSpellFilterCount, NO_SPELL_FILTERS, spellFilterOptions, type SpellFilters } from '../../../core/spells'
import { SIZE_NAMES } from './StatBlockView'

/**
 * The Library filters (ADR-0023): a Filters toggle under the search that opens a small panel with Creature Type, CR
 * range, size and Source. The toggle counts the filters that are on, and Clear resets them.
 */
export function LibraryFiltersPanel({
  statBlocks,
  filters,
  onChange,
}: {
  /** The whole Library, for the checklists and their counts. */
  statBlocks: StatBlock[]
  filters: LibraryFilters
  onChange: (filters: LibraryFilters) => void
}) {
  const [open, setOpen] = useState(false)
  const activeCount = activeFilterCount(filters)
  const options = open ? filterOptions(statBlocks) : null
  const set = (change: Partial<LibraryFilters>) => onChange({ ...filters, ...change })
  const crSelect = (label: string, value: number | null, change: (cr: number | null) => void) => (
    <select aria-label={label} value={value ?? ''} onChange={(e) => change(e.target.value === '' ? null : Number(e.target.value))}>
      <option value="">Any</option>
      {CR_VALUES.map((cr) => (
        <option key={cr} value={cr}>
          {crLabel(cr)}
        </option>
      ))}
    </select>
  )

  return (
    <div className="library-filters">
      <div className="row">
        <button className="small" aria-expanded={open} onClick={() => setOpen(!open)} title="Filter by Creature Type, CR, size and Source">
          <SlidersHorizontalIcon size={14} /> {activeCount ? `Filters (${activeCount})` : 'Filters'}
        </button>
        {activeCount > 0 && (
          <button className="small" onClick={() => onChange(NO_FILTERS)} title="Turn every filter off">
            Clear
          </button>
        )}
      </div>
      {options && (
        <div className="library-filters-panel small" aria-label="Library filters" role="group">
          <FilterChips
            legend="Creature Type"
            items={options.types.map(({ value, count }) => ({ value, label: `${capitalise(value)} ${count}` }))}
            picked={filters.types}
            onChange={(types) => set({ types })}
          />
          <fieldset>
            <legend>CR</legend>
            <div className="row">
              {crSelect('Lowest CR', filters.crMin, (crMin) => set({ crMin }))}
              <span>to</span>
              {crSelect('Highest CR', filters.crMax, (crMax) => set({ crMax }))}
            </div>
          </fieldset>
          <FilterChips
            legend="Size"
            items={CREATURE_SIZES.map((size) => ({ value: size, label: SIZE_NAMES[size] }))}
            picked={filters.sizes}
            onChange={(sizes) => set({ sizes })}
          />
          <FilterChips
            legend="Source"
            items={options.sources.map(({ value, count }) => ({ value, label: `${value ?? 'No source'} ${count}` }))}
            picked={filters.sources}
            onChange={(sources) => set({ sources })}
          />
        </div>
      )}
    </div>
  )
}

/** The Spells filters (ADR-0031): Shape, Damage type, Source and Concentration, like the Library filters. */
export function SpellFiltersPanel({ spells, filters, onChange }: { spells: readonly Spell[]; filters: SpellFilters; onChange: (filters: SpellFilters) => void }) {
  const [open, setOpen] = useState(false)
  const activeCount = activeSpellFilterCount(filters)
  const options = open ? spellFilterOptions(spells) : null
  const set = (change: Partial<SpellFilters>) => onChange({ ...filters, ...change })
  return (
    <div className="library-filters">
      <div className="row">
        <button className="small" aria-expanded={open} onClick={() => setOpen(!open)} title="Filter by Shape, Damage type, Source and Concentration">
          <SlidersHorizontalIcon size={14} /> {activeCount ? `Filters (${activeCount})` : 'Filters'}
        </button>
        {activeCount > 0 && (
          <button className="small" onClick={() => onChange(NO_SPELL_FILTERS)} title="Turn every filter off">
            Clear
          </button>
        )}
      </div>
      {options && (
        <div className="library-filters-panel small" aria-label="Spells filters" role="group">
          <FilterChips legend="Shape" items={options.shapes.map(({ value, count }) => ({ value, label: `${capitalise(value)} ${count}` }))} picked={filters.shapes} onChange={(shapes) => set({ shapes })} />
          <FilterChips
            legend="Damage type"
            items={options.damageTypes.map(({ value, count }) => ({ value, label: `${value ? capitalise(value) : 'None'} ${count}` }))}
            picked={filters.damageTypes}
            onChange={(damageTypes) => set({ damageTypes })}
          />
          <FilterChips
            legend="Source"
            items={options.sources.map(({ value, count }) => ({ value, label: `${value ?? 'No source'} ${count}` }))}
            picked={filters.sources}
            onChange={(sources) => set({ sources })}
          />
          <FilterChips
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

/** One filter's chips: pressing adds the value to the picks, pressing again takes it out. */
function FilterChips<V extends string | boolean | null>({
  legend,
  items,
  picked,
  onChange,
}: {
  legend: string
  items: { value: V; label: string }[]
  picked: V[]
  onChange: (picked: V[]) => void
}) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      {items.map(({ value, label }) => (
        <button
          key={String(value)}
          className="small toggle"
          aria-pressed={picked.includes(value)}
          onClick={() => onChange(picked.includes(value) ? picked.filter((v) => v !== value) : [...picked, value])}
        >
          {label}
        </button>
      ))}
    </fieldset>
  )
}
