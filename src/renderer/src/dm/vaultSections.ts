// The Vault (GLOSSARY, ADR-0038, #396): what each of its sections lists and finds (#397), and where it first opens. Pure; Vault.tsx draws
// it, and useItemWindows holds it beside the Item windows, which it is stacked with.
import { activeFilterCount, byNameMatch, filterStatBlocks, NO_FILTERS, searchStatBlocks, wordMatcher, type LibraryEntryError, type LibraryFilters, type Spell } from '../../../core/library'
import type { LibraryFeatureTemplate } from '../../../core/libraryFeatureTemplates'
import { searchLairActions, type LairActions } from '../../../core/libraryLairActions'
import { LIBRARY_KINDS, type LibraryEntry, type LibraryKind } from '../../../core/libraryRefs'
import { activeSpellFilterCount, filterSpells, NO_SPELL_FILTERS, searchSpells, spellKey, spellTitle, type SpellFilters } from '../../../core/spells'
import type { Rect } from '../../../core/types'
import { VAULT_SECTIONS, VAULT_SUPPORT, type VaultSection } from '../../../core/windowArrangement'
import type { NoteEntry } from '../../../shared/api'
import type { FloatRect } from '../../../shared/floatRect'
import { levelLabel } from './characterSheetParts'
import { VAULT_FIRST } from './freeArea'
import { MARGIN } from './hotbarPlace'
import { dirOf, shownName } from './noteFiles'
import { spellLines, spellSummary } from './spellSearch'
import { SIZE_NAMES } from './StatBlockView'

export { VAULT_SECTIONS, VAULT_SUPPORT, type VaultSection }

/** What a kind's section and its heading are called. */
export const SECTION_NAMES: Record<VaultSection, string> = { All: 'All', Note: 'Notes', 'Stat Block': 'Stat Blocks', Spell: 'Spells', 'Lair Actions': 'Lair Actions', Condition: 'Conditions', 'Feature Template': 'Feature Templates', 'Marker Texture': 'Marker Textures', Transfer: 'Import and export' }

/** The Vault's window. Closed, it keeps its section and place for the next time. */
export interface VaultWindow {
  open: boolean
  /** Only its title bar shows (#400). `box` keeps the size it unfolds to. */
  folded: boolean
  section: VaultSection
  /** Its place and size as the DM left it; null until it first opens. */
  box: FloatRect | null
  /** Its place in the stack of the Item windows (`ItemWindow.z`). */
  z: number
  /** It came back with its Project (#401), without taking the focus. */
  quiet?: boolean
}

export const CLOSED_VAULT: VaultWindow = { open: false, folded: false, section: 'All', box: null, z: 0 }

/** After the key or button of `section` (J for the Notes): opens or unfolds the Vault there, or closes it when that shows; without one (L), at the section it was last. */
export function toggledSection({ open, folded, section: shown }: VaultWindow, section = shown): Pick<VaultWindow, 'open' | 'folded' | 'section'> {
  const shows = open && !folded && section === shown
  return { open: !shows, folded: false, section }
}

/** The least it can be used at. */
export const VAULT_LEAST = { w: 280, h: 220 }
/** How high it is folded: its title bar with the borders. */
export const VAULT_BAR = 38
/** In a DM View narrower than this it folds by itself when an item opens from it, to leave the Map in sight. */
export const VAULT_FOLDS_UNDER = 1600

/** Where it first opens: at the right of the `free` area, ending above the Send box, whose top is at `sendBox`. */
export function firstVaultBox(free: Rect, sendBox: number | null): FloatRect {
  const w = Math.min(VAULT_FIRST.w, free.width - 2 * MARGIN)
  const y = free.y + MARGIN
  const bottom = Math.min(free.y + free.height, sendBox ?? Infinity) - MARGIN
  return { x: free.x + free.width - MARGIN - w, y, w, h: Math.min(VAULT_FIRST.h, bottom - y) }
}

export interface VaultRow {
  entry: LibraryEntry
  /** Its name; a Spell's with its source when another has the same name. */
  title: string
  /** What it is, in short. */
  about: string
  /** What else the tooltip says of it: a Spell's casting time, range, save and duration; '' without any. */
  details: string
  /** A Spell that comes with the app. */
  builtIn: boolean
  /** One of the Recent Spells, listed first while the search is empty. */
  recent: boolean
}

