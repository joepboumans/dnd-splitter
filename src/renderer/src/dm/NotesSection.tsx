import { ArrowUUpLeftIcon, CaretDownIcon, CaretRightIcon, FilePlusIcon, FileTextIcon, FolderIcon, FolderOpenIcon, FolderPlusIcon, GraphIcon, ImageIcon, MapPinIcon } from '@phosphor-icons/react'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { linkSafeName } from '../../../core/linkSafeName'
import { fileKind } from '../../../core/noteLinks'
import type { NoteEntry, NotesResponse } from '../../../shared/api'
import { api } from '../api'
import { Dialog, type Ask } from './dialogs'
import { useCloseOutside } from './MoveToMap'
import { addedStep, depthOf, dirOf, dropFolder, folderCounts, joinPath, movedInto, nameOf, shownName } from './noteFiles'
import { openOnClick } from './secondClick'
import type { NotesList } from './useNotesList'
import type { NotesUndo } from './useNotesUndo'
import { NoMatch, ShowMore } from './VaultFound'

/** How deep a row is in the tree, for the room and the guide lines before it (styles.css). */
const atDepth = (depth: number) => ({ '--depth': depth }) as CSSProperties

/** What the tree can make, and what its name field then asks for. */
const NEW_NAMES = { note: 'New Note name', board: 'New Story Board name', folder: 'New folder name' }
type NewKind = keyof typeof NEW_NAMES
/** The inline name field in the tree: something new in `parent`, or a new name for `path`. */
type Naming = { kind: NewKind; parent: string } | { kind: 'rename'; path: string } | null

/** Of a rename or move. */
const UPDATES = 'Links to it in other Notes and Story Boards are updated'

/** The least a menu keeps from the app window's edges (px). */
const MENU_GAP = 4

