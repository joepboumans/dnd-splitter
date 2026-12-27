import { ArrowsClockwiseIcon, ArrowsDownUpIcon, CaretDownIcon, CaretUpIcon, CastleTurretIcon, DotsSixIcon, ImageIcon, ListPlusIcon, MapPinIcon, NotebookIcon, PlusIcon, PuzzlePieceIcon, SkullIcon, SparkleIcon, StackIcon, TagIcon, WarningIcon, XIcon, type Icon } from '@phosphor-icons/react'
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { DAMAGE_TYPES, damageColour } from '../../../core/areaEffects'
import { isFiveECondition } from '../../../core/conditions'
import { capitalise } from '../../../core/library'
import type { LibraryFeatureTemplate } from '../../../core/libraryFeatureTemplates'
import type { LibraryEntry, LibraryKind } from '../../../core/libraryRefs'
import type { LibraryView } from '../../../shared/api'
import { IconPreview } from './ConditionIconPreview'
import { FloatingBox } from './FloatingBox'
import { useFloatingRoom } from './floatingRoom'
import { IconTick } from './IconTick'
import { newItemName, type ItemKind } from './itemWindowList'
import type { VaultState } from './ItemWindows'
import { AddedToLair, type LairList } from './LairActionsCard'
import { LibraryFiltersPanel, SpellFiltersPanel } from './LibraryFiltersPanel'
import { LibraryFolder, LibraryTransfer } from './LibraryTransfer'
import { markerColour } from './mapColoursContext'
import { textureSummary } from './MarkerTextureCard'
import { isPlaceable, type PlaceableEntry } from './noteMatch'
import { NotesSection, type NotesSectionProps } from './NotesSection'
import { openOnClick } from './secondClick'
import { SkippedEntries } from './SkippedEntries'
import { imageWarning } from './StatBlockDetails'
import { SECTION_LABELS } from './StatBlockEditor'
import { MarkerTexturePreview } from './TextureSheet'
import type { LibraryShelf } from './useLibrary'
import { NoMatch, ShowMore } from './VaultFound'
import { filtersOn, foundNotes, foundTemplates, lairsOnStatBlocks, SECTION_NAMES, shownRows, topSpell, VAULT_BAR, VAULT_LEAST, VAULT_SECTIONS, VAULT_SUPPORT, vaultGroups, type LairOnStatBlock, type VaultFilters, type VaultFind, type VaultGroup, type VaultRow, type VaultSection, withoutFilters } from './vaultSections'

const ICONS: Record<VaultSection, Icon> = {
  All: StackIcon,
  Note: NotebookIcon,
  'Stat Block': SkullIcon,
  Spell: SparkleIcon,
  'Lair Actions': CastleTurretIcon,
  Condition: TagIcon,
  'Feature Template': PuzzlePieceIcon,
  'Marker Texture': ImageIcon,
  Transfer: ArrowsDownUpIcon,
}

/** The search's name and hint in each section, over what it looks in; none where there is nothing to search. */
const SEARCHES: Partial<Record<VaultSection, { label: string; hint: string }>> = {
  All: { label: 'Search the Vault', hint: 'Search everything' },
  Note: { label: 'Search Notes', hint: 'Name or folder' },
  'Stat Block': { label: 'Search Stat Blocks', hint: 'Name or type' },
  Spell: { label: 'Spell search', hint: 'Name, shape, damage or source' },
  'Lair Actions': { label: 'Search Lair Actions', hint: 'Name or what happens' },
  Condition: { label: 'Search Conditions', hint: 'Name or description' },
  'Feature Template': { label: 'Search Feature Templates', hint: 'Name or text' },
}

/** The sections whose items the DM can make a new one of. A Marker Texture is there for every damage type. */
const MAKES: Partial<Record<VaultSection, ItemKind>> = { 'Stat Block': 'Stat Block', Spell: 'Spell', 'Lair Actions': 'Lair Actions', Condition: 'Condition', 'Feature Template': 'Feature Template' }

