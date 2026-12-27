import { CaretDownIcon, CaretUpIcon, CastleTurretIcon, DotsSixIcon, MapPinIcon, SkullIcon, SparkleIcon, StackIcon, TagIcon, XIcon, type Icon } from '@phosphor-icons/react'
import { memo, useCallback, useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import type { LibraryEntry, LibraryKind } from '../../../core/libraryRefs'
import type { LibraryView } from '../../../shared/api'
import { FloatingBox } from './FloatingBox'
import { useFloatingRoom } from './floatingRoom'
import type { VaultState } from './ItemWindows'
import { LibraryFiltersPanel, SpellFiltersPanel } from './LibraryFiltersPanel'
import { DOUBLE_CLICK_MS } from './MapView'
import { isPlaceable, type PlaceableEntry } from './noteMatch'
import { SkippedEntries } from './SkippedEntries'
import { pastDragThreshold } from './tools/context'
import { filtersOn, SECTION_NAMES, shownRows, topSpell, VAULT_BAR, VAULT_LEAST, VAULT_SECTIONS, vaultGroups, type VaultFilters, type VaultFind, type VaultRow, type VaultSection, withoutFilters } from './vaultSections'

const ICONS: Record<VaultSection, Icon> = { All: StackIcon, 'Stat Block': SkullIcon, Spell: SparkleIcon, 'Lair Actions': CastleTurretIcon, Condition: TagIcon }

/** The search's name and hint in each section, over what it looks in. */
const SEARCHES: Record<VaultSection, { label: string; hint: string }> = {
  All: { label: 'Search the Vault', hint: 'Search everything' },
  'Stat Block': { label: 'Search Stat Blocks', hint: 'Name or type' },
  Spell: { label: 'Spell search', hint: 'Name, shape, damage or source' },
  'Lair Actions': { label: 'Search Lair Actions', hint: 'Name or what happens' },
  Condition: { label: 'Search Conditions', hint: 'Name or description' },
}

/** `list`, the same one as long as the names in it are: every change of the Project makes a new list, and must not draw the rows again. */
function useSameList(list: readonly string[]): readonly string[] {
  const [kept, setKept] = useState(list)
  if (kept.length === list.length && kept.every((name, i) => name === list[i])) return kept
  setKept(list)
  return list
}

type ChangeFilters = (change: (now: VaultFilters) => VaultFilters) => void

interface RowActions {
  /** A click opens the item in the Reading window; a double click or Ctrl+click in one that is kept open. */
  onOpen: (entry: LibraryEntry, how: { keep: boolean }) => void
  /** Starts placing it, as Place in the Library drawer does. */
  onPlace: (entry: PlaceableEntry) => void
  /** The Stat Block (its id) whose row the DM drags, or null once that ends. */
  onDrag: (statBlockId: string | null) => void
}

/** A dragged row carries its Stat Block's id as this, so nothing but the Map takes it (a Note's row carries text). */
const DRAG_TYPE = 'application/x-dnd-splitter-stat-block'

/**
 * The Vault (GLOSSARY, #396): a narrow window over the Map that lists what the DM keeps, a section for each kind. It moves
 * by its header, resizes by its corner, folds to its title bar (#400), and is stacked with the Item windows its rows open. Its
 * search (#397) is over the section that shows, and Stat Blocks and Spells have the Library drawer's filters.
 */
export function Vault({ vault, entries, library, filters, onFiltersChange, recentSpells, onPlace, onDrag }: {
  vault: VaultState
  /** Every item of the Library. */
  entries: readonly LibraryEntry[]
  /** Those entries' Library: what of it can't be read. Null until it was read. */
  library: LibraryView | null
  /** Held by the DM View, so they last until the app restarts. */
  filters: VaultFilters
  onFiltersChange: ChangeFilters
  recentSpells: readonly string[]
} & Omit<RowActions, 'onOpen'>) {
  const { folded, openItem } = vault
  const place = vault.box!
  const onOpen = useCallback<RowActions['onOpen']>((entry, how) => openItem({ kind: entry.kind, id: entry.id }, how), [openItem])
  const Caret = folded ? CaretDownIcon : CaretUpIcon
  const box = useRef<HTMLElement>(null)
  const [query, setQuery] = useState('')
  const recent = useSameList(recentSpells)
  const find = useMemo<VaultFind>(() => ({ query, filters, recent }), [query, filters, recent])
  const { section } = vault
  // The buttons and the search answer at once, and the rows, maybe hundreds, follow without holding up a frame.
  const listed = useDeferredValue(useMemo(() => ({ section, find }), [section, find]))
  const [statBlocks, spells] = useMemo(() => [entries.flatMap((e) => (e.kind === 'Stat Block' ? [e.statBlock] : [])), entries.flatMap((e) => (e.kind === 'Spell' ? [e.spell] : []))], [entries])
  // It first opens where the Library drawer does: beside whatever is open there, or it would hide that.
  const beside = useFloatingRoom(true)
  // Folded it goes no lower than the whole Vault can at its smallest: its bar would get under the Hotbar and the Send box.
  const room = folded ? { ...beside, height: beside.height - (VAULT_LEAST.h - VAULT_BAR) } : beside
  return (
    <FloatingBox
      box={box}
      className={`vault${folded ? ' folded' : ''}`}
      label="Vault"
      place={folded ? { ...place, h: VAULT_BAR } : place}
      least={folded ? { ...VAULT_LEAST, h: VAULT_BAR } : VAULT_LEAST}
      room={room}
      z={vault.z}
      onUsed={vault.toFront}
      onPlace={(box) => vault.change({ box: folded ? { ...box, h: place.h } : box })}
      barTitle="Drag to move"
      bar={
        <>
          <DotsSixIcon size={16} className="muted" />
          <strong className="vault-title">Vault</strong>
          <button
            className="icon"
            aria-label={folded ? 'Unfold the Vault' : 'Fold the Vault'}
            aria-expanded={!folded}
            title={folded ? 'Unfold the Vault (L)' : 'Fold the Vault to this bar'}
            onClick={() => vault.change({ folded: !folded })}
          >
            <Caret size={16} />
          </button>
          <button className="icon" aria-label="Close Vault" title="Close the Vault (L)" onClick={() => vault.change({ open: false })}>
            <XIcon size={16} />
          </button>
        </>
      }
    >
      <div className="vault-sections" role="group" aria-label="Sections">
        {VAULT_SECTIONS.map((to) => {
          const Icon = ICONS[to]
          const name = SECTION_NAMES[to]
          const on = filtersOn(filters, to)
          const filtered = on ? `${on} filter${on === 1 ? '' : 's'} on` : undefined
          return (
            <button key={to} className={`icon${to === section ? ' active' : ''}${on ? ' filtered' : ''}`} aria-label={name} aria-description={filtered} aria-pressed={to === section} title={filtered ? `${name}\n${filtered}` : name} onClick={() => vault.change({ section: to })}>
              <Icon size={18} />
            </button>
          )
        })}
      </div>
      <div className="vault-find">
        <input
          type="search"
          aria-label={SEARCHES[section].label}
          placeholder={SEARCHES[section].hint}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || section !== 'Spell') return
            e.preventDefault()
            const top = topSpell(entries, find)
            if (top) onPlace(top)
          }}
        />
        {section === 'Stat Block' && <LibraryFiltersPanel statBlocks={statBlocks} filters={filters.statBlocks} onChange={(statBlocks) => onFiltersChange((now) => ({ ...now, statBlocks }))} />}
        {section === 'Spell' && <SpellFiltersPanel spells={spells} filters={filters.spells} onChange={(spells) => onFiltersChange((now) => ({ ...now, spells }))} />}
      </div>
      {library?.error && <p className="small error vault-error">{library.error}</p>}
      <Rows key={listed.section} entries={entries} library={library} {...listed} onFiltersChange={onFiltersChange} onOpen={onOpen} onPlace={onPlace} onDrag={onDrag} />
    </FloatingBox>
  )
}

