import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, ExternalLink, FilePlus, FileText, Folder, FolderOpen, FolderPlus, GripHorizontal, Image as ImageIcon, PanelLeftClose, PanelLeftOpen, PanelRight, PictureInPicture2, Pin, Presentation, Save, Search, Undo2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { clampFloat, docksOnDrop, firstFloat, type FloatRect, type NotesPane } from '../../../shared/notesPane'
import { isImagePath } from '../../../core/noteLinks'
import type { NoteEntry, NotesResponse } from '../../../shared/api'
import { api } from '../api'
import { Dialog, type Ask } from './dialogs'
import { useCloseOutside } from './MoveToMap'
import { handoutFrom } from './HandoutBox'
import { NoteSearch } from './NoteSearch'
import { EMPTY_HISTORY, back, currentNote, forward, moveInHistory, openInHistory, removeFromHistory, type NoteHistory } from './noteHistory'
import { NoteImage, NoteView } from './NoteView'

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const depthOf = (path: string) => path.split('/').length - 1

export interface NoteNavigation {
  history: NoteHistory
  /** Moves through the history, first asking the DM when the open Note has unsaved edits; false when they keep it. */
  navigate: (step: (h: NoteHistory) => NoteHistory) => Promise<boolean>
  /** Changes the history without asking, after a rename, move or delete. */
  replace: (step: (h: NoteHistory) => NoteHistory) => void
  /** The drawer tells whether the open Note has unsaved edits. */
  setDirty: (dirty: boolean) => void
}

/**
 * The Notes drawer's open Note and back/forward list, held by the DM Screen so they outlive the drawer and anything
 * can open a Note. The one place the open Note is kept.
 */
export function useNoteNavigation(ask: Ask): NoteNavigation & { leave: () => Promise<boolean> } {
  const [history, setHistory] = useState(EMPTY_HISTORY)
  const dirty = useRef(false)
  const leave = useCallback(async () => {
    if (dirty.current && !(await ask('This Note has edits you have not saved. Leave it without saving?', 'Leave without saving'))) return false
    dirty.current = false
    return true
  }, [ask])
  const navigate = useCallback(async (step: (h: NoteHistory) => NoteHistory) => {
    if (!(await leave())) return false
    setHistory(step)
    return true
  }, [leave])
  const setDirty = useCallback((d: boolean) => void (dirty.current = d), [])
  return { history, navigate, replace: setHistory, setDirty, leave }
}

const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
const joinPath = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)
const shownName = (path: string) => nameOf(path).replace(/\.md$/i, '')

/** PROTOTYPE (#303): the inline name field in the tree: a new Note or folder in `parent`, or a new name for `path`. */
type Naming = { kind: 'note' | 'folder'; parent: string } | { kind: 'rename'; path: string } | null
/** A file action that can be taken back (the store rewrites links both ways). Delete is not: it is in the system Trash. */
type UndoStep = { label: string; undo: () => Promise<unknown> }

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight })

