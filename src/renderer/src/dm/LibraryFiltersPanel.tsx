import { SlidersHorizontalIcon } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { capitalise, CR_VALUES, crLabel, CREATURE_SIZES, filterOptions, activeFilterCount, NO_FILTERS, type LibraryFilters, type Spell, type StatBlock } from '../../../core/library'
import { activeSpellFilterCount, NO_SPELL_FILTERS, spellFilterOptions, type SpellFilters } from '../../../core/spells'
import { levelLabel } from './characterSheetParts'
import { SIZE_NAMES } from './StatBlockView'

/** A Filters toggle under the search, which counts the filters that are on and opens a small panel of them, and Clear, which resets them. */
function FiltersFrame({ label, hint, activeCount, onClear, children }: {
  label: string
  hint: string
  activeCount: number
  onClear: () => void
  /** What is in the panel, asked for only while it is open: it counts through the whole Library. */
  children: () => ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="library-filters">
      <div className="row">
        <button className="small" aria-expanded={open} onClick={() => setOpen(!open)} title={hint}>
          <SlidersHorizontalIcon size={14} /> {activeCount ? `Filters (${activeCount})` : 'Filters'}
        </button>
        {activeCount > 0 && (
          <button className="small" onClick={onClear} title="Turn every filter off">
            Clear
          </button>
        )}
      </div>
      {open && (
        <div className="library-filters-panel small" aria-label={label} role="group">
          {children()}
        </div>
      )}
    </div>
  )
}

/** The Library filters (ADR-0023): Creature Type, CR range, size and Source. */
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

  const panel = () => {
    const options = filterOptions(statBlocks)
    return (
      <>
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
      </>
    )
  }
  return (
    <FiltersFrame label="Stat Blocks filters" hint="Filter by Creature Type, CR, size and Source" activeCount={activeFilterCount(filters)} onClear={() => onChange(NO_FILTERS)}>
      {panel}
    </FiltersFrame>
  )
}

/** Whether a filter with these `options` can leave anything out, or does; one with a single choice would only take room. */
const narrows = (options: readonly unknown[], picked: readonly unknown[]) => options.length > 1 || picked.length > 0

/** The Spells filters (ADR-0031, ADR-0041): Area, Level, Shape, Damage type, Source and Concentration, like the Library filters. The built-in Spells all have an area and no level, so those two come with the DM's own. */
export function SpellFiltersPanel({ spells, filters, onChange }: { spells: readonly Spell[]; filters: SpellFilters; onChange: (filters: SpellFilters) => void }) {
  const set = (change: Partial<SpellFilters>) => onChange({ ...filters, ...change })
  const panel = () => {
    const options = spellFilterOptions(spells)
    return (
      <>
        {narrows(options.areas, filters.areas) && (
          <FilterChips legend="Area" items={options.areas.map(({ value, count }) => ({ value, label: `${value ? 'With an area' : 'No area'} ${count}` }))} picked={filters.areas} onChange={(areas) => set({ areas })} />
        )}
        {narrows(options.levels, filters.levels) && (
          <FilterChips legend="Level" items={options.levels.map(({ value, count }) => ({ value, label: `${value === null ? 'Unknown' : levelLabel(value)} ${count}` }))} picked={filters.levels} onChange={(levels) => set({ levels })} />
        )}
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
      </>
    )
  }
  return (
    <FiltersFrame label="Spells filters" hint="Filter by Area, Level, Shape, Damage type, Source and Concentration" activeCount={activeSpellFilterCount(filters)} onClear={() => onChange(NO_SPELL_FILTERS)}>
      {panel}
    </FiltersFrame>
  )
}

/** One filter's chips: pressing adds the value to the picks, pressing again takes it out. */
function FilterChips<V extends string | number | boolean | null>({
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
