import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { capitalise, CR_VALUES, crLabel, CREATURE_SIZES, filterOptions, activeFilterCount, NO_FILTERS, type LibraryFilters, type StatBlock } from '../../../core/library'
import { SIZE_NAMES } from './StatBlockView'

/** Adds a value to a list of picks, or takes it out. */
const toggled = <V,>(list: V[], value: V, on: boolean): V[] => (on ? [...list, value] : list.filter((v) => v !== value))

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
  const on = activeFilterCount(filters)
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
          <SlidersHorizontal size={14} /> {on ? `Filters (${on})` : 'Filters'}
        </button>
        {on > 0 && (
          <button className="small" onClick={() => onChange(NO_FILTERS)} title="Turn every filter off">
            Clear
          </button>
        )}
      </div>
      {options && (
        <div className="library-filters-panel small" aria-label="Library filters" role="group">
          <fieldset>
            <legend>Creature Type</legend>
            {options.types.map(({ value, count }) => (
              <label key={value}>
                <input type="checkbox" checked={filters.types.includes(value)} onChange={(e) => set({ types: toggled(filters.types, value, e.target.checked) })} />
                {`${capitalise(value)} ${count}`}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>CR</legend>
            <div className="row">
              {crSelect('Lowest CR', filters.crMin, (crMin) => set({ crMin }))}
              <span>to</span>
              {crSelect('Highest CR', filters.crMax, (crMax) => set({ crMax }))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Size</legend>
            {CREATURE_SIZES.map((size) => (
              <label key={size}>
                <input type="checkbox" checked={filters.sizes.includes(size)} onChange={(e) => set({ sizes: toggled(filters.sizes, size, e.target.checked) })} />
                {SIZE_NAMES[size]}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Source</legend>
            {options.sources.map(({ value, count }) => (
              <label key={value ?? ''}>
                <input type="checkbox" checked={filters.sources.includes(value)} onChange={(e) => set({ sources: toggled(filters.sources, value, e.target.checked) })} />
                {`${value ?? 'No source'} ${count}`}
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  )
}
