import { ArrowLeft, ArrowRight, GripHorizontal, PanelRight, Pencil, Pin, Save, X } from 'lucide-react'
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction, type PointerEvent as ReactPointerEvent } from 'react'
import { spellCatalogue } from '../../../core/areaEffects'
import { libraryEntries } from '../../../core/libraryRefs'
import { isImagePath } from '../../../core/noteLinks'
import { noteName } from '../../../core/notePins'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { DescriptionField } from './LibraryConditionsTab'
import { StatBlockDetails } from './LibraryDrawer'
import { LairActionList, LairActionsEditor } from './LibraryLairActionsTab'
import { SpellDetails } from './LibrarySpellsTab'
import { LibraryRefsContext } from './placeEffect'
import { SpellEditor } from './SpellEditor'
import { StatBlockEditor } from './StatBlockEditor'
import { leaveUnsaved, type Ask } from './dialogs'
import { back, currentNote, forward, openInHistory, type NoteHistory } from './noteHistory'
import { NoteImage, NoteView } from './NoteView'
import { closeNoteWindow, focusNoteWindow, keepNoteWindow, openNoteWindow, stepNoteWindow, type LibraryItem, type NoteWindow, type NoteTarget } from './noteWindowList'
import { closeLinkPreview } from './noteEmbeds'
import { useHistoryInput } from './useHistoryInput'
import { useLastNoteEditor } from './lastNoteEditor'
import { useNoteFile } from './useNoteFile'
import { arrange } from './windowsProto/spot'
import { SectionStrip, startsWithName, useJump, useNoteLook, useWindowSize } from './noteProto/NoteProto'

const UNSAVED = 'This Note has edits you have not saved.'
const unsavedItem = (kind: string) => `This ${kind} has edits you have not saved. Leave it without saving?`

/** The windows with unsaved edits, each with its save; null for a Library item's, whose editor saves only by its own button. */
type Unsaved = Map<number, (() => Promise<boolean>) | null>

/** Saves each in turn, stopping at one that fails or is kept back; undefined when one cannot be saved from here. */
function saveAll(saves: ((() => Promise<boolean>) | null)[]) {
  if (saves.some((save) => !save)) return undefined
  return async () => {
    for (const save of saves) if (!(await save!())) return false
    return true
  }
}

/** The DM Screen's Note windows (#318), and a check before a switch of Project or Notes folder drops their unsaved edits. */
export function useNoteWindows(ask: Ask) {
  const [windows, setRaw] = useState<NoteWindow[]>([])
  /** PROTOTYPE (#355), D: finds each new window a free spot, however it was opened. */
  const arranging = useRef(false)
  const setWindows = useCallback<Dispatch<SetStateAction<NoteWindow[]>>>((next) => setRaw((ws) => {
    const after = typeof next === 'function' ? next(ws) : next
    return arranging.current ? arrange(ws, after) : after
  }), [])
  const dirty = useRef<Unsaved>(new Map())
  const leave = useCallback(async () => {
    if (dirty.current.size && !(await leaveUnsaved(ask, UNSAVED, saveAll([...dirty.current.values()])))) return false
    dirty.current.clear()
    return true
  }, [ask])
  const windowsRef = useRef(windows)
  windowsRef.current = windows
  /** Closes the windows `shows` picks; one with unsaved edits asks first. False when the DM keeps it. */
  const closeWhere = useCallback(
    async (shows: (w: NoteWindow) => boolean, question: string) => {
      const ids = windowsRef.current.filter(shows).map((w) => w.id)
      const saves = ids.filter((id) => dirty.current.has(id)).map((id) => dirty.current.get(id)!)
      if (saves.length && !(await leaveUnsaved(ask, question, saveAll(saves)))) return false
      setWindows((ws) => ws.filter((w) => !ids.includes(w.id)))
      return true
    },
    [ask, setWindows],
  )
  /** Closes the windows showing `path` (#329), so a Note opened in the drawer is not shown twice. */
  const closeNote = useCallback((path: string) => closeWhere((w) => !w.item && currentNote(w.history) === path, UNSAVED), [closeWhere])
  /** Closes the window showing a Library item (#337), so it never has two editors. */
  const closeItem = useCallback(
    (item: LibraryItem) => closeWhere((w) => w.item?.kind === item.kind && w.item.id === item.id, unsavedItem(item.kind)),
    [closeWhere],
  )
  return { arranging, windows, setWindows, dirty, leave, closeNote, closeItem }
}