/** The tree's right-click menu, at the pointer. `path` null: the empty part of the tree, the Notes folder itself. */
function TreeMenu({ at, path, where, obsidian, onNew, onAddFiles, onImportNotion, onOpenInObsidian, onRename, onFixName, onMove, onDelete, onClose }: {
  at: { x: number; y: number }
  path: string | null
  /** The folder New Note here and the like make it in, for the hint. */
  where: string
  /** It is a file in an Obsidian vault. */
  obsidian: boolean
  onNew: (kind: NewKind) => void
  onAddFiles: () => void
  onImportNotion: () => void
  onOpenInObsidian: () => void
  onRename: () => void
  /** Rename to fix links (#333), for a name with `[ ] # ^ |` in it. */
  onFixName: () => void
  onMove: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useCloseOutside(ref, onClose)
  // Whole inside the app window, also from a row at its edge.
  useLayoutEffect(() => {
    const el = ref.current!
    const { width, height } = el.getBoundingClientRect()
    el.style.left = `${Math.max(0, Math.min(at.x, window.innerWidth - width - MENU_GAP))}px`
    el.style.top = `${Math.max(0, Math.min(at.y, window.innerHeight - height - MENU_GAP))}px`
  }, [at])
  const item = (label: string, run: () => void, danger = false, hint?: string) => (
    <button role="menuitem" className={danger ? 'danger' : undefined} title={hint} onClick={() => (onClose(), run())}>
      {label}
    </button>
  )
  const safe = path && linkSafeName(nameOf(path))
  // The focus stays in the tree, so its keys go on working after a choice here.
  // In the page itself, as the Item windows' layer lies under the Dock and the Send box and the Vault cuts off what reaches out of it.
  return createPortal(
    <div className="token-menu" ref={ref} role="menu" aria-label="Notes tree menu" onMouseDown={(e) => e.preventDefault()}>
      {item('New Note here', () => onNew('note'), false, `In ${where || 'the Notes folder'}`)}
      {item('New Story Board here', () => onNew('board'), false, `In ${where || 'the Notes folder'}`)}
      {item('New folder here', () => onNew('folder'), false, `In ${where || 'the Notes folder'}`)}
      {item('Add files here…', onAddFiles, false, `Pick files on the computer to copy into ${where || 'the Notes folder'}`)}
      {item('Import from Notion…', onImportNotion, false, 'Copy the pages of a Notion export into a folder in the Notes folder, or update them')}
      {path && (
        <>
          <hr />
          {obsidian && item('Open in Obsidian', onOpenInObsidian)}
          {item('Rename', onRename, false, `F2. ${UPDATES}`)}
          {safe !== nameOf(path) && item('Rename to fix links', onFixName, false, `Renames it to ${safe}: links can't hold [ ] # ^ |. ${UPDATES}`)}
          {item('Move to…', onMove, false, `Pick a folder. ${UPDATES}`)}
          <hr />
          {item('Delete', onDelete, true, 'Del. Moves it to .trash in the Notes folder; Ctrl+Z in the tree brings it back')}
        </>
      )}
    </div>,
    document.body,
  )
}

/** Move to…: a searchable list of the folders `path` can go to. */
function MovePicker({ path, folders, onPick, onClose }: { path: string; folders: string[]; onPick: (folder: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const here = dirOf(path)
  const choices = ['', ...folders.filter((f) => movedInto(path, f) !== null || f === here)].filter((f) => (f || 'notes folder top level').toLowerCase().includes(query.toLowerCase()))
  const picked = Math.min(at, choices.length - 1)
  const pick = (f: string | undefined) => f !== undefined && f !== here && onPick(f)
  return createPortal(
    <Dialog title={`Move ${shownName(path)} to…`} onClose={onClose} className="note-move-picker">
      <input
        autoFocus
        aria-label="Search folders"
        placeholder="Type to find a folder"
        value={query}
        onChange={(e) => (setQuery(e.target.value), setAt(0))}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setAt(Math.max(0, Math.min(choices.length - 1, picked + (e.key === 'ArrowDown' ? 1 : -1))))
          } else if (e.key === 'Enter') pick(choices[picked])
        }}
      />
      <ul className="list" role="listbox" aria-label="Folders">
        {choices.map((f, i) => (
          <li key={f || '/'} role="option" aria-selected={i === picked} aria-disabled={f === here} className={`${i === picked ? 'selected' : ''} ${f === here ? 'muted' : ''}`} onMouseEnter={() => setAt(i)} onClick={() => pick(f)}>
            <FolderIcon size={14} /> {f ? f.split('/').join(' / ') : 'Notes folder (top level)'}
            {f === here && <span className="muted small"> · here now</span>}
          </li>
        ))}
      </ul>
      <p className="muted small">{UPDATES}. Enter moves, Esc cancels.</p>
    </Dialog>,
    document.body,
  )
}

/** A search of the Vault, as the Notes show it. */
export interface NotesSearch {
  query: string
  /** The Notes and files it found, the best first. */
  hits: readonly NoteEntry[]
  /** How many of them show until the DM asks for the rest. */
  short: number
  /** Clears it, so the whole tree shows. */
  onEnd: () => void
}

export interface NotesSectionProps {
  /** Another section shows. */
  hidden: boolean
  /** What the DM searches the Vault for; null without a search. */
  search: NotesSearch | null
  /** The Project's Notes folder; null when it has none yet. */
  folder: string | null
  /** What is in it. */
  list: NotesList
  /** The Note of the Item window last used, marked in the tree. */
  current: string | null
  /** A click opens a Note or image in the Reading window; a double click or Ctrl+click in one that is kept open. */
  onOpen: (path: string, how: { keep: boolean }) => void
  /** Starts pinning a Note, image or Story Board: the next click on the Map puts a Note Pin there. Null without a Map. */
  onPin: ((path: string) => void) | null
  /** The Note, image or Story Board the DM drags, or null once that ends. */
  onDrag: (path: string | null) => void
  onChooseFolder: () => void
  /** Opens the import box, which the DM View holds: an import outlives the Vault. */
  onImportNotion: () => void
  ask: Ask
  onError: (message: string) => void
  /** What the tree did in this Notes folder, held outside it: it goes on while the Vault is closed. */
  undos: NotesUndo
  /** Saves the open Notes' unsaved edits, or only those `within` a Note or folder; false when that failed. */
  saveNotes: (within?: string) => Promise<boolean>
  /** `from` moved to `to`, or was deleted (`to` in `.trash`), so the Item windows and Note Pins follow it. */
  onMoved: (from: string, to: string) => void
}

