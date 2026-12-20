import { ArrowLeft, ArrowRight, GripHorizontal, PanelRight, Save, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction, type PointerEvent as ReactPointerEvent } from 'react'
import { isImagePath } from '../../../core/noteLinks'
import { noteName } from '../../../core/notePins'
import { api } from '../api'
import type { Ask } from './dialogs'
import { back, currentNote, forward, openInHistory, type NoteHistory } from './noteHistory'
import { NoteImage, NoteView } from './NoteView'
import { closeNoteWindow, focusNoteWindow, openNoteWindow, stepNoteWindow, type NoteWindow } from './noteWindowList'
import { useHistoryInput } from './useHistoryInput'
import { useLastNoteEditor } from './lastNoteEditor'
import { useNoteFile } from './useNoteFile'

const UNSAVED = 'This Note has edits you have not saved. Leave it without saving?'

/** The DM Screen's Note windows (#318), and a check before a switch of Project or Notes folder drops their unsaved edits. */
export function useNoteWindows(ask: Ask) {
  const [windows, setWindows] = useState<NoteWindow[]>([])
  /** The windows with unsaved edits. */
  const dirty = useRef(new Set<number>())
  const leave = useCallback(async () => {
    if (dirty.current.size && !(await ask(UNSAVED, 'Leave without saving'))) return false
    dirty.current.clear()
    return true
  }, [ask])
  const windowsRef = useRef(windows)
  windowsRef.current = windows
  /** Closes the windows showing `path` (#329); one with unsaved edits asks first. False when the DM keeps it. */
  const closeNote = useCallback(
    async (path: string) => {
      const ids = windowsRef.current.filter((w) => currentNote(w.history) === path).map((w) => w.id)
      if (ids.some((id) => dirty.current.has(id)) && !(await ask(UNSAVED, 'Leave without saving'))) return false
      setWindows((ws) => ws.filter((w) => !ids.includes(w.id)))
      return true
    },
    [ask],
  )
  return { windows, setWindows, dirty, leave, closeNote }
}

/**
 * The Note windows floating over the DM Map: each shows one Note with the drawer's live view, moves by its header,
 * resizes by its corner and closes; links open in the same window (with Back and Forward), Ctrl+click in a new one.
 * DM-only and never saved with the Project.
 */
export function NoteWindows({ state, folder, ask, onOpenInDrawer, onError, onFilesAdded, headerActions }: {
  state: ReturnType<typeof useNoteWindows>
  /** The Notes folder, to list its Notes again when the DM picks another. */
  folder: string | null
  ask: Ask
  onOpenInDrawer: (path: string) => void
  onError: (message: string) => void
  /** Files were dropped or pasted into a Note (their paths), for the tree's Undo. */
  onFilesAdded: (paths: string[]) => void
  /** More buttons for a window's header, for the Note it shows (Show to players, #319). */
  headerActions?: (path: string) => ReactNode
}) {
  const { windows, setWindows, dirty } = state
  /** Null until listed: a Note view draws its links against the list it starts with. */
  const [paths, setPaths] = useState<string[] | null>(null)
  const refresh = useCallback(async () => {
    const r = await api.listNotes()
    setPaths(r.ok ? r.value.filter((e) => !e.folder).map((e) => e.path) : [])
  }, [])
  const open = windows.length > 0
  useEffect(() => void (open && refresh()), [open, folder, refresh])
  return (
    <div className="note-windows">
      {windows.map((w) => (
        <NoteWindowBox
          key={w.id}
          win={w}
          folder={folder}
          paths={paths}
          ask={ask}
          setWindows={setWindows}
          unsaved={dirty.current}
          onOpenInDrawer={onOpenInDrawer}
          onError={onError}
          onCreated={refresh}
          onFilesAdded={onFilesAdded}
          headerActions={headerActions}
        />
      ))}
    </div>
  )
}