/** What a section without any item says; a Spell and a Condition there always are. */
const NONE_YET: Partial<Record<LibraryKind, string>> = {
  'Stat Block': 'None yet. Make one with +, or bring some in at Import and export.',
  'Lair Actions': 'None yet. Make a list with + to add it to the Lair of any Project.',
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
  onOpen: (item: { kind: ItemKind; id: string }, how: { keep: boolean }) => void
  /** Starts placing it: its Tokens, or a Spell's area. */
  onPlace: (entry: PlaceableEntry) => void
  /** The Stat Block (its id) whose row the DM drags, or null once that ends. */
  onDrag: (statBlockId: string | null) => void
  /** Copies lair actions into this Project's Lair. */
  onAddToLair: (list: LairList) => void
  /** Ticks a Stat Block (its id) to export, or takes the tick off. */
  onTick: (statBlockId: string) => void
}

/** What the rows say about their items beside what is in the Library's list. */
interface RowMarks {
  /** The uploaded Condition Icons, by Condition. */
  conditionIcons: Readonly<Record<string, string | undefined>>
  /** What is wrong with a Stat Block's Token Image, by its id. */
  warnings: Readonly<Record<string, string>>
  /** The Stat Block the DM places Tokens of, by its id. */
  placingId: string | null
  /** The Stat Blocks ticked for export, while the DM chooses them. */
  chosen: ReadonlySet<string> | null
}

/** A dragged row carries its Stat Block's id as this, so nothing but the Map takes it (a Note's row in the tree carries text). */
const DRAG_TYPE = 'application/x-dnd-splitter-stat-block'

/**
 * The Vault (GLOSSARY, #396): a narrow window over the Map that lists what the DM keeps, a section for each kind. It moves
 * by its header, resizes by its corner, folds to its title bar (#400), and is stacked with the Item windows its rows open. Its
 * search (#397) is over the section that shows, and Stat Blocks and Spells have filters. New items are made in an Item window
 * too, so the Vault stays a list (#398). After the sections come the supporting items: the DM's own Feature Templates, the
 * Marker Textures, and the Library's import, export and folder.
 */