/**
 * The Vault's Notes section (#399): the Notes folder's tree under its heading, or, while it can't be read, why and Choose
 * Notes folder. Drawn again only when something in it changes, not while the Vault is moved.
 */
export const NotesSection = memo(function NotesSection({ hidden, ...props }: NotesSectionProps) {
  const { folder, list, onChooseFolder } = props
  return (
    <section className="vault-notes" aria-label="Notes" hidden={hidden}>
      {list.error === null ? (
        // Another folder starts with none of the old one's picked, folded or half-named entries.
        <NotesTree key={folder ?? ''} {...props} />
      ) : (
        <>
          <h3>Notes</h3>
          <div className="notes-missing">
            <p>{folder ? list.error : 'This Project has no Notes folder yet.'}</p>
            <button className="primary" onClick={onChooseFolder}>
              Choose Notes folder
            </button>
          </div>
        </>
      )}
    </section>
  )
})

/**
 * The Notes folder's file tree (#308), like an editor's explorer: a right-click menu, New Note and New Story Board named in place, drag and drop
 * onto folders (files from the computer too, #326) and of Notes onto the Map, Move to…, F2 and Del, and Undo (Ctrl+Z in the
 * tree) for create, rename, move and delete. Delete moves to `.trash` in the Notes folder, after asking. While the DM
 * searches (#397) it lists what is found instead, each with its folder, with the same actions.
 */