/** The entries of each kind that could not be read. A Custom Condition that can't be is not reported anywhere. */
const skippedIn = (library: LibraryView) => ({ 'Stat Block': library.entryErrors, Spell: library.spellErrors, 'Lair Actions': library.lairActionErrors })

/** That nothing matches, and why; with filters on, the way to clear them. */
function NoMatch({ what, query, onClear }: { what: string; query: string; onClear?: () => void }) {
  const quoted = query.trim() && `“${query.trim()}”`
  const why = !onClear ? quoted : quoted ? `${quoted} with the filters that are on` : 'the filters that are on'
  return (
    <div className="vault-no-match">
      <p className="muted small">{`${what} ${why}.`}</p>
      {onClear && (
        <button className="small" onClick={onClear} title="Turn every filter of this section off">
          Clear filters
        </button>
      )}
    </div>
  )
}

/** The rows of a section that `find` finds, each kind under its heading. Apart from the window, so moving that never draws hundreds of them again. */
const Rows = memo(function Rows({ entries, library, section, find, onFiltersChange, ...actions }: {
  entries: readonly LibraryEntry[]
  library: LibraryView | null
  section: VaultSection
  find: VaultFind
  onFiltersChange: ChangeFilters
} & RowActions) {
  const groups = useMemo(() => vaultGroups(entries, section, find, library ? skippedIn(library) : {}), [entries, section, find, library])
  const list = useRef<HTMLDivElement>(null)
  const { query, filters } = find
  // What is found starts at its best match.
  useLayoutEffect(() => void list.current?.scrollTo(0, 0), [query, filters])
  const filtered = filtersOn(filters, section) > 0
  // Said once for All, whose kinds without a hit show only for their skipped entries.
  const all = section === 'All'
  const searching = query.trim() !== ''
  const narrowed = filtered || searching
  const short = useMemo(() => shownRows(groups, all && searching), [groups, all, searching])
  // The kinds the DM asked for the rest of; another search starts short again.
  const [more, setMore] = useState<{ query: string; kinds: readonly LibraryKind[] }>({ query, kinds: [] })
  const open = more.query === query ? more.kinds : []
  return (
    <div className="vault-rows" ref={list}>
      {library && all && groups.every((g) => !g.rows.length) && <NoMatch what="Nothing in the Vault matches" query={query} />}
      {groups.map(({ kind, rows, total, skipped }, i) => (
        <section key={kind} aria-label={SECTION_NAMES[kind]}>
          <h3>
            {SECTION_NAMES[kind]} <span>{narrowed ? `${rows.length} of ${total}` : rows.length}</span>
          </h3>
          <SkippedEntries errors={skipped} one={kind} many={SECTION_NAMES[kind]} />
          {total === 0 && library && !library.error && <p className="muted small">None yet. Make or import some in the Library.</p>}
          {!all && total > 0 && !rows.length && <NoMatch what={`No ${kind} ${kind === 'Lair Actions' ? 'match' : 'matches'}`} query={query} onClear={filtered ? () => onFiltersChange((now) => withoutFilters(now, section)) : undefined} />}
          <ul className="list vault-list">
            {(open.includes(kind) ? rows : short[i]).map((row) => (
              <Row key={row.entry.id} row={row} {...actions} />
            ))}
          </ul>
          {short[i].length < rows.length && (
            <button
              className="small vault-more"
              aria-expanded={open.includes(kind)}
              onClick={() => setMore({ query, kinds: open.includes(kind) ? open.filter((k) => k !== kind) : [...open, kind] })}
            >
              {open.includes(kind) ? 'Show fewer' : `Show ${rows.length - short[i].length} more`}
            </button>
          )}
        </section>
      ))}
    </div>
  )
})