/** The filters of the two sections that have them. All does not follow them: it has everything. */
export interface VaultFilters {
  statBlocks: LibraryFilters
  spells: SpellFilters
}
export const NO_VAULT_FILTERS: VaultFilters = { statBlocks: NO_FILTERS, spells: NO_SPELL_FILTERS }

/** How many filters are on in `section`. */
export const filtersOn = (filters: VaultFilters, section: VaultSection): number =>
  section === 'Stat Block' ? activeFilterCount(filters.statBlocks) : section === 'Spell' ? activeSpellFilterCount(filters.spells) : 0

/** The filters with those of `section` off. */
export const withoutFilters = (filters: VaultFilters, section: VaultSection): VaultFilters =>
  section === 'Stat Block' ? { ...filters, statBlocks: NO_FILTERS } : section === 'Spell' ? { ...filters, spells: NO_SPELL_FILTERS } : filters

/** What the DM looks for in the Vault. */
export interface VaultFind {
  query: string
  filters: VaultFilters
  /** The Project's Recent Spells. */
  recent: readonly string[]
}
export const FIND_ALL: VaultFind = { query: '', filters: NO_VAULT_FILTERS, recent: [] }

const actionCount = ({ length }: { length: number }) => `${length} action${length === 1 ? '' : 's'}`

function aboutOf(entry: LibraryEntry): string {
  switch (entry.kind) {
    case 'Stat Block':
      return `${SIZE_NAMES[entry.statBlock.size]} · AC ${entry.statBlock.ac} · HP ${entry.statBlock.hp}`
    case 'Spell':
      return spellSummary(entry.spell, levelLabel)
    case 'Lair Actions':
      return actionCount(entry.lairActions.actions)
    case 'Condition':
      return entry.custom ? entry.description || 'Custom' : '5e'
  }
}

const detailsOf = (entry: LibraryEntry) => (entry.kind === 'Spell' ? spellLines(entry.spell).map((line) => line.join(' ')).join(' · ') : '')

/** What a row's tooltip starts with, a line each: what it is called, what it is, and what the row has no room for. */
export const rowTip = (title: string, about: string, details = ''): string => [title, about, details].filter(Boolean).join('\n')

/** That of a Library item's row outside the Vault, in Search all. */
export const entryTip = (title: string, entry: LibraryEntry): string => rowTip(title, aboutOf(entry), detailsOf(entry))

/** The Conditions with every word of `query` in their name or description, ignoring case, the best name first. */
function searchConditions(conditions: Extract<LibraryEntry, { kind: 'Condition' }>[], query: string) {
  const matches = wordMatcher(query)
  return conditions.filter((c) => matches(`${c.name}\n${c.description ?? ''}`)).sort(byNameMatch(query))
}

/**
 * The items of `kind` that `find` finds, the best name first.
 */
function found(entries: readonly LibraryEntry[], kind: LibraryKind, { query, filters, recent }: VaultFind): LibraryEntry[] {
  /** Searches the kind's own objects, and gives back the entries they came from. */
  const via = <T extends object>(own: (e: LibraryEntry) => T | null, search: (all: T[]) => T[]) => {
    const from = new Map(entries.flatMap((e) => (own(e) ? [[own(e)!, e] as const] : [])))
    return search([...from.keys()]).map((o) => from.get(o)!)
  }
  switch (kind) {
    case 'Stat Block':
      return via((e) => (e.kind === kind ? e.statBlock : null), (all) => filterStatBlocks(searchStatBlocks(all, query), filters.statBlocks))
    case 'Spell':
      return via((e) => (e.kind === kind ? e.spell : null), (all) => filterSpells(searchSpells(all, query, recent), filters.spells))
    case 'Lair Actions':
      return via((e) => (e.kind === kind ? e.lairActions : null), (all) => searchLairActions(all, query)).sort(byNameMatch(query))
    case 'Condition':
      return searchConditions(entries.filter((e) => e.kind === kind), query)
  }
}

/**
 * The Notes and other files `query` finds: every word in the name or the folder, ignoring case, the best name first. Null
 * without a search, when the Notes are their tree (NotesSection.tsx).
 */
export function foundNotes(entries: readonly NoteEntry[] | null, query: string): NoteEntry[] | null {
  if (!query.trim()) return null
  const matches = wordMatcher(query)
  const best = byNameMatch(query)
  return (entries ?? [])
    .filter((e) => !e.folder)
    .map((entry) => ({ entry, name: shownName(entry.path) }))
    .filter(({ entry, name }) => matches(`${name}\n${dirOf(entry.path)}`))
    .sort(best)
    .map(({ entry }) => entry)
}

