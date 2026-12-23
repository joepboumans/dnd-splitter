/**
 * PROTOTYPE (#355): the Vault, everything the DM keeps in one place: the Library's items plus the Project's Notes.
 * One list, laid out by its host (see WindowsProto.tsx). Never merged.
 */
import { BookOpen, FileText, FolderOpen, Image, Layers, MapPin, PictureInPicture2, Plus, Puzzle, RefreshCw, Search, Skull, Sparkles, Swords, Tag, X, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { spellCatalogue } from '../../../../core/areaEffects'
import { filterStatBlocks, type LibraryFilters, type Spell } from '../../../../core/library'
import type { LibraryEntry, LibraryKind } from '../../../../core/libraryRefs'
import { inTrash, noteName } from '../../../../core/notePins'
import { isImagePath } from '../../../../core/noteLinks'
import type { DmScreenModel } from '../../../../core/types'
import type { Dispatch, LibraryStatBlockView, LibraryView, NoteEntry } from '../../../../shared/api'
import { api } from '../../api'
import type { Ask } from '../dialogs'
import { FeatureTemplatesSection } from '../FeatureTemplates'
import { LibraryConditionsTab } from '../LibraryConditionsTab'
import { StatBlockDetails } from '../LibraryDrawer'
import { LibraryFiltersPanel } from '../LibraryFiltersPanel'
import { LairActionList, LairActionsEditor } from '../LibraryLairActionsTab'
import { SpellDetails } from '../LibrarySpellsTab'
import { LibraryTexturesTab } from '../LibraryTexturesTab'
import { LibraryTransfer } from '../LibraryTransfer'
import { NoteImage, NoteView } from '../NoteView'
import { NotesTree } from '../NotesTree'
import { SpellEditor } from '../SpellEditor'
import { spellSummary } from '../spellSearch'
import { SIZE_NAMES } from '../StatBlockView'
import { StatBlockEditor } from '../StatBlockEditor'
import { useNoteFile } from '../useNoteFile'

export type Section = 'All' | 'Note' | LibraryKind | 'Templates' | 'Textures' | 'Transfer'
const SECTIONS: { id: Section; label: string; icon: LucideIcon; extra?: true }[] = [
  { id: 'All', label: 'All', icon: Layers },
  { id: 'Note', label: 'Notes', icon: FileText },
  { id: 'Stat Block', label: 'Stat Blocks', icon: Skull },
  { id: 'Spell', label: 'Spells', icon: Sparkles },
  { id: 'Lair Actions', label: 'Lair Actions', icon: Swords },
  { id: 'Condition', label: 'Conditions', icon: Tag },
  { id: 'Templates', label: 'Feature Templates', icon: Puzzle, extra: true },
  { id: 'Textures', label: 'Marker Textures', icon: Image, extra: true },
  { id: 'Transfer', label: 'Import and export', icon: BookOpen, extra: true },
]
export const iconOf = (kind: string) => SECTIONS.find((s) => s.id === kind)?.icon ?? FileText

export type VaultItem = { kind: 'Note'; id: string; name: string; meta: string } | { kind: LibraryKind; id: string; name: string; meta: string; entry: LibraryEntry }
export const itemKey = (i: { kind: string; id: string }) => `${i.kind}:${i.id}`

/** The type a row dragged onto the Map carries; a Note's row carries its path, as the Notes tree's does. */
export const DRAG_STAT_BLOCK = 'application/x-vault-stat-block'

export interface VaultState {
  section: Section
  setSection: (s: Section) => void
  query: string
  setQuery: (q: string) => void
  selected: string | null
  setSelected: (key: string | null) => void
  adding: LibraryKind | null
  setAdding: (kind: LibraryKind | null) => void
}
export function useVaultState(): VaultState {
  const [section, setSectionState] = useState<Section>('All')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [adding, setAdding] = useState<LibraryKind | null>(null)
  const setSection = useCallback((s: Section) => (setSectionState(s), setAdding(null)), [])
  return { section, setSection, query, setQuery, selected, setSelected, adding, setAdding }
}

export interface VaultProps {
  state: VaultState
  model: DmScreenModel
  library: LibraryView
  entries: readonly LibraryEntry[]
  filters: LibraryFilters
  onFiltersChange: (f: LibraryFilters) => void
  placingId: string | null
  /** Opens an item where this layout opens items: the preview, a window or a tab. */
  onOpen: (item: VaultItem, inNew?: boolean) => void
  /** D: a double click opens an item and keeps it open. */
  onKeep: (key: string) => void
  onPlace: (s: LibraryStatBlockView) => void
  onPlaceSpell: (s: Spell) => void
  dispatch: Dispatch
  onLibraryChange: (l: LibraryView) => void
  onDirtyChange: (dirty: boolean) => void
  onError: (e: string | null) => void
  ask: Ask
  onChooseNotesFolder: () => void
  onNoteMoved: (from: string, to: string) => void
  filesAdded: { paths: string[] } | null
  onSearchAll: () => void
}

const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
function metaOf(e: LibraryEntry): string {
  if (e.kind === 'Stat Block') return `${SIZE_NAMES[e.statBlock.size]} · AC ${e.statBlock.ac} · HP ${e.statBlock.hp}`
  if (e.kind === 'Spell') return spellSummary(e.spell)
  if (e.kind === 'Lair Actions') return `${e.lairActions.actions.length} actions`
  return e.description ?? '5e condition'
}

export function useNoteEntries(folder: string | null) {
  const [notes, setNotes] = useState<NoteEntry[] | null>(null)
  const refresh = useCallback(async () => {
    const r = await api.listNotes()
    setNotes(r.ok ? r.value : null)
  }, [])
  useEffect(() => {
    void refresh()
    return api.onNotesListChanged(() => void refresh())
  }, [refresh, folder])
  return { notes, refresh }
}

export function VaultNav({ state, counts, labels }: { state: VaultState; counts: Record<string, number>; labels: boolean }) {
  return (
    <nav className={`vault-nav${labels ? '' : ' icons'}`} aria-label="Vault sections">
      {SECTIONS.map(({ id, label, icon: Icon, extra }) => (
        <button key={id} className={`${state.section === id ? 'active' : ''}${extra ? ' extra' : ''}`} aria-pressed={state.section === id} title={label} aria-label={label} onClick={() => state.setSection(id)}>
          <Icon size={16} />
          {labels && <span>{label}</span>}
          {labels && !extra && <span className="count">{counts[id] ?? 0}</span>}
        </button>
      ))}
    </nav>
  )
}

export function useVaultItems(entries: readonly LibraryEntry[], notes: NoteEntry[] | null) {
  return useMemo(() => {
    const items: VaultItem[] = [
      ...(notes ?? []).filter((n) => !n.folder && !inTrash(n.path)).map((n): VaultItem => ({ kind: 'Note', id: n.path, name: isImagePath(n.path) ? n.path.split('/').pop()! : noteName(n.path), meta: folderOf(n.path) || 'Note' })),
      ...entries.map((entry): VaultItem => ({ kind: entry.kind, id: entry.id, name: entry.name, meta: metaOf(entry), entry })),
    ]
    const counts: Record<string, number> = { All: items.length }
    for (const i of items) counts[i.kind] = (counts[i.kind] ?? 0) + 1
    return { items, counts }
  }, [entries, notes])
}

/** The search, then what the section holds: rows, the Notes tree, or one of the Library's own tables. */
export function VaultList({ items, notes, refreshNotes, ...p }: VaultProps & { items: VaultItem[]; notes: NoteEntry[] | null; refreshNotes: () => Promise<void> }) {
  const { state, library } = p
  const { section, query } = state
  const [chosen, setChosen] = useState<Set<string> | null>(null)
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const found = items.filter((i) => (section === 'All' || i.kind === section) && words.every((w) => `${i.name} ${i.meta} ${i.kind}`.toLowerCase().includes(w)))
  const kept = section === 'Stat Block' ? new Set(filterStatBlocks(library.statBlocks, p.filters).map((s) => s.id)) : null
  const shown = kept ? found.filter((i) => kept.has(i.id)) : found
  const searchable = section !== 'Templates' && section !== 'Textures' && section !== 'Transfer'
  const canAdd = section === 'Stat Block' || section === 'Spell' || section === 'Lair Actions'
  const row = (item: VaultItem) => <Row key={itemKey(item)} item={item} {...p} />

  if (state.adding) return <div className="vault-list"><NewItem {...p} /></div>
  return (
    <div className="vault-list">
      {searchable && (
        <div className="vault-search">
          <Search size={14} aria-hidden />
          <input type="search" aria-label="Search the Vault" placeholder={section === 'All' ? 'Search the whole Vault' : `Search ${SECTIONS.find((s) => s.id === section)!.label}`} value={query} onChange={(e) => state.setQuery(e.target.value)} />
          {canAdd && (
            <button className="icon small" aria-label={`New ${section}`} title={`New ${section}`} onClick={() => state.setAdding(section as LibraryKind)}>
              <Plus size={15} />
            </button>
          )}
          {section !== 'Note' && (
            <>
              <button className="icon small" aria-label="Reload Library" title="Read library.json again" onClick={() => void api.loadLibrary().then((r) => (r.ok ? p.onLibraryChange(r.library) : p.onError(r.error)))}><RefreshCw size={14} /></button>
            </>
          )}
        </div>
      )}
      {section === 'Stat Block' && <LibraryFiltersPanel statBlocks={library.statBlocks} filters={p.filters} onChange={p.onFiltersChange} />}
      <div className="vault-rows">
        {section === 'All' && !words.length
          ? SECTIONS.filter((s) => !s.extra && s.id !== 'All').map((s) => {
              const of = items.filter((i) => i.kind === s.id)
              return (
                <section key={s.id}>
                  <h3>
                    {s.label} <span className="muted">{of.length}</span>
                    {of.length > 4 && <button className="link small" onClick={() => state.setSection(s.id)}>Show all</button>}
                  </h3>
                  <ul className="list">{of.slice(0, 4).map(row)}</ul>
                  {s.id === 'Note' && !p.model.notesFolder && <button onClick={p.onChooseNotesFolder}><FolderOpen size={14} /> Choose Notes folder</button>}
                </section>
              )
            })
          : section === 'Note' && !words.length
            ? p.model.notesFolder
              ? <div className="vault-tree" onDoubleClick={(e) => (e.target as HTMLElement).closest('.notes-entry[aria-current]') && state.selected && p.onKeep(state.selected)}><NotesTree
                  key={p.model.notesFolder}
                  folder={p.model.notesFolder}
                  entries={notes}
                  current={state.selected?.startsWith('Note:') ? state.selected.slice(5) : null}
                  shown
                  onShow={() => {}}
                  onOpen={async (path) => (p.onOpen(items.find((i) => i.kind === 'Note' && i.id === path) ?? { kind: 'Note', id: path, name: noteName(path), meta: '' }), true)}
                  onSearch={p.onSearchAll}
                  onChooseFolder={p.onChooseNotesFolder}
                  ask={p.ask}
                  onError={p.onError}
                  refresh={refreshNotes}
                  filesAdded={p.filesAdded}
                  beforeMove={async () => true}
                  afterMove={p.onNoteMoved}
                /></div>
              : <div className="notes-missing"><p>This Project has no Notes folder yet.</p><button className="primary" onClick={p.onChooseNotesFolder}>Choose Notes folder</button></div>
            : section === 'Condition' && !words.length
              ? <LibraryConditionsTab library={library} reveal={null} fiveEIcons={p.model.fiveEIcons} onChanged={p.onLibraryChange} onError={p.onError} />
              : section === 'Templates'
                ? <FeatureTemplatesSection library={library} onDirtyChange={p.onDirtyChange} onChanged={p.onLibraryChange} />
                : section === 'Textures'
                  ? <LibraryTexturesTab textures={p.model.markerTextures.damageTypes} onDirtyChange={p.onDirtyChange} onChanged={p.onLibraryChange} onError={p.onError} />
                  : section === 'Transfer'
                    ? <LibraryTransfer onImported={p.onLibraryChange} chosen={chosen} onChoose={setChosen} shownIds={library.statBlocks.map((s) => s.id)} />
                    : <ul className="list">{shown.map(row)}</ul>}
        {searchable && !!words.length && !shown.length && <p className="muted small">Nothing matches.</p>}
      </div>
    </div>
  )
}

function Row({ item, state, placingId, onOpen, onKeep, onPlace, onPlaceSpell, dispatch, onError, library }: VaultProps & { item: VaultItem }) {
  const Icon = iconOf(item.kind)
  const place = placeAction(item, { library, onPlace, onPlaceSpell, dispatch, onError })
  const drag = (e: DragEvent) => {
    if (item.kind === 'Note') e.dataTransfer.setData('text/plain', item.id)
    else if (item.kind === 'Stat Block') e.dataTransfer.setData(DRAG_STAT_BLOCK, item.id)
    e.dataTransfer.effectAllowed = 'move'
    // After the browser has taken its picture of the row, or the drag would stop.
    setTimeout(() => document.documentElement.toggleAttribute('data-vault-drag', true))
  }
  const draggable = item.kind === 'Note' || item.kind === 'Stat Block'
  return (
    <li className={state.selected === itemKey(item) ? 'selected' : undefined} draggable={draggable} onDragStart={drag} onDragEnd={() => document.documentElement.removeAttribute('data-vault-drag')}>
      <Icon size={14} className="muted" />
      <button className="vault-row" title={`Open ${item.name}${draggable ? `\nOr drag it onto the Map to ${item.kind === 'Note' ? 'pin it' : 'place one'}` : ''}`} onClick={(e) => onOpen(item, e.ctrlKey || e.metaKey)} onDoubleClick={() => onKeep(itemKey(item))}>
        <span className="name">{item.name}</span>
        <span className="muted small">{item.meta}</span>
      </button>
      {place && (
        <button className={`icon small${item.id === placingId ? ' active' : ''}`} aria-label={`${place.label} ${item.name}`} title={place.title} onClick={place.run}>
          <MapPin size={14} />
        </button>
      )}
    </li>
  )
}

export function placeAction(item: VaultItem, p: Pick<VaultProps, 'library' | 'onPlace' | 'onPlaceSpell' | 'dispatch' | 'onError'>) {
  if (item.kind === 'Stat Block') {
    const s = p.library.statBlocks.find((b) => b.id === item.id)
    return s && { label: 'Place', title: `Place ${item.name}\nThen click the Map: each click places a Token. Esc stops.`, run: () => p.onPlace(s) }
  }
  if (item.kind === 'Spell') {
    const s = spellCatalogue(p.library.spells).find((b) => b.id === item.id)
    return s && { label: 'Place', title: `Place ${item.name}'s area on the Map`, run: () => p.onPlaceSpell(s) }
  }
  if (item.kind === 'Lair Actions' && item.entry.kind === 'Lair Actions') {
    const { name, actions } = item.entry.lairActions
    return { label: 'Add to Lair', title: "Add to this Project's Lair Actions", run: () => void p.dispatch({ type: 'addLairActions', heading: name, actions }) }
  }
  return null
}

function NewItem({ state, library, onLibraryChange, onDirtyChange }: VaultProps) {
  const done = () => (onDirtyChange(false), state.setAdding(null))
  const saved = (l: LibraryView, id: string | null) => {
    onLibraryChange(l)
    if (id) state.setSelected(`${state.adding}:${id}`)
    done()
  }
  if (state.adding === 'Stat Block') return <StatBlockEditor statBlock={null} library={library} onLibraryChange={onLibraryChange} onSaved={saved} onCancel={done} onDirtyChange={onDirtyChange} />
  if (state.adding === 'Spell') return <SpellEditor spell={null} onSaved={saved} onCancel={done} onDirtyChange={onDirtyChange} />
  return <LairActionsEditor entry={null} onSaved={(l) => saved(l, null)} onCancel={done} onDirtyChange={onDirtyChange} />
}

/** A (Browser): the picked item in full beside the list, with what can be done with it on top. */
export function VaultPreview({ item, onPopOut, paths, ...p }: VaultProps & { item: VaultItem | undefined; onPopOut: (item: VaultItem) => void; paths: string[] }) {
  const [editing, setEditing] = useState(false)
  useEffect(() => setEditing(false), [item?.id])
  if (!item) return <div className="vault-preview empty-preview"><p className="muted">Pick something on the left to read it here.</p></div>
  const place = placeAction(item, p)
  const { library } = p
  const stop = () => (p.onDirtyChange(false), setEditing(false))
  const saved = (l: LibraryView, id?: string) => {
    p.onLibraryChange(l)
    if (id) p.state.setSelected(`${item.kind}:${id}`)
    stop()
  }
  let body: ReactNode
  if (item.kind === 'Note') body = <NotePreview key={item.id} path={item.id} folder={p.model.notesFolder} paths={paths} onError={p.onError} onFollow={(path) => p.state.setSelected(`Note:${path}`)} />
  else if (item.kind === 'Stat Block') {
    const s = library.statBlocks.find((b) => b.id === item.id)!
    body = editing ? <StatBlockEditor statBlock={s} library={library} onLibraryChange={p.onLibraryChange} onSaved={saved} onCancel={stop} onDirtyChange={p.onDirtyChange} /> : <StatBlockDetails statBlock={s} warning={null} onEdit={() => setEditing(true)} />
  } else if (item.kind === 'Spell') {
    const s = spellCatalogue(library.spells).find((b) => b.id === item.id)!
    body = editing ? <SpellEditor spell={s} builtIn={s.kind === 'srd'} onSaved={saved} onCancel={stop} onDirtyChange={p.onDirtyChange} /> : <SpellDetails spell={s} onEdit={() => setEditing(true)} />
  } else if (item.entry.kind === 'Lair Actions') body = <><h3>{item.name}</h3><LairActionList actions={item.entry.lairActions.actions} /></>
  else body = <><h3>{item.name}</h3><p>{item.meta}</p></>
  return (
    <div className="vault-preview">
      <div className="vault-preview-bar">
        <strong>{item.name}</strong>
        {place && <button className="primary small" onClick={place.run} title={place.title}><MapPin size={14} /> {place.label === 'Place' ? 'Place on Map' : place.label}</button>}
        <button className="small" onClick={() => onPopOut(item)} title="Keep it open in a window of its own"><PictureInPicture2 size={14} /> Pop out</button>
      </div>
      <div className="vault-preview-body">{body}</div>
    </div>
  )
}

function NotePreview({ path, folder, paths, onError, onFollow }: { path: string; folder: string | null; paths: string[]; onError: (e: string) => void; onFollow: (path: string) => void }) {
  const { text, setDraft, loaded, dirty, save, viewLoads } = useNoteFile(path, folder, onError)
  const leaving = useRef({ dirty, save })
  leaving.current = { dirty, save }
  // shortcut: the prototype saves a Note as it leaves the preview instead of asking.
  useEffect(() => () => void (leaving.current.dirty && leaving.current.save()), [])
  if (isImagePath(path)) return <NoteImage path={path} />
  return text !== null && loaded === path ? <NoteView key={`${path} ${viewLoads}`} path={path} text={text} paths={paths} heading={null} onChange={setDraft} onSave={() => void save()} onFollowLink={onFollow} onCreateNote={() => {}} onFilesAdded={() => {}} onError={onError} /> : null
}

export const CloseButton = ({ what, onClose }: { what: string; onClose: () => void }) => (
  <button className="icon small" aria-label={`Close ${what}`} title={`Close ${what} (Esc)`} onClick={onClose}><X size={15} /></button>
)
