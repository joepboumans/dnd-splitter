import { ChevronDown, ChevronRight, FilePlus, FileText, Folder, FolderOpen, FolderPlus, Image as ImageIcon, PanelLeftClose, PanelLeftOpen, Search, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactElement } from 'react'
import { linkSafeName } from '../../../core/linkSafeName'
import { isImagePath } from '../../../core/noteLinks'
import type { NoteEntry, NotesResponse } from '../../../shared/api'
import { api } from '../api'
import { firstLine, headingsOf, jumpTo, useNoteLook, useNoteTexts } from './noteProto/NoteProto'
import { Dialog, type Ask } from './dialogs'
import { useCloseOutside } from './MoveToMap'
import { dirOf, dropFolder, joinPath, movedInto, nameOf, pushUndo, shownName, type UndoStep } from './noteFiles'

const depthOf = (path: string) => path.split('/').length - 1

/** The inline name field in the tree: a new Note or folder in `parent`, or a new name for `path`. */
type Naming = { kind: 'note' | 'folder'; parent: string } | { kind: 'rename'; path: string } | null

/** The tree's right-click menu, at the pointer. `path` null: the empty part of the tree, the Notes folder itself. */
function TreeMenu({ at, path, where, onNew, onAddFiles, onRename, onFixName, onMove, onDelete, onClose }: {
  at: { x: number; y: number }
  path: string | null
  /** The folder New Note here makes the Note in, for the hint. */
  where: string
  onNew: (kind: 'note' | 'folder') => void
  onAddFiles: () => void
  onRename: () => void
  /** Rename to fix links (#333), for a name with `[ ] # ^ |` in it. */
  onFixName: () => void
  onMove: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useCloseOutside(ref, onClose)
  const item = (label: string, run: () => void, danger = false, hint?: string) => (
    <button role="menuitem" className={danger ? 'danger' : undefined} title={hint} onClick={() => (onClose(), run())}>
      {label}
    </button>
  )
  const safe = path && linkSafeName(nameOf(path))
  return (
    <div className="token-menu" ref={ref} role="menu" aria-label="Notes tree menu" style={{ left: at.x, top: at.y }}>
      {item('New Note here', () => onNew('note'), false, `In ${where || 'the Notes folder'}`)}
      {item('New folder here', () => onNew('folder'), false, `In ${where || 'the Notes folder'}`)}
      {item('Add files here…', onAddFiles, false, `Pick files on the computer to copy into ${where || 'the Notes folder'}`)}
      {path && (
        <>
          <hr />
          {item('Rename', onRename, false, 'F2. Links to it in other Notes are updated')}
          {safe !== nameOf(path) && item('Rename to fix links', onFixName, false, `Renames it to ${safe}: links can't hold [ ] # ^ |. Links to it in other Notes are updated`)}
          {item('Move to…', onMove, false, 'Pick a folder. Links to it in other Notes are updated')}
          <hr />
          {item('Delete', onDelete, true, 'Del. Moves it to .trash in the Notes folder; Ctrl+Z in the tree brings it back')}
        </>
      )}
    </div>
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
  return (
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
            <Folder size={14} /> {f ? f.split('/').join(' / ') : 'Notes folder (top level)'}
            {f === here && <span className="muted small"> · here now</span>}
          </li>
        ))}
      </ul>
      <p className="muted small">Links to it in other Notes are updated. Enter moves, Esc cancels.</p>
    </Dialog>
  )
}

/**
 * The Notes drawer's file tree (#308), like an editor's explorer: folds to a thin bar, a right-click menu, New Note
 * named in place, drag and drop onto folders (files from the computer too, #326), Move to…, F2 and Del, and Undo (Ctrl+Z in the tree) for create, rename,
 * move and delete. Delete moves to `.trash` in the Notes folder, after asking.
 */