export function Vault({ vault, entries, shelf, notes, filters, onFiltersChange, recentSpells, casterName, placingId, onPlace, onDrag, onReload, onChooseFolder }: {
  vault: VaultState
  /** Every item of the Library. */
  entries: readonly LibraryEntry[]
  /** Those entries' Library, and what changes it. */
  shelf: LibraryShelf
  /** What its Notes section needs; the same object while nothing in it changes, as that section is drawn again with it. */
  notes: Omit<NotesSectionProps, 'hidden' | 'search'>
  /** Held by the DM View, so they last until the app restarts. */
  filters: VaultFilters
  onFiltersChange: ChangeFilters
  recentSpells: readonly string[]
  /** Who a Spell placed now is cast from; null when it follows the mouse. */
  casterName: string | null
  placingId: string | null
  /** Reads library.json again. */
  onReload: () => void
  /** Picks another Library folder. */
  onChooseFolder: () => void
} & Pick<RowActions, 'onPlace' | 'onDrag'>) {
  const { library, onAddToLair } = shelf
  const { folded, openItem } = vault
  const place = vault.box!
  const onOpen = useCallback<RowActions['onOpen']>(({ kind, id }, how) => openItem({ kind, id }, how), [openItem])
  /** The Stat Blocks ticked for export, or null when the DM is not choosing. */
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null)
  const onTick = useCallback(
    (id: string) =>
      setChosen((now) => {
        const next = new Set(now)
        if (!next.delete(id)) next.add(id)
        return next
      }),
    [],
  )
  // Those of another Library are not in this one.
  useEffect(() => setChosen(null), [library?.folder])
  /** The lair actions last added to the Lair from a row. */
  const [added, setAdded] = useState<string | null>(null)
  const addToLair = useCallback<RowActions['onAddToLair']>((list) => void onAddToLair(list).then((ok) => ok && setAdded(list.name)), [onAddToLair])
  const Caret = folded ? CaretDownIcon : CaretUpIcon
  const box = useRef<HTMLElement>(null)
  const [query, setQuery] = useState('')
  const recent = useSameList(recentSpells)
  const find = useMemo<VaultFind>(() => ({ query, filters, recent }), [query, filters, recent])
  const { section } = vault
  // The buttons and the search answer at once, and the rows, maybe hundreds, follow without holding up a frame.
  const listed = useDeferredValue(useMemo(() => ({ section, find }), [section, find]))
  useEffect(() => setAdded(null), [section])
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
  const onStatBlocks = useMemo(() => (listed.section === 'Lair Actions' ? lairsOnStatBlocks(entries, listed.find.query) : []), [entries, listed])
  const { fiveEIcons, imageFailures } = shelf
  const conditionIcons = useMemo(() => ({ ...fiveEIcons, ...Object.fromEntries((library?.customConditions ?? []).map((c) => [c.name, c.icon])) }), [fiveEIcons, library])
  const warnings = useMemo(
    () =>
      Object.fromEntries(
        (library?.statBlocks ?? []).flatMap((s) => {
          const warning = imageWarning(s, imageFailures[s.id])
          return warning ? [[s.id, warning]] : []
        }),
      ),
    [library, imageFailures],
  )
  const ticks = listed.section === 'Stat Block' ? chosen : null
  const marks = useMemo<RowMarks>(() => ({ conditionIcons, warnings, placingId, chosen: ticks }), [conditionIcons, warnings, placingId, ticks])
  const search = SEARCHES[section]
  const makes = library && !library.error ? MAKES[section] : undefined
  const goTo = (to: VaultSection) => vault.change({ section: to })
  // Its first place is at the right edge, so beside whatever is open under the Dock, or it would hide that.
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
        {[...VAULT_SECTIONS, ...VAULT_SUPPORT].map((to) => {
          const Icon = ICONS[to]
          const name = SECTION_NAMES[to]
          const on = filtersOn(filters, to)
          const filtered = on ? `${on} filter${on === 1 ? '' : 's'} on` : undefined
          return (
            <button key={to} className={`icon${to === section ? ' active' : ''}${on ? ' filtered' : ''}${to === VAULT_SUPPORT[0] ? ' support' : ''}`} aria-label={name} aria-description={filtered} aria-pressed={to === section} title={filtered ? `${name}\n${filtered}` : name} onClick={() => goTo(to)}>
              <Icon size={18} />
            </button>
          )
        })}
      </div>
      {search && <div className="vault-find">
        <div className="row">
          <input
            type="search"
            aria-label={search.label}
            placeholder={search.hint}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || section !== 'Spell') return
              e.preventDefault()
              const top = topSpell(entries, find)
              if (top) onPlace(top)
            }}
          />
          {makes && (
            <button className="icon" aria-label={newItemName(makes)} title={newItemName(makes)} onClick={() => openItem({ kind: makes, id: null }, { keep: false })}>
              <PlusIcon size={16} />
            </button>
          )}
          {section !== 'Note' && <ReloadButton onReload={onReload} />}
        </div>
        {section === 'Stat Block' && <LibraryFiltersPanel statBlocks={statBlocks} filters={filters.statBlocks} onChange={(statBlocks) => onFiltersChange((now) => ({ ...now, statBlocks }))} />}
        {section === 'Spell' && <SpellFiltersPanel spells={spells} filters={filters.spells} onChange={(spells) => onFiltersChange((now) => ({ ...now, spells }))} />}
        {section === 'Spell' && <p className="muted small vault-caster">{casterName ? <>Cast from <strong>{casterName}</strong>.</> : 'No caster: it follows the mouse.'}</p>}
        {section === 'Stat Block' && chosen && (
          <div className="row wrap vault-choosing" role="group" aria-label="Choose Stat Blocks to export">
            <span>{`${chosen.size} chosen`}</span>
            <button className="small" title="Tick every Stat Block the search and filters show" onClick={() => setChosen(new Set([...chosen, ...groups.flatMap((g) => g.rows.map((r) => r.entry.id))]))}>
              Tick all shown
            </button>
            <button className="small primary" title="Back to Import and export, to export them" onClick={() => goTo('Transfer')}>
              Done
            </button>
          </div>
        )}
        {added && <AddedToLair name={added} />}
      </div>}
      {library?.error && <p className="small error vault-error">{library.error}</p>}
      <div className="vault-rows" ref={list}>
        {library && all && hits?.length === 0 && groups.every((g) => !g.rows.length) && <NoMatch what="Nothing in the Vault matches" query={listed.find.query} />}
        {/* Kept while another section shows, with its folded folders. */}
        <NotesSection hidden={!showsNotes} search={notesSearch} {...notes} />
        <Rows
          key={listed.section}
          groups={groups}
          short={short}
          library={library}
          {...listed}
          onFiltersChange={onFiltersChange}
          onStatBlocks={onStatBlocks}
          marks={marks}
          onOpen={onOpen}
          onPlace={onPlace}
          onDrag={onDrag}
          onAddToLair={addToLair}
          onTick={onTick}
        />
        {library && listed.section === 'Feature Template' && <TemplateRows library={library} query={listed.find.query} onOpen={onOpen} />}
        {library && listed.section === 'Marker Texture' && <TextureRows textures={shelf.damageTypeTextures} onOpen={onOpen} />}
        {/* Kept while another section shows, with what an import or export said. */}
        <section aria-label="Import and export" hidden={listed.section !== 'Transfer'} className="vault-transfer">
          <h3>Import and export</h3>
          <LibraryFolder folder={library?.folder ?? null} onChoose={onChooseFolder}>
            <ReloadButton onReload={onReload} />
          </LibraryFolder>
          {library && !library.error && (
            <LibraryTransfer
              onImported={shelf.onChange}
              chosen={chosen}
              onChoose={(on) => {
                setChosen(on ? (chosen ?? new Set()) : null)
                if (on) goTo('Stat Block')
              }}
              onExported={() => setChosen(null)}
            />
          )}
        </section>
      </div>
    </FloatingBox>
  )
}