function NotesTree({ search, folder, list: { entries, obsidian, refresh }, current, onOpen, onPin, onDrag, onChooseFolder, onImportNotion, ask, onError, undos, saveNotes, onMoved }: Omit<NotesSectionProps, 'hidden'>) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  /** The tree entry last clicked; `current` until one is. */
  const [picked, setPicked] = useState<string | null>(null)
  const [naming, setNamingState] = useState<Naming>(null)
  // The name field commits on blur too: the ref makes sure Enter, Esc and blur act once.
  const namingRef = useRef<Naming>(null)
  const setNaming = (n: Naming) => {
    namingRef.current = n
    setNamingState(n)
  }
  const [menu, setMenu] = useState<{ x: number; y: number; path: string | null } | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const dragged = useRef<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  /** After an action: the entry that gets the focus, or null for the tree itself, so F2, Del and Ctrl+Z go on there. */
  const [focusOn, setFocusOn] = useState<{ path: string | null } | null>(null)
  useLayoutEffect(() => {
    const tree = box.current!
    // Only a focus that fell to something around the tree when what had it went: never one the DM took elsewhere.
    if (!focusOn || !document.activeElement?.contains(tree)) return
    const row = [...tree.querySelectorAll<HTMLElement>('.notes-entry')].find((r) => r.dataset.path === focusOn.path)
    ;(row ?? tree).focus()
  }, [focusOn])

  const folders = useMemo(() => (entries ?? []).filter((e) => e.folder).map((e) => e.path), [entries])
  const counts = useMemo(() => folderCounts(entries ?? []), [entries])
  // Of the whole tree, so folding a folder never moves the other rows sideways.
  const deepest = useMemo(() => Math.max(1, ...(entries ?? []).map((e) => depthOf(e.path))), [entries])
  const isFolder = (path: string) => folders.includes(path)
  const target = picked ?? current
  /** The folder a new Note or Story Board goes in: the picked folder, or the folder of the picked or open Note. */
  const folderFor = (path: string | null) => (path === null ? '' : dropFolder({ path, folder: isFolder(path) }))

  const check = <T,>(r: NotesResponse<T>): r is { ok: true; value: T } => {
    if (!r.ok) onError(r.error)
    return r.ok
  }

  // A collapsed folder opens while something is dragged over it.
  useEffect(() => {
    if (dropTarget === null || !collapsed.has(dropTarget)) return
    const timer = setTimeout(() => setCollapsed((c) => new Set([...c].filter((f) => f !== dropTarget))), 600)
    return () => clearTimeout(timer)
  }, [dropTarget, collapsed])

  function startNew(kind: NewKind, parent: string) {
    // Named in its place in the tree, where a search would not show it.
    search?.onEnd()
    setCollapsed((c) => new Set([...c].filter((f) => parent !== f && !parent.startsWith(`${f}/`))))
    setNaming({ kind, parent })
  }

  /** Renames or moves `from` to `to`; with a `label`, Undo moves it back. */
  async function move(from: string, to: string, label?: string): Promise<boolean> {
    if (from === to) return true
    // The open Notes are read again after it (they may move, or have their links rewritten), so save their edits rather than drop them.
    if (!(await saveNotes())) return false
    if (!check(await api.moveNote(from, to))) return false
    onMoved(from, to)
    setPicked(to)
    await refresh()
    setFocusOn({ path: to })
    if (label) undos.remember({ label, from: to, to: from })
    return true
  }

  /** Deletes into `.trash`. With a `label` it asks first, and Undo moves it back; without, it takes back an empty create. */
  async function remove(path: string, label?: string) {
    if (label && !(await ask(`Delete ${isFolder(path) ? 'the folder ' : ''}${path}? It goes to .trash in the Notes folder; Ctrl+Z in the tree brings it back.`, 'Delete'))) return
    // So `.trash` has what was typed.
    if (!(await saveNotes(path))) return
    const r = await api.trashNote(path)
    if (!check(r)) return
    onMoved(path, r.value)
    setPicked(null)
    await refresh()
    setFocusOn({ path: null })
    if (label) undos.remember({ label, from: r.value, to: path })
  }

  /** Takes back a create: silently while it is still empty, else as a Delete that asks and can be undone, so no text is lost. */
  async function undoCreate(path: string, folder: boolean) {
    let empty: boolean
    if (folder) {
      const r = await api.listNotes()
      empty = r.ok && !r.value.some((e) => e.path.startsWith(`${path}/`))
    } else {
      // Unsaved edits in the new Note count as text.
      if (!(await saveNotes(path))) return
      const r = await api.readNote(path)
      empty = r.ok && !r.value.trim()
    }
    await remove(path, empty ? undefined : `Deleted ${folder ? nameOf(path) : shownName(path)}`)
  }

  /** Takes the name field away; what it was for has the focus again. */
  function leaveNaming() {
    const n = namingRef.current
    if (!n) return
    setNaming(null)
    setFocusOn({ path: n.kind === 'rename' ? n.path : null })
  }

  async function commitNaming(value: string) {
    const n = namingRef.current
    leaveNaming()
    const name = value.trim()
    if (!n || !name) return
    if (/[\\/]/.test(name)) return onError('A name cannot have / or \\ in it; use Move to… to put it in another folder')
    if (n.kind === 'note' || n.kind === 'board') {
      const ending = n.kind === 'note' ? '.md' : '.canvas'
      // An empty file is an empty Story Board too, as Obsidian makes them.
      const path = joinPath(n.parent, name.toLowerCase().endsWith(ending) ? name : name + ending)
      if (!check(await api.createNote(path))) return
      await refresh()
      setPicked(path)
      onOpen(path, { keep: false })
      setFocusOn({ path })
      undos.remember({ label: `Created ${shownName(path)}`, created: path, folder: false })
    } else if (n.kind === 'folder') {
      const path = joinPath(n.parent, name)
      if (!check(await api.createNoteFolder(path))) return
      await refresh()
      setFocusOn({ path })
      undos.remember({ label: `Created folder ${name}`, created: path, folder: true })
    } else if (n.kind === 'rename') {
      // The name field leaves a Note's and a Story Board's ending out, so it stays as it was.
      const ending = (isFolder(n.path) ? null : /\.(md|canvas)$/i.exec(n.path))?.[0] ?? ''
      const to = joinPath(dirOf(n.path), name.toLowerCase().endsWith(ending.toLowerCase()) ? name : name + ending)
      await move(n.path, to, `Renamed ${shownName(n.path)} to ${shownName(to)}`)
    }
  }

  async function moveInto(path: string, folder: string) {
    const to = movedInto(path, folder)
    if (to) await move(path, to, `Moved ${shownName(path)} to ${folder || 'the Notes folder'}`)
  }

  async function undo() {
    const step = undos.last
    if (!step) return
    undos.take(step)
    await ('created' in step ? undoCreate(step.created, step.folder) : move(step.from, step.to))
  }

  const nameField = (initial: string, depth: number, label: string) => (
    <li key={`naming ${label}`} className="notes-naming" style={atDepth(depth)}>
      <input
        autoFocus
        aria-label={label}
        defaultValue={initial}
        placeholder={label}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            // Its row gets the focus at once, and this key would press it too: that opens the Note.
            e.preventDefault()
            void commitNaming(e.currentTarget.value)
          }
          if (e.key === 'Escape') {
            e.stopPropagation()
            leaveNaming()
          }
        }}
        onBlur={(e) => void commitNaming(e.currentTarget.value)}
      />
    </li>
  )

  const dragOver = (e: DragEvent, folder: string) => {
    const files = !dragged.current && e.dataTransfer.types.includes('Files')
    if (!dragged.current && !files) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = files ? 'copy' : 'move'
    setDropTarget(folder)
  }
  /** Copies files dropped from the computer into `folder` (#326); Undo takes each back as a create. */
  async function copyInto(files: File[], folder: string) {
    for (const file of files) {
      const r = await api.addNoteFile(folder, file.name, new Uint8Array(await file.arrayBuffer()))
      if (check(r)) rememberAdded(r.value)
    }
    await refresh()
  }
  const rememberAdded = (path: string) => undos.remember(addedStep(path))
  /** Add files here… (#331): main asks for the files and copies them into `folder`; Undo takes each back, as for a drop. */
  async function pickInto(folder: string) {
    const r = await api.pickNoteFiles(folder)
    if (!check(r)) return
    r.value.added.forEach(rememberAdded)
    if (r.value.failed.length) onError(`Couldn't add ${r.value.failed.join('; ')}`)
    await refresh()
  }
  const dropOn = (e: DragEvent, folder: string) => {
    e.preventDefault()
    e.stopPropagation()
    const path = dragged.current
    dragged.current = null
    setDropTarget(null)
    // A drop from outside the app: what is done with it is the tree's.
    if (!box.current!.contains(document.activeElement)) box.current!.focus({ preventScroll: true })
    if (path) void moveInto(path, folder)
    else if (e.dataTransfer.files.length) void copyInto([...e.dataTransfer.files], folder)
  }

  /** The search the DM asked all the hits of; another one starts short again. */
  const [allOf, setAllOf] = useState<string | null>(null)
  const showsAll = search !== null && allOf === search.query
  const listed = search ? (showsAll ? search.hits : search.hits.slice(0, search.short)) : (entries ?? [])
  const folded = (path: string) => !search && [...collapsed].some((c) => path.startsWith(`${c}/`))
  const newLabel = naming && naming.kind !== 'rename' ? NEW_NAMES[naming.kind] : ''
  const rows: ReactElement[] = []
  if (naming && naming.kind !== 'rename' && naming.parent === '') rows.push(nameField('', 0, newLabel))
  for (const e of listed) {
    if (folded(e.path)) continue
    const depth = search ? 0 : depthOf(e.path)
    if (naming?.kind === 'rename' && naming.path === e.path) {
      rows.push(nameField(e.folder ? nameOf(e.path) : shownName(e.path), depth, 'New name'))
      continue
    }
    const into = dropFolder(e)
    /** Null for a folder. */
    const kind = e.folder ? null : fileKind(e.path)
    /** It opens in an Item window and can be pinned on the Map; any other file opens in its own app. */
    const opens = kind !== null && kind !== 'File'
    const name = e.folder ? nameOf(e.path) : shownName(e.path)
    const hint = opens ? `Click to open it${kind === 'Story Board' ? '' : ', double-click or Ctrl+click to keep it open'}. Drag it onto the Map to pin it` : 'Click to open it in its own app'
    const count = e.folder ? (counts.get(e.path) ?? 0) : 0
    const counted = `${count} ${count === 1 ? 'Note or file' : 'Notes and files'}`
    rows.push(
      <li
        key={e.path}
        className={`${e.path === current ? 'open' : ''} ${e.path === target ? 'selected' : ''} ${dropTarget !== null && dropTarget === e.path ? 'drop-target' : ''}`}
        style={atDepth(depth)}
        draggable
        onDragStart={(ev) => {
          dragged.current = e.path
          ev.dataTransfer.setData('text/plain', e.path)
          ev.dataTransfer.effectAllowed = 'move'
          // Not at once, as for a Stat Block's row (Vault.tsx).
          if (opens) setTimeout(() => dragged.current === e.path && onDrag(e.path))
        }}
        onDragEnd={() => {
          dragged.current = null
          onDrag(null)
          setDropTarget(null)
        }}
        onDragOver={(ev) => dragOver(ev, into)}
        onDrop={(ev) => dropOn(ev, into)}
        onContextMenu={(ev) => {
          ev.preventDefault()
          ev.stopPropagation()
          setPicked(e.path)
          setMenu({ x: ev.clientX, y: ev.clientY, path: e.path })
        }}
      >
        <button
          className="notes-entry"
          data-path={e.path}
          title={`${e.path}\n${e.folder ? counted : hint}`}
          aria-current={e.path === current ? 'page' : undefined}
          aria-description={e.folder ? counted : kind === 'Story Board' ? kind : undefined}
          aria-expanded={e.folder ? !collapsed.has(e.path) : undefined}
          onKeyDown={(ev) => {
            if (ev.key !== 'F2' && ev.key !== 'Delete') return
            // Del here deletes the entry, not the selected Token on the Map.
            ev.preventDefault()
            ev.stopPropagation()
            if (ev.key === 'F2') setNaming({ kind: 'rename', path: e.path })
            else void remove(e.path, `Deleted ${shownName(e.path)}`)
          }}
          onClick={(ev) => {
            setPicked(e.path)
            if (opens) return openOnClick(ev, (how) => onOpen(e.path, how))
            // Once, also on a double click.
            if (!e.folder) return void (ev.detail < 2 && api.openNoteFile(e.path).then(check))
            const next = new Set(collapsed)
            if (!next.delete(e.path)) next.add(e.path)
            setCollapsed(next)
          }}
        >
          {e.folder ? collapsed.has(e.path) ? <CaretRightIcon size={14} /> : <CaretDownIcon size={14} /> : kind === 'Image' ? <ImageIcon size={14} className="muted" /> : kind === 'Story Board' ? <GraphIcon size={14} className="muted" /> : <FileTextIcon size={14} className="muted" />}
          <span className="cut-short">{name}</span>
          {e.folder && (
            <span className="count" aria-hidden>
              {count}
            </span>
          )}
          {search && <span className="about muted small">{[kind === 'Story Board' && kind, dirOf(e.path)].filter(Boolean).join(' · ')}</span>}
        </button>
        {opens && (
          <button className="icon small" aria-label={`Pin ${name} on Map`} disabled={!onPin} title={`Pin on Map\n${onPin ? `Then click the Map where ${name} goes. Only you see the pin. Esc cancels.` : 'Import a Map first'}`} onClick={() => onPin?.(e.path)}>
            <MapPinIcon size={14} />
          </button>
        )}
      </li>,
    )
    if (naming && naming.kind !== 'rename' && e.folder && naming.parent === e.path) rows.push(nameField('', depth + 1, newLabel))
  }
  const lastUndo = undos.last

  return (
    <div
      className="notes-tree-box"
      ref={box}
      tabIndex={-1}
      onKeyDown={(e) => {
        // Ctrl+Z in the tree takes back file actions, not the Map's prep edits.
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !(e.target as HTMLElement).closest('input')) {
          e.preventDefault()
          e.stopPropagation()
          void undo()
        }
      }}
    >
      <div className="notes-tree-head">
        <h3>
          Notes <span>{search && entries && `${search.hits.length} of `}{entries?.filter((e) => !e.folder).length}</span>
        </h3>
        <span className="muted small library-folder" title={folder ?? undefined}>
          {folder ? nameOf(folder.replace(/[\\/]+$/, '').replace(/\\/g, '/')) : 'Loading…'}
        </span>
        <button className="icon" aria-label="New Note" title={`New Note\nIn ${folderFor(target) || 'the Notes folder'}`} onClick={() => startNew('note', folderFor(target))}>
          <FilePlusIcon size={16} />
        </button>
        <button className="icon" aria-label="New Story Board" title={`New Story Board\nIn ${folderFor(target) || 'the Notes folder'}`} onClick={() => startNew('board', folderFor(target))}>
          <GraphIcon size={16} />
        </button>
        <button className="icon" aria-label="New folder" title={`New folder\nIn ${folderFor(target) || 'the Notes folder'}`} onClick={() => startNew('folder', folderFor(target))}>
          <FolderPlusIcon size={16} />
        </button>
        <button className="icon" aria-label="Choose Notes folder" title="Choose another Notes folder" onClick={onChooseFolder}>
          <FolderOpenIcon size={16} />
        </button>
      </div>
      <ul
        className={`list notes-tree ${search ? 'found' : ''} ${dropTarget === '' ? 'drop-target' : ''}`}
        aria-label="Notes folder"
        style={{ '--deepest': deepest } as CSSProperties}
        onContextMenu={(e) => {
          e.preventDefault()
          setMenu({ x: e.clientX, y: e.clientY, path: null })
        }}
        onDragOver={(e) => dragOver(e, '')}
        onDrop={(e) => dropOn(e, '')}
        onDragLeave={(e) => e.currentTarget === e.target && setDropTarget(null)}
      >
        {rows}
      </ul>
      {search && <ShowMore open={showsAll} rest={search.hits.length - search.short} onChange={(on) => setAllOf(on ? search.query : null)} />}
      {search && !!entries?.length && !search.hits.length && <NoMatch what="No Note matches" query={search.query} />}
      {entries?.length === 0 && <p className="muted small">The Notes folder is empty. Right-click or New Note to make one.</p>}
      {lastUndo && (
        <div className="notes-undo small">
          <span className="muted">{lastUndo.label}</span>
          <button className="small" title="Undo (Ctrl+Z in the tree)" onClick={() => void undo()}>
            <ArrowUUpLeftIcon size={14} /> Undo
          </button>
        </div>
      )}
      {menu && (
        <TreeMenu
          at={menu}
          path={menu.path}
          where={folderFor(menu.path)}
          obsidian={obsidian && menu.path !== null && !isFolder(menu.path)}
          onOpenInObsidian={() => menu.path && void api.openInObsidian(menu.path).then(check)}
          onClose={() => setMenu(null)}
          onNew={(kind) => startNew(kind, folderFor(menu.path))}
          onAddFiles={() => void pickInto(folderFor(menu.path))}
          onImportNotion={onImportNotion}
          onRename={() => menu.path && setNaming({ kind: 'rename', path: menu.path })}
          onFixName={() => {
            if (!menu.path) return
            const to = joinPath(dirOf(menu.path), linkSafeName(nameOf(menu.path)))
            void move(menu.path, to, `Renamed ${shownName(menu.path)} to ${shownName(to)}`)
          }}
          onMove={() => setMoving(menu.path)}
          onDelete={() => menu.path && void remove(menu.path, `Deleted ${shownName(menu.path)}`)}
        />
      )}
      {moving && (
        <MovePicker
          path={moving}
          folders={folders}
          onClose={() => {
            setMoving(null)
            setFocusOn({ path: moving })
          }}
          onPick={(f) => {
            setMoving(null)
            void moveInto(moving, f)
          }}
        />
      )}
    </div>
  )
}
