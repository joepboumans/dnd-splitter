import { CaretDownIcon, CaretUpIcon, CastleTurretIcon, DotsSixIcon, MapPinIcon, NotebookIcon, SkullIcon, SparkleIcon, StackIcon, TagIcon, XIcon, type Icon } from '@phosphor-icons/react'
import { memo, useCallback, useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import type { LibraryEntry, LibraryKind } from '../../../core/libraryRefs'
import type { LibraryView } from '../../../shared/api'
import { FloatingBox } from './FloatingBox'
import { useFloatingRoom } from './floatingRoom'
import type { VaultState } from './ItemWindows'
import { LibraryFiltersPanel, SpellFiltersPanel } from './LibraryFiltersPanel'
import { isPlaceable, type PlaceableEntry } from './noteMatch'
import { NotesSection, type NotesSectionProps } from './NotesSection'
import { openOnClick } from './secondClick'
import { SkippedEntries } from './SkippedEntries'
import { NoMatch, ShowMore } from './VaultFound'
import { filtersOn, foundNotes, SECTION_NAMES, shownRows, topSpell, VAULT_BAR, VAULT_LEAST, VAULT_SECTIONS, vaultGroups, type VaultFilters, type VaultFind, type VaultGroup, type VaultRow, type VaultSection, withoutFilters } from './vaultSections'

const ICONS: Record<VaultSection, Icon> = { All: StackIcon, Note: NotebookIcon, 'Stat Block': SkullIcon, Spell: SparkleIcon, 'Lair Actions': CastleTurretIcon, Condition: TagIcon }

/** The search's name and hint in each section, over what it looks in. */
const SEARCHES: Record<VaultSection, { label: string; hint: string }> = {
  All: { label: 'Search the Vault', hint: 'Search everything' },
  Note: { label: 'Search Notes', hint: 'Name or folder' },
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

/** A dragged row carries its Stat Block's id as this, so nothing but the Map takes it (a Note's row in the tree carries text). */
const DRAG_TYPE = 'application/x-dnd-splitter-stat-block'

/**
 * The Vault (GLOSSARY, #396): a narrow window over the Map that lists what the DM keeps, a section for each kind. It moves
 * by its header, resizes by its corner, folds to its title bar (#400), and is stacked with the Item windows its rows open. Its
 * search (#397) is over the section that shows, and Stat Blocks and Spells have the Library drawer's filters.
 */
export function Vault({ vault, entries, library, notes, filters, onFiltersChange, recentSpells, onPlace, onDrag }: {
  vault: VaultState
  /** Every item of the Library. */
  entries: readonly LibraryEntry[]
  /** Those entries' Library: what of it can't be read. Null until it was read. */
  library: LibraryView | null
  /** What its Notes section needs; the same object while nothing in it changes, as that section is drawn again with it. */
  notes: Omit<NotesSectionProps, 'hidden' | 'search'>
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
  const list = useRef<HTMLDivElement>(null)
  // Another section starts at its top, and what is found at its best match.
  useLayoutEffect(() => void (list.current!.scrollTop = 0), [listed.section, listed.find.query, listed.find.filters])
  const [statBlocks, spells] = useMemo(() => [entries.flatMap((e) => (e.kind === 'Stat Block' ? [e.statBlock] : [])), entries.flatMap((e) => (e.kind === 'Spell' ? [e.spell] : []))], [entries])
  const all = listed.section === 'All'
  const { entries: files, error: noFiles } = notes.list
  const hits = useMemo(() => foundNotes(files, listed.find.query), [files, listed.find.query])
  const groups = useMemo(() => vaultGroups(entries, listed.section, listed.find, library ? skippedIn(library) : {}), [entries, listed, library])
  // The Notes are one of the kinds that make room for each other in a search of All.
  const [shownNotes, ...short] = useMemo(() => shownRows<unknown>([{ rows: (all && hits) || [] }, ...groups], all && hits !== null).map((rows) => rows.length), [groups, hits, all])
  const findAll = useCallback(() => setQuery(''), [])
  const notesSearch = useMemo(() => hits && { query: listed.find.query, hits, short: all ? shownNotes : hits.length, onEnd: findAll }, [hits, listed.find.query, all, shownNotes, findAll])
  // A search of All leaves the Notes out without a hit, but not that their folder can't be read, as for skipped entries.
  const showsNotes = listed.section === 'Note' || (all && (!hits || hits.length > 0 || (noFiles !== null && notes.folder !== null)))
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
      quiet={vault.quiet}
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
      <div className="vault-rows" ref={list}>
        {library && all && hits?.length === 0 && groups.every((g) => !g.rows.length) && <NoMatch what="Nothing in the Vault matches" query={listed.find.query} />}
        {/* Kept while another section shows, with its folded folders. */}
        <NotesSection hidden={!showsNotes} search={notesSearch} {...notes} />
        <Rows key={listed.section} groups={groups} short={short} library={library} {...listed} onFiltersChange={onFiltersChange} onOpen={onOpen} onPlace={onPlace} onDrag={onDrag} />
      </div>
    </FloatingBox>
  )
}

/** The entries of each kind that could not be read. A Custom Condition that can't be is not reported anywhere. */
const skippedIn = (library: LibraryView) => ({ 'Stat Block': library.entryErrors, Spell: library.spellErrors, 'Lair Actions': library.lairActionErrors })

/** The rows of a section of the Library that `find` finds, each kind under its heading, the first `short` of each until the DM asks for more. Apart from the window, so moving that never draws hundreds of them again. */
const Rows = memo(function Rows({ groups, short, library, section, find: { query, filters }, onFiltersChange, ...actions }: {
  groups: readonly VaultGroup[]
  short: readonly number[]
  library: LibraryView | null
  section: VaultSection
  find: VaultFind
  onFiltersChange: ChangeFilters
} & RowActions) {
  const filtered = filtersOn(filters, section) > 0
  // Said once for All, whose kinds without a hit show only for their skipped entries.
  const all = section === 'All'
  const narrowed = filtered || query.trim() !== ''
  // The kinds the DM asked for the rest of; another search starts short again.
  const [more, setMore] = useState<{ query: string; kinds: readonly LibraryKind[] }>({ query, kinds: [] })
  const open = more.query === query ? more.kinds : []
  return (
    <>
      {groups.map(({ kind, rows, total, skipped }, i) => (
        <section key={kind} aria-label={SECTION_NAMES[kind]}>
          <h3>
            {SECTION_NAMES[kind]} <span>{narrowed ? `${rows.length} of ${total}` : rows.length}</span>
          </h3>
          <SkippedEntries errors={skipped} one={kind} many={SECTION_NAMES[kind]} />
          {total === 0 && library && !library.error && <p className="muted small">None yet. Make or import some in the Library.</p>}
          {!all && total > 0 && !rows.length && <NoMatch what={`No ${kind} ${kind === 'Lair Actions' ? 'match' : 'matches'}`} query={query} onClear={filtered ? () => onFiltersChange((now) => withoutFilters(now, section)) : undefined} />}
          <ul className="list vault-list">
            {(open.includes(kind) ? rows : rows.slice(0, short[i])).map((row) => (
              <Row key={row.entry.id} row={row} {...actions} />
            ))}
          </ul>
          <ShowMore open={open.includes(kind)} rest={rows.length - short[i]} onChange={(on) => setMore({ query, kinds: on ? [...open, kind] : open.filter((k) => k !== kind) })} />
        </section>
      ))}
    </>
  )
})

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
        onClick={(e) => openOnClick(e, (how) => onOpen(entry, how))}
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