/** Reads library.json again after the DM edited it. */
const ReloadButton = ({ onReload }: { onReload: () => void }) => (
  <button className="icon" aria-label="Reload Library" title={`Reload\nRead library.json again after editing it`} onClick={onReload}>
    <ArrowsClockwiseIcon size={16} />
  </button>
)

/** The entries of each kind that could not be read. A Custom Condition that can't be is not reported anywhere. */
const skippedIn = (library: LibraryView) => ({ 'Stat Block': library.entryErrors, Spell: library.spellErrors, 'Lair Actions': library.lairActionErrors })

/** The rows of a section of the Library that `find` finds, each kind under its heading, the first `short` of each until the DM asks for more. Apart from the window, so moving that never draws hundreds of them again. */
const Rows = memo(function Rows({ groups, short, library, section, find: { query, filters }, onFiltersChange, onStatBlocks, marks, ...actions }: {
  groups: readonly VaultGroup[]
  short: readonly number[]
  library: LibraryView | null
  section: VaultSection
  find: VaultFind
  onFiltersChange: ChangeFilters
  /** In the Lair Actions section: the Stat Blocks that have some too. */
  onStatBlocks: readonly LairOnStatBlock[]
  marks: RowMarks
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
          {total === 0 && library && !library.error && <p className="muted small">{all ? 'None yet.' : NONE_YET[kind]}</p>}
          {!all && total > 0 && !rows.length && <NoMatch what={`No ${kind} ${kind === 'Lair Actions' ? 'match' : 'matches'}`} query={query} onClear={filtered ? () => onFiltersChange((now) => withoutFilters(now, section)) : undefined} />}
          <ul className="list vault-list">
            {(open.includes(kind) ? rows : rows.slice(0, short[i])).map((row) => (
              <Row key={row.entry.id} row={row} alone={!all} lair={row.entry.kind === 'Lair Actions' ? row.entry.lairActions : null} {...marksOf(row, marks)} {...actions} />
            ))}
          </ul>
          <ShowMore open={open.includes(kind)} rest={rows.length - short[i]} onChange={(on) => setMore({ query, kinds: on ? [...open, kind] : open.filter((k) => k !== kind) })} />
        </section>
      ))}
      {onStatBlocks.length > 0 && (
        <section aria-label="Lair actions on Stat Blocks">
          <h3>
            On Stat Blocks <span>{onStatBlocks.length}</span>
          </h3>
          <ul className="list vault-list">
            {onStatBlocks.map(({ row, lair }) => (
              <Row key={row.entry.id} row={row} alone={false} lair={lair} {...marksOf(row, marks)} {...actions} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
})

/** The Feature Templates that match the search. */
function TemplateRows({ library, query, onOpen }: { library: LibraryView; query: string } & Pick<RowActions, 'onOpen'>) {
  const all = library.featureTemplates
  const found = useMemo<LibraryFeatureTemplate[]>(() => foundTemplates(all, query), [all, query])
  return (
    <section aria-label="Feature Templates">
      <h3>
        Feature Templates <span>{query.trim() ? `${found.length} of ${all.length}` : all.length}</span>
      </h3>
      <SkippedEntries errors={library.featureTemplateErrors} one="Feature Template" />
      {all.length === 0 && !library.error && <p className="muted small">None of your own yet. Make one with +, or keep one with "Save as template" in a Stat Block's "Add from Library…".</p>}
      {all.length > 0 && !found.length && <NoMatch what="No Feature Template matches" query={query} />}
      <ul className="list vault-list">
        {found.map((t) => (
          <li key={t.index}>
            <PuzzlePieceIcon size={14} className="muted" aria-hidden />
            <RowButton title={t.name} about={SECTION_LABELS[t.section]} onOpen={(how) => onOpen({ kind: 'Feature Template', id: String(t.index) }, how)} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The damage types, each with the outline its Effect Markers have. */
function TextureRows({ textures, onOpen }: { textures: LibraryShelf['damageTypeTextures'] } & Pick<RowActions, 'onOpen'>) {
  return (
    <section aria-label="Marker Textures">
      <h3>
        Marker Textures <span>{DAMAGE_TYPES.length}</span>
      </h3>
      <p className="muted small">The animated outline of Effect Markers, by damage type. Click one to choose another, its colour, or to upload your own.</p>
      <ul className="list vault-list vault-textures">
        {DAMAGE_TYPES.map((type) => (
          <li key={type}>
            <MarkerTexturePreview label={`${capitalise(type)} texture`} source={textures[type] ?? type} />
            <RowButton title={capitalise(type)} about={textureSummary(textures[type])} onOpen={(how) => onOpen({ kind: 'Marker Texture', id: type }, how)} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The part of a row that opens its item. */
function RowButton({ title, about, more = '', recent = false, builtIn = false, onOpen }: { title: string; about: string; more?: string; recent?: boolean; builtIn?: boolean; onOpen: (how: { keep: boolean }) => void }) {
  return (
    <button className="vault-row" aria-label={`Open ${title}`} title={`${title}\n${about}\nClick to open it, double-click or Ctrl+click to keep it open${more}`} onClick={(e) => openOnClick(e, onOpen)}>
      <span className="name">{title}</span>
      {recent && <span className="recent muted small">recent</span>}
      {builtIn && <span className="built-in">Built-in</span>}
      <span className="about muted small">{about}</span>
    </button>
  )
}

/** Those of `marks` that are about this row, so a mark on one row does not draw the others again. */
const marksOf = ({ entry: { kind, id } }: VaultRow, { conditionIcons, warnings, placingId, chosen }: RowMarks) => ({
  icon: kind === 'Condition' ? conditionIcons[id] : undefined,
  warning: kind === 'Stat Block' ? warnings[id] : undefined,
  placing: kind === 'Stat Block' && id === placingId,
  ticked: chosen && kind === 'Stat Block' ? chosen.has(id) : null,
})

/** What stands before a row's name: its kind, or among its own kind only what tells it from the others. */
function RowMark({ entry, alone, icon }: { entry: LibraryEntry; alone: boolean; icon: string | undefined }) {
  if (alone && entry.kind === 'Stat Block') return <span className="token-swatch" style={{ background: entry.statBlock.colour ?? 'var(--muted)' }} />
  if (alone && entry.kind === 'Spell') return <span className="token-swatch" style={{ background: markerColour(damageColour(entry.spell.damageType)) }} title={entry.spell.damageType ?? 'No damage type'} />
  if (alone && entry.kind === 'Condition') return <IconPreview target={!entry.custom && isFiveECondition(entry.id) ? { kind: '5e', condition: entry.id } : { kind: 'custom', name: entry.name }} icon={icon} />
  const Icon = ICONS[entry.kind]
  return <Icon size={14} className="muted" aria-hidden />
}

const Row = memo(function Row({ row: { entry, title, about, builtIn, recent }, alone, lair, icon, warning, placing, ticked, onOpen, onPlace, onDrag, onAddToLair, onTick }: {
  row: VaultRow
  /** It stands among its own kind only. */
  alone: boolean
  /** What Add to Lair on it adds; null for a row without. */
  lair: LairList | null
} & ReturnType<typeof marksOf> & RowActions) {
  // In the Lair Actions section a Stat Block is there for its lair actions.
  const places = isPlaceable(entry) && !lair
  const drags = entry.kind === 'Stat Block' && places
  const startDrag = (e: DragEvent) => {
    e.dataTransfer.setData(DRAG_TYPE, entry.id)
    e.dataTransfer.effectAllowed = 'copy'
    // Fading the Vault at once would end the drag: clicks then go through the row being dragged.
    setTimeout(() => onDrag(entry.id))
  }
  return (
    <li draggable={drags} className={ticked ? 'picked' : undefined} onDragStart={drags ? startDrag : undefined} onDragEnd={drags ? () => onDrag(null) : undefined}>
      {ticked !== null && (
        <button className="toggle icon small" aria-label={`Export ${title}`} aria-pressed={ticked} onClick={() => onTick(entry.id)}>
          <IconTick ticked={ticked} />
        </button>
      )}
      <RowMark entry={entry} alone={alone} icon={icon} />
      <RowButton title={title} about={about} recent={recent} builtIn={builtIn} more={drags ? '. Drag it onto the Map to place one Token' : ''} onOpen={(how) => onOpen(entry, how)} />
      {warning && (
        <span className="error vault-warning" role="img" title={warning} aria-label={warning}>
          <WarningIcon size={14} />
        </span>
      )}
      {lair && (
        <button className="icon small" aria-label={`Add ${title} to the Lair`} title={`Add to Lair\nCopy these lair actions into this Project's Lair`} onClick={() => onAddToLair(lair)}>
          <ListPlusIcon size={14} />
        </button>
      )}
      {places && (
        <button
          className={`icon small${placing ? ' active' : ''}`}
          aria-pressed={drags ? placing : undefined}
          aria-label={`Place ${title}`}
          title={`Place ${title}\nThen click the Map${drags ? ': each click places a Token (Shift: Off-Grid). Esc stops.' : '. Esc cancels.'}`}
          onClick={() => onPlace(entry)}
        >
          <MapPinIcon size={14} />
        </button>
      )}
    </li>
  )
})