function NoteWindowBox({ win, folder, paths, ask, setWindows, unsaved, onOpenInDrawer, onError, onCreated, onFilesAdded, headerActions }: {
  win: NoteWindow
  folder: string | null
  paths: string[] | null
  ask: Ask
  setWindows: Dispatch<SetStateAction<NoteWindow[]>>
  /** The windows with unsaved edits, which this one joins and leaves. */
  unsaved: Set<number>
  onOpenInDrawer: (path: string) => void
  onError: (message: string) => void
  onCreated: () => Promise<void>
  onFilesAdded: (paths: string[]) => void
  headerActions?: (path: string) => ReactNode
}) {
  const current = currentNote(win.history)!
  const { text, setDraft, loaded, dirty, save, viewLoads } = useNoteFile(current, folder, onError)
  const [heading, setHeading] = useState<{ name: string } | { line: number } | null>(null)
  useEffect(() => setHeading(null), [viewLoads])
  useEffect(() => setHeading(win.heading ?? null), [win.heading])
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  useEffect(() => {
    if (!dirty) return
    unsaved.add(win.id)
    return () => void unsaved.delete(win.id)
  }, [dirty, unsaved, win.id])
  const leave = async () => !dirtyRef.current || !!(await ask(UNSAVED, 'Leave without saving'))
  const navigate = async (step: (h: NoteHistory) => NoteHistory) => {
    if (!(await leave())) return false
    setWindows((ws) => stepNoteWindow(ws, win.id, step))
    return true
  }
  const close = async () => (await leave()) && setWindows((ws) => closeNoteWindow(ws, win.id))
  const box = useRef<HTMLElement>(null)
  const historyInput = useHistoryInput(box, navigate)
  const name = noteName(current)
  const onEditorFocus = useLastNoteEditor(save)

  const drag = (e: ReactPointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const dx = e.clientX - win.at.x
    const dy = e.clientY - win.at.y
    const move = (ev: PointerEvent) => setWindows((ws) => ws.map((w) => (w.id === win.id ? { ...w, at: { x: ev.clientX - dx, y: ev.clientY - dy } } : w)))
    // Fired after pointerup and pointercancel alike, since the header holds the pointer.
    const end = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('lostpointercapture', end)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('lostpointercapture', end)
  }

  return (
    <section
      ref={box}
      className="note-window"
      role="dialog"
      aria-label={`Note window ${name}`}
      style={{ left: win.at.x, top: win.at.y, zIndex: win.z }}
      onPointerDownCapture={() => setWindows((ws) => focusNoteWindow(ws, win.id))}
      {...historyInput}
    >
      <div className="notes-header" title="Drag to move" onPointerDown={drag}>
        <GripHorizontal size={16} className="muted" />
        <button className="icon" aria-label="Back" disabled={win.history.at <= 0} title="Back (Alt+←, mouse Back)" onClick={() => void navigate(back)}>
          <ArrowLeft size={16} />
        </button>
        <button className="icon" aria-label="Forward" disabled={win.history.at >= win.history.paths.length - 1} title="Forward (Alt+→, mouse Forward)" onClick={() => void navigate(forward)}>
          <ArrowRight size={16} />
        </button>
        <strong className="note-window-title" title={current}>
          {name}
          {dirty && ' •'}
        </strong>
        <span className="notes-header-fill" />
        {headerActions?.(current)}
        {!isImagePath(current) && (
          <button className="primary small" disabled={!dirty} onClick={() => void save()} title="Save (Ctrl+S)">
            <Save size={14} /> Save
          </button>
        )}
        <button className="icon" aria-label="Open in drawer" title="Open in drawer" onClick={() => onOpenInDrawer(current)}>
          <PanelRight size={16} />
        </button>
        <button className="icon" aria-label="Close" title="Close" onClick={() => void close()}>
          <X size={16} />
        </button>
      </div>
      <div className="note-window-body" onFocus={onEditorFocus}>
        {isImagePath(current) ? (
          <NoteImage path={current} />
        ) : (
          text !== null &&
          paths &&
          loaded === current && (
            <NoteView
              key={`${current} ${viewLoads}`}
              path={current}
              text={text}
              paths={paths}
              heading={heading}
              onChange={setDraft}
              onSave={() => void save()}
              onFollowLink={(path, name) => void navigate((h) => openInHistory(h, path)).then((ok) => ok && setHeading(name ? { name } : null))}
              onFollowLinkInNew={(path, name) => setWindows((ws) => openNoteWindow(ws, path, { x: win.at.x + 30, y: win.at.y + 30 }, name))}
              onCreateNote={(path) =>
                void api.createNote(path).then(async (r) => {
                  if (!r.ok) return onError(r.error)
                  await onCreated()
                  void navigate((h) => openInHistory(h, path))
                })
              }
              onFilesAdded={(added) => (void onCreated(), onFilesAdded(added))}
              onError={onError}
            />
          )
        )}
      </div>
    </section>
  )
}