export function NotesTree({ folder, entries, current, shown, onShow, onOpen, onSearch, onChooseFolder, ask, onError, refresh, filesAdded, beforeMove, afterMove }: {
  /** The Project's Notes folder, for its name. */
  folder: string | null
  entries: NoteEntry[] | null
  /** The open Note. */
  current: string | null
  /** Open as a column, or folded to a bar. */
  shown: boolean
  onShow: (shown: boolean) => void
  /** Opens a Note, asking first about unsaved edits; false when the DM keeps the open one. */
  onOpen: (path: string) => Promise<boolean>
  onSearch: () => void
  onChooseFolder: () => void
  ask: Ask
  onError: (message: string) => void
  /** Lists the Notes folder again. */
  refresh: () => Promise<void>
  /** Files dropped or pasted into a Note; each new object adds them to Undo, as files dropped on the tree are. */
  filesAdded?: { paths: string[] } | null
  /** Saves the open Note before a move reloads it; false when that failed. */
  beforeMove: () => Promise<boolean>
  /** `from` moved to `to`, or was deleted (`to` in `.trash`), so the drawer's history and Note Pins follow it. */
  afterMove: (from: string, to: string) => void
}) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  /** The tree entry last clicked; the open Note when none was clicked since. */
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
  const [undos, setUndos] = useState<UndoStep[]>([])

  const folders = useMemo(() => (entries ?? []).filter((e) => e.folder).map((e) => e.path), [entries])
  const isFolder = (path: string) => folders.includes(path)
  // PROTOTYPE (#366)
  const look = useNoteLook()
  const texts = useNoteTexts(entries, look !== 'Today' && look !== 'Page')
  const target = picked ?? current
  /** The folder a new Note goes in: the picked folder, or the folder of the picked or open Note. */
  const folderFor = (path: string | null) => (path === null ? '' : dropFolder({ path, folder: isFolder(path) }))

  const check = <T,>(r: NotesResponse<T>): r is { ok: true; value: T } => {
    if (!r.ok) onError(r.error)
    return r.ok
  }
  const remember = (label: string, undo: () => Promise<unknown>) => setUndos((u) => pushUndo(u, { label, undo }))

  // A collapsed folder opens while something is dragged over it.
  useEffect(() => {
    if (dropTarget === null || !collapsed.has(dropTarget)) return
    const timer = setTimeout(() => setCollapsed((c) => new Set([...c].filter((f) => f !== dropTarget))), 600)
    return () => clearTimeout(timer)
  }, [dropTarget, collapsed])

  function startNew(kind: 'note' | 'folder', parent: string) {
    onShow(true)
    setCollapsed((c) => new Set([...c].filter((f) => parent !== f && !parent.startsWith(`${f}/`))))
    setNaming({ kind, parent })
  }

  /** Renames or moves `from` to `to`; with a `label`, Undo moves it back. */
  async function move(from: string, to: string, label?: string): Promise<boolean> {
    if (from === to) return true
    if (!(await beforeMove())) return false
    if (!check(await api.moveNote(from, to))) return false
    afterMove(from, to)
    setPicked(to)
    await refresh()
    if (label) remember(label, () => latest.current.move(to, from))
    return true
  }

  /** Deletes into `.trash`. With a `label` it asks first, and Undo moves it back; without, it takes back an empty create. */
  async function remove(path: string, label?: string) {
    if (label && !(await ask(`Delete ${isFolder(path) ? 'the folder ' : ''}${path}? It goes to .trash in the Notes folder; Ctrl+Z in the tree brings it back.`, 'Delete'))) return
    const r = await api.trashNote(path)
    if (!check(r)) return
    afterMove(path, r.value)
    setPicked(null)
    await refresh()
    if (label) remember(label, () => latest.current.move(r.value, path))
  }

  /** Takes back a create: silently while it is still empty, else as a Delete that asks and can be undone, so no text is lost. */
  async function undoCreate(path: string, folder: boolean) {
    let empty: boolean
    if (folder) {
      const r = await api.listNotes()
      empty = r.ok && !r.value.some((e) => e.path.startsWith(`${path}/`))
    } else {
      // Unsaved edits in the new Note count as text.
      if (!(await beforeMove())) return
      const r = await api.readNote(path)
      empty = r.ok && !r.value.trim()
    }
    await remove(path, empty ? undefined : `Deleted ${folder ? nameOf(path) : shownName(path)}`)
  }

  async function commitNaming(value: string) {
    const n = namingRef.current
    setNaming(null)
    const name = value.trim()
    if (!n || !name) return
    if (/[\\/]/.test(name)) return onError('A name cannot have / or \\ in it; use Move to… to put it in another folder')
    if (n.kind === 'note') {
      const path = joinPath(n.parent, /\.md$/i.test(name) ? name : `${name}.md`)
      if (!check(await api.createNote(path))) return
      await refresh()
      setPicked(path)
      void onOpen(path)
      remember(`Created ${shownName(path)}`, () => latest.current.undoCreate(path, false))
    } else if (n.kind === 'folder') {
      const path = joinPath(n.parent, name)
      if (!check(await api.createNoteFolder(path))) return
      await refresh()
      remember(`Created folder ${name}`, () => latest.current.undoCreate(path, true))
    } else if (n.kind === 'rename') {
      const keepMd = !isFolder(n.path) && /\.md$/i.test(n.path) && !/\.md$/i.test(name)
      const to = joinPath(dirOf(n.path), keepMd ? `${name}.md` : name)
      await move(n.path, to, `Renamed ${shownName(n.path)} to ${shownName(to)}`)
    }
  }

  // Only files added while the tree is shown: those from before it was would act on an Undo list it never had.
  const seenAdded = useRef(filesAdded)
  useEffect(() => {
    if (!filesAdded || filesAdded === seenAdded.current) return
    seenAdded.current = filesAdded
    for (const path of filesAdded.paths) remember(`Added ${shownName(path)}`, () => latest.current.undoCreate(path, false))
  }, [filesAdded])

  // Undo runs later, so it uses this render's props (the open Note's edits for beforeMove), not those of the step's render.
  const latest = useRef({ move, undoCreate })
  latest.current = { move, undoCreate }

  async function moveInto(path: string, folder: string) {
    const to = movedInto(path, folder)
    if (to) await move(path, to, `Moved ${shownName(path)} to ${folder || 'the Notes folder'}`)
  }

  async function undo() {
    const step = undos.at(-1)
    if (!step) return
    setUndos((u) => u.slice(0, -1))
    await step.undo()
  }

  const nameField = (initial: string, depth: number, label: string) => (
    <li key={`naming ${label}`} className="notes-naming" style={{ paddingLeft: 6 + depth * 14 }}>
      <input
        autoFocus
        aria-label={label}
        defaultValue={initial}
        placeholder={label}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void commitNaming(e.currentTarget.value)
          if (e.key === 'Escape') {
            e.stopPropagation()
            setNaming(null)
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
  const rememberAdded = (path: string) => remember(`Added ${shownName(path)}`, () => latest.current.undoCreate(path, false))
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
    if (path) void moveInto(path, folder)
    else if (e.dataTransfer.files.length) void copyInto([...e.dataTransfer.files], folder)
  }

  if (!shown) {
    return (
      <div className="notes-tree-bar" onClick={(e) => e.target === e.currentTarget && onShow(true)} title="Show the Notes tree">
        <button className="icon" aria-label="Show the Notes tree" title="Show the Notes tree" onClick={() => onShow(true)}>
          <PanelLeftOpen size={16} />
        </button>
        <button className="icon" aria-label="New Note" title={`New Note\nIn ${folderFor(target) || 'the Notes folder'}`} onClick={() => startNew('note', folderFor(target))}>
          <FilePlus size={16} />
        </button>
        <button className="icon" aria-label="Search all" title="Search all (Ctrl+Space)" onClick={onSearch}>
          <Search size={16} />
        </button>
      </div>
    )
  }

  const hidden = (path: string) => [...collapsed].some((c) => path.startsWith(`${c}/`))
  const newLabel = naming?.kind === 'folder' ? 'New folder name' : 'New Note name'
  const rows: ReactElement[] = []
  if (naming && naming.kind !== 'rename' && naming.parent === '') rows.push(nameField('', 0, newLabel))
  for (const e of entries ?? []) {
    if (hidden(e.path)) continue
    const depth = depthOf(e.path)
    if (naming?.kind === 'rename' && naming.path === e.path) {
      rows.push(nameField(e.folder ? nameOf(e.path) : shownName(e.path), depth, 'New name'))
      continue
    }
    const into = dropFolder(e)
    rows.push(
      <li
        key={e.path}
        className={`${e.path === target ? 'selected' : ''} ${dropTarget !== null && dropTarget === e.path ? 'drop-target' : ''}`}
        style={{ paddingLeft: 6 + depth * 14, '--depth': depth } as CSSProperties}
        draggable
        onDragStart={(ev) => {
          dragged.current = e.path
          ev.dataTransfer.setData('text/plain', e.path)
          ev.dataTransfer.effectAllowed = 'move'
        }}
        onDragEnd={() => {
          dragged.current = null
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
          aria-current={e.path === current ? 'page' : undefined}
          aria-expanded={e.folder ? !collapsed.has(e.path) : undefined}
          onKeyDown={(ev) => {
            if (ev.key !== 'F2' && ev.key !== 'Delete') return
            // Del here deletes the entry, not the selected Token on the Map.
            ev.preventDefault()
            ev.stopPropagation()
            if (ev.key === 'F2') setNaming({ kind: 'rename', path: e.path })
            else void remove(e.path, `Deleted ${shownName(e.path)}`)
          }}
          onClick={() => {
            setPicked(e.path)
            if (!e.folder) return void onOpen(e.path)
            const next = new Set(collapsed)
            if (!next.delete(e.path)) next.add(e.path)
            setCollapsed(next)
          }}
        >
          {e.folder ? collapsed.has(e.path) ? <ChevronRight size={14} /> : <ChevronDown size={14} /> : isImagePath(e.path) ? <ImageIcon size={14} className="muted" /> : <FileText size={14} className="muted" />}
          {(look === 'Book' || look === 'Mix') && !e.folder ? <span className="entry-text"><span>{shownName(e.path)}</span><small>{firstLine(texts[e.path])}</small></span> : e.folder || !/\.md$/i.test(e.path) ? nameOf(e.path) : shownName(e.path)}
          {look !== 'Today' && e.folder && <span className="count">{(entries ?? []).filter((o) => !o.folder && o.path.startsWith(`${e.path}/`)).length}</span>}
        </button>
      </li>,
    )
    if (look === 'Sections' && e.path === current && texts[e.path])
      for (const [i, h] of headingsOf(texts[e.path]).entries())
        if (h.level === 2) rows.push(<li key={`${e.path}#${i}`} className="tree-heading" style={{ paddingLeft: 26 + depth * 14 }}><button className="notes-entry" onClick={() => jumpTo(e.path, h.name)}>{h.name}</button></li>)
    if (naming && naming.kind !== 'rename' && e.folder && naming.parent === e.path) rows.push(nameField('', depth + 1, newLabel))
  }
  const lastUndo = undos.at(-1)

  return (
    <div
      className="notes-tree-col"
      onKeyDown={(e) => {
        // Ctrl+Z in the tree takes back file actions, not the Map's prep edits.
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !(e.target as HTMLElement).closest('input')) {
          e.preventDefault()
          e.stopPropagation()
          void undo()
        }
      }}
    >
      <div className="row notes-tree-head">
        <button className="icon" aria-label="Fold the Notes tree" title="Fold the tree to a bar" onClick={() => onShow(false)}>
          <PanelLeftClose size={16} />
        </button>
        <span className="muted small library-folder" title={folder ?? undefined}>
          {folder ? nameOf(folder.replace(/[\\/]+$/, '').replace(/\\/g, '/')) : 'Loading…'}
        </span>
        <button className="icon" aria-label="New Note" title={`New Note\nIn ${folderFor(target) || 'the Notes folder'}`} onClick={() => startNew('note', folderFor(target))}>
          <FilePlus size={16} />
        </button>
        <button className="icon" aria-label="New folder" title={`New folder\nIn ${folderFor(target) || 'the Notes folder'}`} onClick={() => startNew('folder', folderFor(target))}>
          <FolderPlus size={16} />
        </button>
        <button className="icon" aria-label="Search all" title="Search all (Ctrl+Space)" onClick={onSearch}>
          <Search size={16} />
        </button>
        <button className="icon" aria-label="Choose Notes folder" title="Choose another Notes folder" onClick={onChooseFolder}>
          <FolderOpen size={16} />
        </button>
      </div>
      <ul
        className={`list notes-tree ${dropTarget === '' ? 'drop-target' : ''}`}
        aria-label="Notes folder"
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
      {entries?.length === 0 && <p className="muted small">The Notes folder is empty. Right-click or New Note to make one.</p>}
      {lastUndo && (
        <div className="notes-undo small">
          <span className="muted">{lastUndo.label}</span>
          <button className="small" title="Undo (Ctrl+Z in the tree)" onClick={() => void undo()}>
            <Undo2 size={14} /> Undo
          </button>
        </div>
      )}
      {menu && (
        <TreeMenu
          at={menu}
          path={menu.path}
          where={folderFor(menu.path)}
          onClose={() => setMenu(null)}
          onNew={(kind) => startNew(kind, folderFor(menu.path))}
          onAddFiles={() => void pickInto(folderFor(menu.path))}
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
          onClose={() => setMoving(null)}
          onPick={(f) => {
            setMoving(null)
            void moveInto(moving, f)
          }}
        />
      )}
    </div>
  )
}