export interface VaultGroup {
  kind: LibraryKind
  rows: VaultRow[]
  /** How many items of the kind there are, found or not. */
  total: number
  /** Its entries that could not be read. */
  skipped: readonly LibraryEntryError[]
}

/**
 * What `section` lists of the Library, of what `find` finds, each kind a group of its own; none for the Notes, which are a tree (NotesSection.tsx). All has every kind, whatever the filters of
 * their own sections; while searching only those with a hit or with `skipped` entries, which are named whatever it finds.
 */
export function vaultGroups(entries: readonly LibraryEntry[], section: VaultSection, find: VaultFind = FIND_ALL, skipped: Partial<Record<LibraryKind, readonly LibraryEntryError[]>> = {}): VaultGroup[] {
  // By name: comparing every Spell with every other takes long in a large Library.
  const namesakes = new Map<string, Spell[]>()
  for (const e of entries) if (e.kind === 'Spell') namesakes.set(spellKey(e.name), [...(namesakes.get(spellKey(e.name)) ?? []), e.spell])
  const titleOf = (entry: LibraryEntry) => (entry.kind === 'Spell' ? spellTitle(entry.spell, namesakes.get(spellKey(entry.name))!) : entry.name)
  const searching = find.query.trim() !== ''
  const recent = new Set(searching ? [] : find.recent.map(spellKey))
  const rowOf = (entry: LibraryEntry): VaultRow => {
    const spell = entry.kind === 'Spell'
    return { entry, title: titleOf(entry), about: aboutOf(entry), details: detailsOf(entry), builtIn: spell && entry.spell.kind === 'srd', recent: spell && recent.has(spellKey(entry.name)) }
  }
  const all = section === 'All'
  return LIBRARY_KINDS.filter((kind) => all || section === kind)
    .map((kind) => ({ kind, rows: found(entries, kind, all ? { ...find, filters: NO_VAULT_FILTERS } : find).map(rowOf), total: entries.filter((e) => e.kind === kind).length, skipped: skipped[kind] ?? [] }))
    .filter((g) => !all || !searching || g.rows.length > 0 || g.skipped.length > 0)
}

/** How many hits a kind shows while All is searched, so that the next kinds are in sight. */
const FEW = 4
/**
 * The rows each of `groups` shows: only its first few when `short`, as in a search of All. All of them when there are hits
 * in one kind only, or when the button for the rest would save no more than one row.
 */
export function shownRows<T>(groups: readonly { rows: readonly T[] }[], short: boolean): (readonly T[])[] {
  const several = groups.filter((g) => g.rows.length > 0).length > 1
  return groups.map(({ rows }) => (short && several && rows.length > FEW + 1 ? rows.slice(0, FEW) : rows))
}

/** The Spell that Enter in the Spell search places, or opens when it has no area: the first it lists. */
export const topSpell = (entries: readonly LibraryEntry[], find: VaultFind): LibraryEntry | null => found(entries, 'Spell', find)[0] ?? null

/** A Stat Block with lair actions of its own: the Lair section lists it too, to add those to the Lair (ADR-0031). */
export interface LairOnStatBlock {
  row: VaultRow
  lair: Pick<LairActions, 'name' | 'actions'>
}

/** The Stat Blocks with lair actions that `query` finds, by their name or what the actions do, as Lair Actions are. */
export function lairsOnStatBlocks(entries: readonly LibraryEntry[], query: string): LairOnStatBlock[] {
  const on = entries.flatMap((entry) => (entry.kind === 'Stat Block' && entry.statBlock.lairActions?.length ? [{ entry, id: entry.id, name: entry.name, actions: entry.statBlock.lairActions.map(({ name, text }) => ({ name, text })) }] : []))
  return searchLairActions(on, query)
    .sort(byNameMatch(query))
    .map(({ entry, name, actions }) => ({ row: { entry, title: name, about: actionCount(actions), details: '', builtIn: false, recent: false }, lair: { name, actions } }))
}

/** The Feature Templates with every word of `query` in their name or text, the best name first; as the file has them without one. */
export function foundTemplates(templates: readonly LibraryFeatureTemplate[], query: string): LibraryFeatureTemplate[] {
  if (!query.trim()) return [...templates]
  const matches = wordMatcher(query)
  return templates.filter((t) => matches(`${t.name}\n${t.template}`)).sort(byNameMatch(query))
}
