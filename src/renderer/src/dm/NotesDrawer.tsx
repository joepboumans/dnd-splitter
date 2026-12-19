import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, ExternalLink, FilePlus, FolderOpen, FolderPlus, PanelLeft, PanelRight, Pencil, PictureInPicture2, Pin, Presentation, Save, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { clampFloat, docksOnDrop, firstFloat, type FloatRect, type NotesPane } from '../../../shared/notesPane'
import { isImagePath } from '../../../core/noteLinks'
import type { NoteEntry, NotesResponse } from '../../../shared/api'
import { api } from '../api'
import type { Ask } from './dialogs'
import { handoutFrom } from './HandoutBox'
import { NoteSearch } from './NoteSearch'
import { EMPTY_HISTORY, back, currentNote, forward, moveInHistory, openInHistory, removeFromHistory, type NoteHistory } from './noteHistory'
import { NoteImage, NoteView } from './NoteView'

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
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

/** What the path field under the drawer's buttons is making: a Note, a folder, or a new path for the picked entry. */
type PathField = { kind: 'note' | 'folder' | 'move'; value: string } | null

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight })

/**
 * The Notes drawer (#272) over the Project's Notes folder: docked as a wide pane in place of the right panel, or
 * popped out as a window floating over the Map (#299). The folder tree sits in a column that folds away once a Note is
 * picked; the open Note is one live view (#298; links open in the drawer, with back and forward). New
 * Note, New folder, Rename or move, Delete (to the Trash, after asking) and Open in Obsidian.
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
  /** The tree entry the buttons act on; the open Note when none was clicked since. */
  const [picked, setPicked] = useState<string | null>(null)
  const [field, setField] = useState<PathField>(null)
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

  const target = picked ?? current
  const targetFolder = target ? (entries?.find((e) => e.path === target)?.folder ? `${target}/` : folderOf(target)) : ''

  async function submitField() {
    if (!field) return
    const value = field.value.trim().replace(/^\/+|\/+$/g, '')
    if (!value) return
    if (field.kind === 'note') {
      const path = /\.md$/i.test(value) ? value : `${value}.md`
      if (!check(await api.createNote(path))) return
      setField(null)
      await refresh()
      void open(path)
    } else if (field.kind === 'folder') {
      if (!check(await api.createNoteFolder(value))) return
      setField(null)
      await refresh()
    } else if (target && value !== target) {
      // A move reloads the open Note (it may move, or have its links rewritten), so save its edits first rather than drop them.
      if (!(await save())) return
      if (!check(await api.moveNote(target, value))) return
      onMoved(target, value)
      setField(null)
      setPicked(value)
      replace((h) => moveInHistory(h, target, value))
      setReloads((n) => n + 1)
      await refresh()
    } else setField(null)
  }

  async function remove() {
    if (!target) return
    const isFolder = entries?.find((e) => e.path === target)?.folder
    if (!(await ask(`Move ${isFolder ? 'the folder ' : ''}${target} to the Trash?`, 'Move to Trash'))) return
    if (!check(await api.trashNote(target))) return
    onMoved(target, null)
    setPicked(null)
    replace((h) => removeFromHistory(h, target))
    await refresh()
  }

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
  /** Dragging the floating window by its toolbar: where the pointer grabbed it, and where it is now. */
  const drag = useRef<{ dx: number; dy: number; at: FloatRect } | null>(null)
  const grab = (e: PointerEvent) => {
    if (!floating || !float || e.button !== 0 || (e.target as HTMLElement).closest('button, input, a')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { dx: e.clientX - float.x, dy: e.clientY - float.y, at: float }
  }
  const moveTo = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    d.at = clampFloat({ ...d.at, x: e.clientX - d.dx, y: e.clientY - d.dy }, windowSize())
    setDockHint(docksOnDrop(e.clientX, window.innerWidth))
    onPane({ floating: true, float: d.at })
  }
  const drop = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    setDockHint(false)
    onPane({ floating: !docksOnDrop(e.clientX, window.innerWidth), float: d.at }, true)
  }
  const popOut = () => onPane({ floating: true, float: clampFloat(pane.float ?? firstFloat(windowSize()), windowSize()) }, true)

  const hidden = (path: string) => [...collapsed].some((c) => path.startsWith(`${c}/`))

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
      >
        {showTree && !listError && (
          <div className="notes-tree-col">
            <div className="row">
              <span className="muted small library-folder" title={folder ?? undefined}>
                {folder ? nameOf(folder.replace(/[\\/]+$/, '').replace(/\\/g, '/')) : 'Loading…'}
              </span>
              <button className="icon" aria-label="New Note" title={`New Note\nIn the picked folder, or next to the open Note`} onClick={() => setField({ kind: 'note', value: targetFolder })}>
                <FilePlus size={16} />
              </button>
              <button className="icon" aria-label="New folder" title="New folder" onClick={() => setField({ kind: 'folder', value: targetFolder })}>
                <FolderPlus size={16} />
              </button>
              <button className="icon" aria-label="Rename or move" disabled={!target} title={`Rename or move ${target ?? ''}\nLinks to it in other Notes are updated`} onClick={() => target && setField({ kind: 'move', value: target })}>
                <Pencil size={16} />
              </button>
              <button className="danger icon" aria-label="Delete" disabled={!target} title={`Delete ${target ?? ''}\nMoves it to the Trash`} onClick={() => void remove()}>
                <Trash2 size={16} />
              </button>
              <button className="icon" aria-label="Choose Notes folder" title="Choose another Notes folder" onClick={onChooseFolder}>
                <FolderOpen size={16} />
              </button>
            </div>
            {field && (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault()
                  void submitField()
                }}
              >
                <input
                  autoFocus
                  aria-label={field.kind === 'note' ? 'New Note path' : field.kind === 'folder' ? 'New folder path' : 'New path'}
                  value={field.value}
                  onChange={(e) => setField({ ...field, value: e.target.value })}
                  onKeyDown={(e) => e.key === 'Escape' && setField(null)}
                />
                <button type="submit" className="primary small">
                  {field.kind === 'move' ? 'Rename' : 'Create'}
                </button>
                <button type="button" className="small" onClick={() => setField(null)}>
                  Cancel
                </button>
              </form>
            )}
            <ul className="list notes-tree" aria-label="Notes folder">
              {entries?.filter((e) => !hidden(e.path)).map((e) => (
                <li key={e.path} className={e.path === target ? 'selected' : undefined} style={{ paddingLeft: 6 + depthOf(e.path) * 14 }}>
                  <button
                    className="notes-entry"
                    aria-current={e.path === current ? 'page' : undefined}
                    aria-expanded={e.folder ? !collapsed.has(e.path) : undefined}
                    onClick={() => {
                      setPicked(e.path)
                      // The tree folds away only once the Note is open, not when the DM keeps their unsaved edits.
                      if (!e.folder) return void open(e.path).then((ok) => ok && setShowTree(false))
                      const next = new Set(collapsed)
                      if (!next.delete(e.path)) next.add(e.path)
                      setCollapsed(next)
                    }}
                  >
                    {e.folder && (collapsed.has(e.path) ? <ChevronRight size={14} /> : <ChevronDown size={14} />)}
                    {e.folder ? nameOf(e.path) : nameOf(e.path).replace(/\.md$/i, '')}
                  </button>
                </li>
              ))}
            </ul>
            {entries?.length === 0 && <p className="muted small">The Notes folder is empty. Make a Note with New Note.</p>}
          </div>
        )}
        <div className="notes-main">
          <div className="notes-toolbar" onPointerDown={grab} onPointerMove={moveTo} onPointerUp={drop} onLostPointerCapture={drop}>
            <button className="toggle icon" aria-pressed={showTree} disabled={!!listError} aria-label="Notes tree" title="Show or hide the Notes tree" onClick={() => setShowTree(!showTree)}>
              <PanelLeft size={16} />
            </button>
            <button className="icon" aria-label="Back" disabled={history.at <= 0} title="Back" onClick={() => void navigate(back)}>
              <ArrowLeft size={16} />
            </button>
            <button className="icon" aria-label="Forward" disabled={history.at >= history.paths.length - 1} title="Forward" onClick={() => void navigate(forward)}>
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
            {floating ? (
              <button className="icon" aria-label="Dock" title={'Dock to the side\nOr drag the window to the right edge'} onClick={() => onPane({ ...pane, floating: false }, true)}>
                <PanelRight size={16} />
              </button>
            ) : (
              <button className="icon" aria-label="Pop out" title="Pop out over the Map" onClick={popOut}>
                <PictureInPicture2 size={16} />
              </button>
            )}
            <button className="icon" onClick={onClose} title="Close the Notes" aria-label="Close Notes">
              <X size={16} />
            </button>
          </div>
          {searching && (
            <NoteSearch
              key={searchRequest}
              paths={paths}
              onClose={() => setSearching(false)}
              onPick={(path, heading) => {
                setSearching(false)
                // Scroll and fold only once the Note is open, not when the DM keeps their unsaved edits.
                void (path === current ? Promise.resolve(true) : open(path)).then((ok) => {
                  if (!ok) return
                  setShowTree(false)
                  setHeading(heading ? { name: heading } : null)
                })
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
      </aside>
    </>
  )
}