/** The tree's right-click menu, at the pointer. `path` null: the empty part of the tree, the Notes folder itself. */
function TreeMenu({ at, path, isFolder, onNew, onRename, onMove, onDelete, onClose }: {
  at: { x: number; y: number }
  path: string | null
  isFolder: boolean
  onNew: (kind: 'note' | 'folder') => void
  onRename: () => void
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
  const where = path ? (isFolder ? nameOf(path) : dirOf(path) ? nameOf(dirOf(path)) : 'the Notes folder') : 'the Notes folder'
  return (
    <div className="token-menu" ref={ref} role="menu" aria-label="Notes tree menu" style={{ left: at.x, top: at.y }}>
      {item('New Note here', () => onNew('note'), false, `In ${where}`)}
      {item('New folder here', () => onNew('folder'), false, `In ${where}`)}
      {path && (
        <>
          <hr />
          {item('Rename', onRename, false, 'F2. Links to it in other Notes are updated')}
          {item('Move to…', onMove, false, 'Pick a folder. Links to it in other Notes are updated')}
          <hr />
          {item('Delete', onDelete, true, 'Del. Moves it to the system Trash')}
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
  const choices = ['', ...folders.filter((f) => f !== path && !f.startsWith(`${path}/`))].filter((f) => (f || 'notes folder top level').toLowerCase().includes(query.toLowerCase()))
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
 * The Notes drawer (#272) over the Project's Notes folder: docked as a wide pane in place of the right panel, or
 * popped out as a window floating over the Map (#299). PROTOTYPE (#303): the tree folds to a thin bar; files are
 * managed with a right-click menu, inline naming, drag and drop and Move to…, with Undo; a header bar to drag the
 * drawer out over the Map and back; mouse Back/Forward and Alt+←/→ go through the Notes opened.
 */
export function NotesDrawer({ folder, notes, ask, onClose, onError, pinned, onPin, onMoved, onChooseFolder, width, pane, onPane, searchRequest = 0 }: {
  /** The Project's Notes folder, to reload when the DM picks another. */
  folder: string | null
  notes: NoteNavigation
  ask: Ask
  onClose: () => void
  onError: (message: string) => void
  /** The open Map's name and the Note pinned to it (#295); null without a Map. */
  pinned: { mapName: string; path: string | null } | null
  /** Pins a Note to the open Map, or unpins (null). */
  onPin: (path: string | null) => void
  /** A Note or folder moved, or went to the Trash (null), so pins follow it. */
  onMoved: (from: string, to: string | null) => void
  /** Picks another Notes folder, asking first about unsaved edits. */
  onChooseFolder: () => void
  /** The docked width. */
  width: number
  /** Docked or floating, and where it floats. */
  pane: NotesPane
  /** The DM moved, resized, popped out or docked it; `save` once they let go, to keep it on this computer. */
  onPane: (pane: NotesPane, save?: boolean) => void
  /** Bumped (Ctrl+Space) to open the search box. */
  searchRequest?: number
}) {
  const { history, navigate, replace, setDirty } = notes
  const current = currentNote(history)
  const [entries, setEntries] = useState<NoteEntry[] | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [vault, setVault] = useState(false)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  /** The tree entry last clicked; the open Note when none was clicked since. */
  const [picked, setPicked] = useState<string | null>(null)
  const [naming, setNaming] = useState<Naming>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; path: string | null } | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const dragged = useRef<string | null>(null)
  const [undos, setUndos] = useState<UndoStep[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  /** The open Note's text as saved, and with the DM's edits. */
  const [text, setText] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  /** The Note `text` was read from: for one render after a switch it is still the last Note's. */
  const [loaded, setLoaded] = useState<string | null>(null)
  /** Bumped to load the open Note again, after a move rewrote its links. */
  const [reloads, setReloads] = useState(0)
  /** Bumped to load outside changes into the Note view. */
  const [viewLoads, setViewLoads] = useState(0)
  /** The heading a link or the search asked for; a new object scrolls again. */
  const [heading, setHeading] = useState<{ name: string } | null>(null)
  const dirty = draft !== null && draft !== text
  const live = useRef({ dirty, text })
  live.current = { dirty, text }
  useEffect(() => setDirty(dirty), [dirty, setDirty])
  const [searching, setSearching] = useState(false)
  useEffect(() => setSearching(searchRequest > 0), [searchRequest])

  const check = useCallback(<T,>(r: NotesResponse<T>): r is { ok: true; value: T } => {
    if (!r.ok) onError(r.error)
    return r.ok
  }, [onError])

  const refresh = useCallback(async () => {
    const r = await api.listNotes()
    setEntries(r.ok ? r.value : null)
    setListError(r.ok ? null : r.error)
    const v = await api.isObsidianVault()
    setVault(v.ok && v.value)
  }, [])
  useEffect(() => void refresh(), [refresh, folder])

  // Load and watch the open Note.
  useEffect(() => {
    setText(null)
    setDraft(null)
    if (!current || isImagePath(current)) return
    let live = true
    void api.readNote(current).then((r) => {
      if (!live) return
      if (!r.ok) return onError(r.error)
      setText(r.value)
      setDraft(r.value)
      setLoaded(current)
    })
    void api.watchNote(current)
    return () => {
      live = false
    }
  }, [current, reloads, onError, folder])
  useEffect(() => () => void api.watchNote(null), [])
  useEffect(
    () =>
      api.onNoteChanged((change) => {
        // Last save wins: outside changes reload the Note only while it has no unsaved edits.
        const { dirty, text } = live.current
        if (change.path !== current || dirty || change.text === text) return
        setText(change.text)
        setDraft(change.text)
        setHeading(null)
        setViewLoads((n) => n + 1)
      }),
    [current],
  )

  const paths = useMemo(() => (entries ?? []).filter((e) => !e.folder).map((e) => e.path), [entries])
  const folders = useMemo(() => (entries ?? []).filter((e) => e.folder).map((e) => e.path), [entries])
  const isFolder = (path: string) => folders.includes(path)
  /** Opens a Note, asking first about unsaved edits; false when the DM keeps the open one. */
  const open = (path: string) => navigate((h) => openInHistory(h, path))

  /** Shows the open image or Note, as saved, to players as a Handout (#273). */
  async function showToPlayers() {
    if (!current) return
    try {
      const r = await api.dispatch({ type: 'showHandout', handout: await handoutFrom(current, paths) })
      if (!r.ok) onError(r.error)
    } catch (error) {
      onError((error as Error).message)
    }
  }

  /** Writes the open Note's edits; true when there were none or they are saved. */
  async function save(): Promise<boolean> {
    if (!current || draft === null || !dirty) return true
    if (!check(await api.writeNote(current, draft))) return false
    setText(draft)
    return true
  }

  // ------------------------------------------------------------ file actions

  const target = picked ?? current
  /** The folder a new Note goes in: the picked folder, or the folder of the picked or open Note. */
  const folderFor = (path: string | null) => (path === null ? '' : isFolder(path) ? path : dirOf(path))
  const pushUndo = (label: string, undo: () => Promise<unknown>) => {
    setNotice(null)
    setUndos((u) => [...u.slice(-19), { label, undo }])
  }

  function startNew(kind: 'note' | 'folder', parent: string) {
    setShowTree(true)
    setCollapsed((c) => new Set([...c].filter((f) => parent !== f && !parent.startsWith(`${f}/`))))
    setNaming({ kind, parent })
  }

  /** Renames or moves `from` to `to`; with a `label`, Undo moves it back. */
  async function doMove(from: string, to: string, label?: string): Promise<boolean> {
    if (from === to) return true
    // A move reloads the open Note (it may move, or have its links rewritten), so save its edits first rather than drop them.
    if (!(await save())) return false
    if (!check(await api.moveNote(from, to))) return false
    onMoved(from, to)
    setPicked(to)
    replace((h) => moveInHistory(h, from, to))
    setReloads((n) => n + 1)
    await refresh()
    if (label) pushUndo(label, () => doMove(to, from))
    return true
  }

  /** Trash without asking: only to take back a create. */
  async function trashQuiet(path: string) {
    if (!check(await api.trashNote(path))) return
    onMoved(path, null)
    replace((h) => removeFromHistory(h, path))
    await refresh()
  }

  async function commitNaming(value: string) {
    const n = naming
    setNaming(null)
    const name = value.trim()
    if (!n || !name) return
    if (/[\\/]/.test(name)) return onError('A name cannot have / or \\ in it; use Move to… to put it in another folder')
    if (n.kind === 'note') {
      const path = joinPath(n.parent, /\.md$/i.test(name) ? name : `${name}.md`)
      if (!check(await api.createNote(path))) return
      await refresh()
      setPicked(path)
      void open(path)
      pushUndo(`Created ${shownName(path)}`, () => trashQuiet(path))
    } else if (n.kind === 'folder') {
      const path = joinPath(n.parent, name)
      if (!check(await api.createNoteFolder(path))) return
      await refresh()
      pushUndo(`Created folder ${name}`, () => trashQuiet(path))
    } else if (n.kind === 'rename') {
      const keepMd = !isFolder(n.path) && /\.md$/i.test(n.path) && !/\.md$/i.test(name)
      const to = joinPath(dirOf(n.path), keepMd ? `${name}.md` : name)
      await doMove(n.path, to, `Renamed ${shownName(n.path)} to ${shownName(to)}`)
    }
  }

  async function moveInto(path: string, folder: string) {
    if (folder === dirOf(path) || folder === path || folder.startsWith(`${path}/`)) return
    await doMove(path, joinPath(folder, nameOf(path)), `Moved ${shownName(path)} to ${folder || 'the Notes folder'}`)
  }

  async function remove(path: string) {
    if (!(await ask(`Move ${isFolder(path) ? 'the folder ' : ''}${path} to the Trash?`, 'Move to Trash'))) return
    if (!check(await api.trashNote(path))) return
    onMoved(path, null)
    setPicked(null)
    replace((h) => removeFromHistory(h, path))
    await refresh()
    setNotice(`${shownName(path)} is in the system Trash; restore it from there. Delete has no Undo here.`)
  }

  async function undo() {
    const step = undos.at(-1)
    if (!step) return
    setUndos((u) => u.slice(0, -1))
    await step.undo()
  }

  // ------------------------------------------------------------ docked, floating, and dragging between them

  const [showTree, setShowTree] = useState(true)
  const [dockHint, setDockHint] = useState(false)
  const box = useRef<HTMLElement>(null)
  const floating = pane.floating && pane.float !== null
  // shortcut: clamped when drawn, not on every window resize; a resize redraws soon enough through other state.
  const float = pane.float && clampFloat(pane.float, windowSize())
  const latest = useRef({ pane, onPane })
  latest.current = { pane, onPane }
  // CSS resize does the corner: follow the size it lands on, and keep it once the DM stops dragging.
  useEffect(() => {
    const el = box.current
    if (!floating || !el) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const observer = new ResizeObserver(() => {
      const { pane, onPane } = latest.current
      if (!pane.float || (el.offsetWidth === pane.float.w && el.offsetHeight === pane.float.h)) return
      const next = { ...pane, float: { ...pane.float, w: el.offsetWidth, h: el.offsetHeight } }
      onPane(next)
      clearTimeout(timer)
      timer = setTimeout(() => onPane(next, true), 300)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
    }
  }, [floating])
  /** Dragging by the header bar: docked until the pointer leaves the drawer over the Map, then floating. */
  const drag = useRef<{ dx: number; dy: number; at: FloatRect | null } | null>(null)
  const grab = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, a')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = floating && float ? { dx: e.clientX - float.x, dy: e.clientY - float.y, at: float } : { dx: 0, dy: 0, at: null }
  }
  const moveTo = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    if (!d.at) {
      // Docked: pulled 40 px out over the Map, it pops out under the pointer and the same drag carries on.
      const left = box.current?.getBoundingClientRect().left ?? 0
      if (e.clientX > left - 40) return
      const size = pane.float ?? firstFloat(windowSize())
      d.dx = Math.min(120, size.w / 3)
      d.dy = 14
      d.at = clampFloat({ ...size, x: e.clientX - d.dx, y: e.clientY - d.dy }, windowSize())
      onPane({ floating: true, float: d.at })
      return
    }
    d.at = clampFloat({ ...d.at, x: e.clientX - d.dx, y: e.clientY - d.dy }, windowSize())
    setDockHint(docksOnDrop(e.clientX, window.innerWidth))
    onPane({ floating: true, float: d.at })
  }
  const drop = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    setDockHint(false)
    if (d.at) onPane({ floating: !docksOnDrop(e.clientX, window.innerWidth), float: d.at }, true)
  }
  const popOut = () => onPane({ floating: true, float: clampFloat(pane.float ?? firstFloat(windowSize()), windowSize()) }, true)

  // ------------------------------------------------------------ mouse Back/Forward and Alt+←/→ over the drawer

  const over = useRef(false)
  const step = useRef((dir: 'back' | 'forward') => void navigate(dir === 'back' ? back : forward))
  step.current = (dir) => void navigate(dir === 'back' ? back : forward)
  useEffect(() => api.onAppCommand((command) => over.current && step.current(command === 'browser-backward' ? 'back' : 'forward')), [])

  const hidden = (path: string) => [...collapsed].some((c) => path.startsWith(`${c}/`))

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
        onBlur={(e) => naming && void commitNaming(e.currentTarget.value)}
      />
    </li>
  )

  const dragOver = (e: DragEvent, folder: string) => {
    if (!dragged.current) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    setDropTarget(folder)
  }
  const dropOn = (e: DragEvent, folder: string) => {
    e.preventDefault()
    e.stopPropagation()
    const path = dragged.current
    dragged.current = null
    setDropTarget(null)
    if (path) void moveInto(path, folder)
  }

  const rows: JSX.Element[] = []
  if (naming && naming.kind !== 'rename' && naming.parent === '') rows.push(nameField('', 0, naming.kind === 'note' ? 'New Note name' : 'New folder name'))
  for (const e of entries ?? []) {
    if (hidden(e.path)) continue
    const depth = depthOf(e.path)
    if (naming?.kind === 'rename' && naming.path === e.path) {
      rows.push(nameField(shownName(e.path), depth, 'New name'))
      continue
    }
    const dropFolder = e.folder ? e.path : dirOf(e.path)
    rows.push(
      <li
        key={e.path}
        className={`${e.path === target ? 'selected' : ''} ${dropTarget !== null && dropTarget === e.path ? 'drop-target' : ''}`}
        style={{ paddingLeft: 6 + depth * 14 }}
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
        onDragOver={(ev) => dragOver(ev, dropFolder)}
        onDrop={(ev) => dropOn(ev, dropFolder)}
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
          onKeyDown={(ev: KeyboardEvent) => {
            if (ev.key === 'F2') setNaming({ kind: 'rename', path: e.path })
            if (ev.key === 'Delete') void remove(e.path)
          }}
          onClick={() => {
            setPicked(e.path)
            if (!e.folder) return void open(e.path)
            const next = new Set(collapsed)
            if (!next.delete(e.path)) next.add(e.path)
            setCollapsed(next)
          }}
        >
          {e.folder ? collapsed.has(e.path) ? <ChevronRight size={14} /> : <ChevronDown size={14} /> : isImagePath(e.path) ? <ImageIcon size={14} className="muted" /> : <FileText size={14} className="muted" />}
          {e.folder || !/\.md$/i.test(e.path) ? nameOf(e.path) : shownName(e.path)}
        </button>
      </li>,
    )
    if (naming && naming.kind !== 'rename' && e.folder && naming.parent === e.path) rows.push(nameField('', depth + 1, naming.kind === 'note' ? 'New Note name' : 'New folder name'))
  }

  const lastUndo = undos.at(-1)

  return (
    <>
      {dockHint && (
        <div className="notes-dock-hint" style={{ width }}>
          Drop to dock
        </div>
      )}
      <aside
        ref={box}
        className={`notes-drawer ${floating ? 'floating' : 'docked'}`}
        aria-label="Notes"
        style={floating && float ? { left: float.x, top: float.y, width: float.w, height: float.h } : { width }}
        onPointerEnter={() => (over.current = true)}
        onPointerLeave={() => (over.current = false)}
        onMouseDown={(e) => (e.button === 3 || e.button === 4) && e.preventDefault()}
        onMouseUp={(e) => {
          if (e.button !== 3 && e.button !== 4) return
          e.preventDefault()
          step.current(e.button === 3 ? 'back' : 'forward')
        }}
        onKeyDownCapture={(e) => {
          if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
          e.preventDefault()
          e.stopPropagation()
          step.current(e.key === 'ArrowLeft' ? 'back' : 'forward')
        }}
      >
        <div
          className="notes-header"
          title={floating ? 'Drag to move. Drop on the right edge to dock' : 'Drag out over the Map to pop out'}
          onPointerDown={grab}
          onPointerMove={moveTo}
          onPointerUp={drop}
          onLostPointerCapture={drop}
        >
          <GripHorizontal size={16} className="muted" />
          <strong>Notes</strong>
          <span className="muted small notes-header-folder" title={folder ?? undefined}>
            {folder ? nameOf(folder.replace(/[\\/]+$/, '').replace(/\\/g, '/')) : ''}
          </span>
          <span className="notes-header-fill" />
          {floating ? (
            <button className="small" title={'Dock to the right side\nOr drag this bar to the right edge'} onClick={() => onPane({ ...pane, floating: false }, true)}>
              <PanelRight size={14} /> Dock
            </button>
          ) : (
            <button className="small" title={'Pop out over the Map\nOr drag this bar out over the Map'} onClick={popOut}>
              <PictureInPicture2 size={14} /> Pop out
            </button>
          )}
          <button className="icon" onClick={onClose} title="Close the Notes" aria-label="Close Notes">
            <X size={16} />
          </button>
        </div>
        <div className="notes-row">
          {!listError && !showTree && (
            <div className="notes-tree-bar" onClick={(e) => e.target === e.currentTarget && setShowTree(true)} title="Show the Notes tree">
              <button className="icon" aria-label="Show the Notes tree" title="Show the Notes tree" onClick={() => setShowTree(true)}>
                <PanelLeftOpen size={16} />
              </button>
              <button className="icon" aria-label="New Note" title={`New Note\nIn ${folderFor(target) || 'the Notes folder'}`} onClick={() => startNew('note', folderFor(target))}>
                <FilePlus size={16} />
              </button>
              <button className="icon" aria-label="Search Notes" title="Search Notes (Ctrl+Space)" onClick={() => setSearching(true)}>
                <Search size={16} />
              </button>
            </div>
          )}
          {showTree && !listError && (
            <div
              className="notes-tree-col"
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !(e.target as HTMLElement).closest('input')) {
                  e.preventDefault()
                  e.stopPropagation()
                  void undo()
                }
              }}
            >
              <div className="row notes-tree-head">
                <button className="icon" aria-label="Fold the Notes tree" title="Fold the tree to a bar" onClick={() => setShowTree(false)}>
                  <PanelLeftClose size={16} />
                </button>
                <span className="notes-header-fill" />
                <button className="icon" aria-label="New Note" title={`New Note\nIn ${folderFor(target) || 'the Notes folder'}`} onClick={() => startNew('note', folderFor(target))}>
                  <FilePlus size={16} />
                </button>
                <button className="icon" aria-label="New folder" title={`New folder\nIn ${folderFor(target) || 'the Notes folder'}`} onClick={() => startNew('folder', folderFor(target))}>
                  <FolderPlus size={16} />
                </button>
                <button className="icon" aria-label="Search Notes" title="Search Notes (Ctrl+Space)" onClick={() => setSearching(true)}>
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
              {(lastUndo || notice) && (
                <div className="notes-undo small">
                  <span className="muted">{lastUndo?.label ?? notice}</span>
                  {lastUndo && (
                    <button className="small" title="Undo (Ctrl+Z in the tree)" onClick={() => void undo()}>
                      <Undo2 size={14} /> Undo
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="notes-main">
            <div className="notes-toolbar">
              <button className="icon" aria-label="Back" disabled={history.at <= 0} title="Back (Alt+←, mouse Back)" onClick={() => void navigate(back)}>
                <ArrowLeft size={16} />
              </button>
              <button className="icon" aria-label="Forward" disabled={history.at >= history.paths.length - 1} title="Forward (Alt+→, mouse Forward)" onClick={() => void navigate(forward)}>
                <ArrowRight size={16} />
              </button>
              <span className="notes-crumb" title={current ?? undefined}>
                {current && current.replace(/\.md$/i, '').split('/').join(' / ')}
                {dirty && ' •'}
              </span>
              {current && (
                <>
                  {pinned && (
                    <button
                      className="toggle icon"
                      aria-pressed={pinned.path === current}
                      aria-label={`Pin to ${pinned.mapName}`}
                      title={pinned.path === current ? `Pinned to ${pinned.mapName}: opens with the Map. Click to unpin` : `Pin to ${pinned.mapName}\nOpening the Map opens this Note`}
                      onClick={() => onPin(pinned.path === current ? null : current)}
                    >
                      <Pin size={16} />
                    </button>
                  )}
                  <button className="icon" aria-label="Show to players" title={`Show to players\nA Handout over the Map, at once, without Send${isImagePath(current) ? '' : '; the Note as last saved'}`} onClick={() => void showToPlayers()}>
                    <Presentation size={16} />
                  </button>
                  {vault && (
                    <button className="icon" aria-label="Open in Obsidian" title="Open in Obsidian" onClick={() => void api.openInObsidian(current).then(check)}>
                      <ExternalLink size={16} />
                    </button>
                  )}
                  {!isImagePath(current) && (
                    <button className="primary small" disabled={!dirty} onClick={() => void save()} title="Save (Ctrl+S)">
                      <Save size={14} /> Save
                    </button>
                  )}
                </>
              )}
            </div>
            {searching && (
              <NoteSearch
                key={searchRequest}
                paths={paths}
                onClose={() => setSearching(false)}
                onPick={(path, heading) => {
                  setSearching(false)
                  // Scroll only once the Note is open, not when the DM keeps their unsaved edits.
                  void (path === current ? Promise.resolve(true) : open(path)).then((ok) => ok && setHeading(heading ? { name: heading } : null))
                }}
              />
            )}
            <div className="notes-body">
              {listError ? (
                <div className="notes-missing">
                  <p>{folder ? listError : 'This Project has no Notes folder yet.'}</p>
                  <button className="primary" onClick={onChooseFolder}>
                    Choose Notes folder
                  </button>
                </div>
              ) : current ? (
                <section className="note-view" aria-label={`Note ${current}`}>
                  {isImagePath(current) ? (
                    <NoteImage path={current} />
                  ) : (
                    text !== null &&
                    loaded === current && (
                      <NoteView
                        key={`${current} ${viewLoads}`}
                        path={current}
                        text={text}
                        paths={paths}
                        heading={heading}
                        onChange={setDraft}
                        onSave={() => void save()}
                        onFollowLink={(path, name) => void open(path).then((ok) => ok && setHeading(name ? { name } : null))}
                      />
                    )
                  )}
                </section>
              ) : (
                <p className="muted">Pick a Note from the tree.</p>
              )}
            </div>
          </div>
        </div>
        {menu && (
          <TreeMenu
            at={menu}
            path={menu.path}
            isFolder={menu.path !== null && isFolder(menu.path)}
            onClose={() => setMenu(null)}
            onNew={(kind) => startNew(kind, folderFor(menu.path))}
            onRename={() => menu.path && setNaming({ kind: 'rename', path: menu.path })}
            onMove={() => setMoving(menu.path)}
            onDelete={() => menu.path && void remove(menu.path)}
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
      </aside>
    </>
  )
}