/** Focus moves into a Note window when it opens or comes to the front (Map Pin, Search all), so Esc reaches it. */
function useFocusOnTop(box: RefObject<HTMLElement | null>, { z, restoredZ }: NoteWindow) {
  useEffect(() => {
    const el = box.current
    if (z !== restoredZ && el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
  }, [box, z, restoredZ])
}

/** Moves a Note window by its header, from a pointer down there. */
function dragWindow(e: ReactPointerEvent, win: NoteWindow, setWindows: Dispatch<SetStateAction<NoteWindow[]>>) {
  if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  // From where it is drawn, which is not `at` when the app window became too small for it.
  const box = el.closest<HTMLElement>('.note-window')!
  const dx = e.clientX - box.offsetLeft
  const dy = e.clientY - box.offsetTop
  const move = (ev: PointerEvent) => setWindows((ws) => ws.map((w) => (w.id === win.id ? { ...w, at: { x: ev.clientX - dx, y: ev.clientY - dy } } : w)))
  // Fired after pointerup and pointercancel alike, since the header holds the pointer.
  const end = () => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('lostpointercapture', end)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('lostpointercapture', end)
}

/**
 * The Note windows floating over the DM Map: each shows one Note with the drawer's live view, moves by its header,
 * resizes by its corner and closes; links open in the same window (with Back and Forward), Ctrl+click in a new one.
 * Or one Library item (#337), its card and the Library drawer's editor. DM-only and never saved with the Project.
 */
export function NoteWindows({ state, folder, library, onLibraryChange, ask, onOpenInDrawer, onError, onFilesAdded, headerActions }: {
  state: ReturnType<typeof useNoteWindows>
  /** The Library, for the windows showing its items. */
  library: LibraryView | null
  /** The Library after an item was changed in a window. */
  onLibraryChange: (library: LibraryView) => void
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
  const open = windows.some((w) => !w.item)
  useEffect(() => void (open && refresh()), [open, folder, refresh])
  return (
    <div className="note-windows">
      {windows.map((w) =>
        w.item ? (
          <LibraryWindowBox key={w.id} win={w} item={w.item} library={library} ask={ask} setWindows={setWindows} unsaved={dirty.current} onLibraryChange={onLibraryChange} />
        ) : (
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
        ),
      )}
    </div>
  )
}

/** Drawn inside the app window, however small it is now; `at` keeps the place it was given. */
const placeOf = ({ at, size, z }: NoteWindow) => ({
  left: `max(0px, min(${at.x}px, 100vw - ${size?.w ?? 440}px))`,
  top: `max(0px, min(${at.y}px, 100vh - ${size?.h ?? 360}px))`,
  zIndex: z,
  ...(size && { width: size.w, height: size.h }),
})

/** PROTOTYPE (#355), D: pins the reading window, so the next item opens beside it instead of in it. */
function PinButton({ win, setWindows }: { win: NoteWindow; setWindows: Dispatch<SetStateAction<NoteWindow[]>> }) {
  if (win.reader === undefined) return null
  return (
    <button className={`icon${win.reader ? '' : ' active'}`} aria-label="Keep open" aria-pressed={!win.reader} title={win.reader ? 'Keep open (or double-click the bar)\nThe next item then opens beside it, instead of in it' : 'Kept open. Click to let the next item replace it'} onClick={() => setWindows((ws) => ws.map((w) => (w.id === win.id ? { ...w, reader: !win.reader } : win.reader || w.reader === undefined ? w : { ...w, reader: false })))}>
      <Pin size={16} />
    </button>
  )
}

function NoteWindowBox({ win, folder, paths, ask, setWindows, unsaved, onOpenInDrawer, onError, onCreated, onFilesAdded, headerActions }: {
  win: NoteWindow
  folder: string | null
  paths: string[] | null
  ask: Ask
  setWindows: Dispatch<SetStateAction<NoteWindow[]>>
  /** The windows with unsaved edits, which this one joins (with its save) and leaves. */
  unsaved: Unsaved
  onOpenInDrawer: (path: string) => void
  onError: (message: string) => void
  onCreated: () => Promise<void>
  onFilesAdded: (paths: string[]) => void
  headerActions?: (path: string) => ReactNode
}) {
  const current = currentNote(win.history)!
  const { text, setDraft, loaded, dirty, save, viewLoads } = useNoteFile(current, folder, onError)
  const [heading, setHeading] = useState<NoteTarget | null>(null)
  useEffect(() => setHeading(null), [viewLoads])
  useEffect(() => setHeading(win.heading ?? null), [win.heading])
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  useEffect(() => {
    if (!dirty) return
    unsaved.set(win.id, save)
    return () => void unsaved.delete(win.id)
  }, [dirty, save, unsaved, win.id])
  const leave = async () => !dirtyRef.current || leaveUnsaved(ask, UNSAVED, save)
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
  useFocusOnTop(box, win)
  // PROTOTYPE (#366)
  const look = useNoteLook()
  const [tools, setTools] = useState(false)
  useWindowSize(box)
  useJump(current, (name) => setHeading({ name }))
  const folderName = current.split('/').slice(0, -1).join(' / ')

  return (
    <section
      ref={box}
      className="note-window"
      tabIndex={-1}
      role="dialog"
      aria-label={`Note window ${name}`}
      data-win={win.id}
      data-reader={!!win.reader}
      style={placeOf(win)}
      data-tools={tools}
      data-titled={text !== null && startsWithName(text, name)}
      onPointerDownCapture={() => setWindows((ws) => focusNoteWindow(ws, win.id))}
      onKeyDown={(e) => {
        // Esc closes the window with focus, as its X does; an editor popup that took the Esc (the [[ or / list) stays first.
        if (e.key !== 'Escape' || e.defaultPrevented) return
        e.stopPropagation()
        if (!closeLinkPreview(e.currentTarget)) void close()
      }}
      {...historyInput}
    >
      <div className="notes-header" title="Drag to move" onPointerDown={(e) => dragWindow(e, win, setWindows)} onDoubleClick={(e) => !(e.target as HTMLElement).closest('button') && setWindows((ws) => keepNoteWindow(ws, win.id))}>
        <GripHorizontal size={16} className="muted" />
        {(look === 'Today' || win.history.at > 0) && <button className="icon" aria-label="Back" disabled={win.history.at <= 0} title="Back (Alt+←, mouse Back)" onClick={() => void navigate(back)}>
          <ArrowLeft size={16} />
        </button>}
        {(look === 'Today' || win.history.at < win.history.paths.length - 1) && <button className="icon" aria-label="Forward" disabled={win.history.at >= win.history.paths.length - 1} title="Forward (Alt+→, mouse Forward)" onClick={() => void navigate(forward)}>
          <ArrowRight size={16} />
        </button>}
        {look !== 'Today' && folderName && <span className="nh-folder">{folderName} /</span>}
        <strong className="note-window-title" title={current}>
          {name}
          {dirty && ' •'}
        </strong>
        <span className="notes-header-fill" />
        <span className="nh-actions">{headerActions?.(current)}</span>
        {look === 'Sections' && !isImagePath(current) && <button className={`icon${tools ? ' active' : ''}`} aria-label="Formatting bar" aria-pressed={tools} title="Show the formatting bar" onClick={() => setTools(!tools)}><Pencil size={16} /></button>}
        {look !== 'Today' && dirty && <button className="icon nh-save" aria-label="Save" title="Save (Ctrl+S)" onClick={() => void save()}><Save size={16} /></button>}
        {look === 'Today' && !isImagePath(current) && (
          <button className="primary small" disabled={!dirty} onClick={() => void save()} title="Save (Ctrl+S)">
            <Save size={14} /> Save
          </button>
        )}
        <button className="icon" aria-label="Open in drawer" title="Open in drawer" onClick={() => onOpenInDrawer(current)}>
          <PanelRight size={16} />
        </button>
        <PinButton win={win} setWindows={setWindows} />
        <button className="icon" aria-label="Close" title="Close" onClick={() => void close()}>
          <X size={16} />
        </button>
      </div>
      {look === 'Sections' && text !== null && loaded === current && <SectionStrip text={text} name={name} onJump={(name) => setHeading({ name })} />}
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

/**
 * A Note window showing one Library item (#337): its card as the Library drawer shows it, and Edit for the drawer's
 * own editor; Save writes to the Library (placed Tokens keep their copy), Cancel or Esc goes back to the card.
 */
function LibraryWindowBox({ win, item, library, ask, setWindows, unsaved, onLibraryChange }: {
  win: NoteWindow
  item: LibraryItem
  library: LibraryView | null
  ask: Ask
  setWindows: Dispatch<SetStateAction<NoteWindow[]>>
  unsaved: Unsaved
  onLibraryChange: (library: LibraryView) => void
}) {
  const refs = useContext(LibraryRefsContext)
  const entry = useMemo(() => library && libraryEntries(library).find((e) => e.kind === item.kind && e.id === item.id), [library, item])
  const [editing, setEditing] = useState(false)
  /** The editor's draft differs from the saved item, whether typed or changed with a button. */
  const [changed, setChanged] = useState(false)
  const dirty = editing && changed
  useEffect(() => {
    if (!dirty) return
    unsaved.set(win.id, null)
    return () => void unsaved.delete(win.id)
  }, [dirty, unsaved, win.id])
  const leave = async () => !dirty || leaveUnsaved(ask, unsavedItem(item.kind))
  const back = () => (setEditing(false), setChanged(false))
  const close = async () => (await leave()) && setWindows((ws) => closeNoteWindow(ws, win.id))
  /** After a Save: the Library changed, and the item may have a new id (a built-in Spell saved as a Library copy). */
  const saved = (changed: LibraryView, id: string) => {
    onLibraryChange(changed)
    setWindows((ws) => ws.map((w) => (w.id === win.id ? { ...w, item: { kind: item.kind, id } } : w)))
    back()
  }
  const name = entry?.name ?? item.id
  const edit = () => setEditing(true)
  const itemBox = useRef<HTMLElement>(null)
  useFocusOnTop(itemBox, win)
  useWindowSize(itemBox)

  let body: ReactNode = <p className="muted small">Not in the Library any more.</p>
  if (library && entry?.kind === 'Stat Block') {
    const statBlock = library.statBlocks.find((s) => s.id === item.id)!
    body = editing ? <StatBlockEditor statBlock={statBlock} library={library} onLibraryChange={onLibraryChange} onSaved={saved} onCancel={back} onDirtyChange={setChanged} /> : <StatBlockDetails statBlock={statBlock} warning={null} onEdit={edit} />
  } else if (library && entry?.kind === 'Spell') {
    const spell = spellCatalogue(library.spells).find((s) => s.id === item.id)!
    body = editing ? <SpellEditor spell={spell} builtIn={spell.kind === 'srd'} onSaved={saved} onCancel={back} onDirtyChange={setChanged} /> : <SpellDetails spell={spell} onEdit={edit} />
  } else if (entry?.kind === 'Lair Actions') {
    body = editing ? (
      <LairActionsEditor entry={entry.lairActions} onSaved={(after) => saved(after, item.id)} onCancel={back} onDirtyChange={setChanged} />
    ) : (
      <div className="library-details">
        <div className="row">
          <button onClick={edit} aria-label={`Edit ${name}`} title="Edit these Lair Actions">
            <Pencil size={14} /> Edit
          </button>
        </div>
        <h3>{name}</h3>
        <LairActionList actions={entry.lairActions.actions} />
      </div>
    )
  } else if (library && entry?.kind === 'Condition') {
    const custom = library.customConditions.find((c) => c.name === item.id)
    body = (
      <div className="library-details" aria-label={`${name} Condition`}>
        {custom && (
          <div className="row">
            {editing ? (
              <>
                <DescriptionField condition={custom} onSaved={(r) => r.ok && onLibraryChange(r.library)} />
                <button onClick={back}>Done</button>
              </>
            ) : (
              <button onClick={edit} aria-label={`Edit ${name}`} title="Edit its description">
                <Pencil size={14} /> Edit
              </button>
            )}
          </div>
        )}
        <h3>{name}</h3>
        <p className="small">{custom ? custom.description || 'A Custom Condition.' : 'A 5e condition.'}</p>
      </div>
    )
  }

  return (
    <section
      ref={itemBox}
      data-item
      className="note-window"
      tabIndex={-1}
      role="dialog"
      aria-label={`Note window ${name}`}
      data-win={win.id}
      data-reader={!!win.reader}
      style={placeOf(win)}
      onPointerDownCapture={() => setWindows((ws) => focusNoteWindow(ws, win.id))}
      onKeyDown={(e) => {
        // Esc: in Edit, back to the card; on the card, close as the X does.
        if (e.key !== 'Escape' || e.defaultPrevented) return
        e.stopPropagation()
        if (editing) void leave().then((ok) => ok && back())
        else void close()
      }}
    >
      <div className="notes-header" title="Drag to move" onPointerDown={(e) => dragWindow(e, win, setWindows)} onDoubleClick={(e) => !(e.target as HTMLElement).closest('button') && setWindows((ws) => keepNoteWindow(ws, win.id))}>
        <GripHorizontal size={16} className="muted" />
        <strong className="note-window-title" title={`${name} (${item.kind})`}>
          {name}
          {dirty && ' •'}
        </strong>
        <span className="muted small">{item.kind}</span>
        <span className="notes-header-fill" />
        {entry && (
          <button className="icon" aria-label="Open in drawer" title="Open in the Library drawer (closes this window)" onClick={() => refs.open(entry, true)}>
            <PanelRight size={16} />
          </button>
        )}
        <PinButton win={win} setWindows={setWindows} />
        <button className="icon" aria-label="Close" title="Close" onClick={() => void close()}>
          <X size={16} />
        </button>
      </div>
      <div className="note-window-body">{body}</div>
    </section>
  )
}