/**
 * After a click on a row, takes the fast clicks that follow in the same place where the row is no longer under them: at the first
 * the Vault may have folded, or the item's window opened over the row, and what is there now must not get them. Where the row is
 * still there, it gets them itself. Until the pointer moves away.
 *
 * Whether a press belongs to a double click is up to the browser, which counts by its own time. That count comes only with the
 * mousedown, after the pointerdown the Map listens to: that is held back, and given to what is there when it was a new click. A touch
 * brings its mousedown only once the finger is up, too late for that, so for touch there is a time.
 */
function takeSecondClick(e: MouseEvent<HTMLElement>, onSecond: () => void) {
  const row = e.currentTarget
  const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch'
  const over = new AbortController()
  const away = (p: PointerEvent) => pastDragThreshold({ x: e.clientX, y: e.clientY }, { x: p.clientX, y: p.clientY })
  const listen = <K extends keyof WindowEventMap>(type: K, on: (e: WindowEventMap[K]) => void) => window.addEventListener(type, on, { signal: over.signal, capture: true })
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => (clearTimeout(timer), over.abort())
  const wait = () => void (touch && (timer = setTimeout(stop, DOUBLE_CLICK_MS)))
  /** The press it took, until the next. */
  let taken: PointerEvent | null = null
  wait()
  listen('pointermove', (m) => !m.buttons && away(m) && stop())
  listen('pointercancel', stop)
  listen('pointerdown', (d) => {
    if (d.button !== 0 || away(d) || row.contains(d.target as Node)) return stop()
    clearTimeout(timer)
    taken = d
    // Not prevented: then no mousedown would follow.
    d.stopPropagation()
  })
  listen('mousedown', (d) => {
    if (!taken || touch || d.detail > 1) return
    stop()
    taken.target!.dispatchEvent(new PointerEvent('pointerdown', taken))
  })
  for (const type of ['mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'] as const)
    listen(type, (after) => {
      if (!taken) return
      after.preventDefault()
      after.stopPropagation()
    })
  listen('click', () => taken && (onSecond(), wait()))
}

function Row({ row: { entry, title, about, builtIn, recent }, onOpen, onPlace, onDrag }: { row: VaultRow } & RowActions) {
  const Icon = ICONS[entry.kind]
  const drags = entry.kind === 'Stat Block'
  const startDrag = (e: DragEvent) => {
    e.dataTransfer.setData(DRAG_TYPE, entry.id)
    e.dataTransfer.effectAllowed = 'copy'
    // Fading the Vault at once would end the drag: clicks then go through the row being dragged.
    setTimeout(() => onDrag(entry.id))
  }
  return (
    <li draggable={drags} onDragStart={drags ? startDrag : undefined} onDragEnd={drags ? () => onDrag(null) : undefined}>
      <Icon size={14} className="muted" aria-hidden />
      <button
        className="vault-row"
        aria-label={`Open ${title}`}
        title={`${title}\n${about}\nClick to open it, double-click or Ctrl+click to keep it open${drags ? '. Drag it onto the Map to place one Token' : ''}`}
        onClick={(e) => {
          // Not for a key press on the row, which has no place.
          if (e.detail > 0) takeSecondClick(e, () => onOpen(entry, { keep: true }))
          onOpen(entry, { keep: e.ctrlKey || e.metaKey || e.detail > 1 })
        }}
      >
        <span className="name">{title}</span>
        {recent && <span className="recent muted small">recent</span>}
        {builtIn && <span className="built-in">Built-in</span>}
        <span className="about muted small">{about}</span>
      </button>
      {isPlaceable(entry) && (
        <button
          className="icon small"
          aria-label={`Place ${title}`}
          title={`Place ${title}\nThen click the Map${drags ? ': each click places a Token (Shift: Off-Grid). Esc stops.' : '. Esc cancels.'}`}
          onClick={() => onPlace(entry)}
        >
          <MapPinIcon size={14} />
        </button>
      )}
    </li>
  )
}
