import { ArrowLeftIcon, ArrowRightIcon, ArrowSquareOutIcon, DotsSixIcon, FloppyDiskIcon, PencilSimpleIcon, PushPinIcon, XIcon } from '@phosphor-icons/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { spellCatalogue } from '../../../core/areaEffects'
import { libraryEntries } from '../../../core/libraryRefs'
import { isImagePath } from '../../../core/noteLinks'
import { noteName } from '../../../core/notePins'
import type { PcView } from '../../../core/types'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { CharacterSheetView } from './CharacterSheetView'
import { DescriptionField } from './LibraryConditionsTab'
import { StatBlockDetails } from './LibraryDrawer'
import { LairActionList, LairActionsEditor } from './LibraryLairActionsTab'
import { SpellDetails } from './LibrarySpellsTab'
import { SpellEditor } from './SpellEditor'
import { StatBlockEditor } from './StatBlockEditor'
import { leaveUnsaved, type Ask } from './dialogs'
import { back, currentNote, forward, openInHistory, under, type NoteHistory } from './noteHistory'
import { NoteImage, NoteView } from './NoteView'
import {
  ITEM_WINDOW_LEAST,
  closedByEsc,
  focusItemWindow,
  keepItemWindow,
  lastUsedNote,
  moveInItemWindows,
  openItemWindow,
  placeItemWindow,
  showSavedItem,
  stepItemWindow,
  stepOf,
  toggleKept,
  type ItemWindow,
  type LibraryItem,
  type NoteTarget,
  type OpenHow,
  type OpenItem,
} from './itemWindowList'
import { FloatingBox } from './FloatingBox'
import { useFloatingRoom } from './floatingRoom'
import { freeAreaNow, roomNow } from './freeArea'
import { closeLinkPreview } from './noteEmbeds'
import { NO_FLOATING, stackTop, type Floating } from './savedWindows'
import { useHistoryInput } from './useHistoryInput'
import { useLastNoteEditor } from './lastNoteEditor'
import { dirOf, nameOf } from './noteFiles'
import { useNoteFile } from './useNoteFile'
import type { NotesList } from './useNotesList'
import { VAULT_FOLDS_UNDER, firstVaultBox, toggledSection, type VaultSection, type VaultWindow } from './vaultSections'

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

/** The Vault changed and brought on top. */
const raiseVault = (now: Floating, to: Partial<VaultWindow> = {}): Floating => ({ ...now, vault: { ...now.vault, ...to, z: stackTop(now) + 1, quiet: false } })

const unsavedIn = (w: ItemWindow) => (w.item ? unsavedItem(w.item.kind) : UNSAVED)

/**
 * The windows floating over the DM View's Map: the Item windows (#318, #394) and the Vault (#396), which share one stack.
 * What is open, and every way to open, change and close one that asks about unsaved edits. `mapTakesEsc` says whether an Esc inside a window goes to the Map (`escapeTakenBy`).
 */
export function useItemWindows(ask: Ask, mapTakesEsc: () => boolean) {
  const [floating, setFloating] = useState(NO_FLOATING)
  const { windows, vault } = floating
  /** Changes the Item windows; `othersZ` is the highest place in the stack of the rest, the Vault or a window that waits (`topZ`). */
  const setWindows = useCallback(
    (change: (ws: ItemWindow[], othersZ: number) => ItemWindow[]) =>
      setFloating((now) => {
        const windows = change(now.windows, stackTop({ ...now, windows: [] }))
        return windows === now.windows ? now : { ...now, windows }
      }),
    [],
  )
  const changeVault = useCallback((to: Partial<VaultWindow>) => setFloating((now) => ({ ...now, vault: { ...now.vault, ...to } })), [])
  const vaultToFront = useCallback(
    () => setFloating((now) => (now.vault.z < stackTop(now) ? raiseVault(now) : now)),
    [],
  )
  const toggleVault = useCallback((section?: VaultSection) => {
    const first = firstVaultBox(freeAreaNow(), document.querySelector('.send-box-stack')?.getBoundingClientRect().top ?? null)
    setFloating((now) => {
      const to = toggledSection(now.vault, section)
      return to.open ? raiseVault(now, { ...to, box: now.vault.box ?? first }) : { ...now, vault: { ...now.vault, ...to } }
    })
  }, [])
  const unsaved = useRef<Unsaved>(new Map())
  /** Before a switch of Project, which takes them all; until it does, a window's edits still count as unsaved. */
  const leave = useCallback(async () => !unsaved.current.size || leaveUnsaved(ask, UNSAVED, saveAll([...unsaved.current.values()])), [ask])
  const windowsRef = useRef(windows)
  windowsRef.current = windows
  /** Switches Notes folder with `pick`, which says whether the DM picked one: that closes the open Notes, first asking about their unsaved edits. */
  const leaveNotesFor = useCallback(
    async (pick: () => Promise<boolean>) => {
      const notes = windowsRef.current.filter((w) => !w.item)
      const edits = notes.flatMap((w) => unsaved.current.get(w.id) ?? [])
      if (edits.length && !(await leaveUnsaved(ask, UNSAVED, saveAll(edits)))) return
      if (await pick()) setWindows((ws) => ws.filter((w) => !notes.some((n) => n.id === w.id)))
    },
    [ask, setWindows],
  )
  const vaultOpen = useRef(vault.open)
  vaultOpen.current = vault.open
  const open = useCallback((what: OpenItem, { underVault, ...how }: Omit<OpenHow, 'unsaved' | 'room' | 'othersZ'> & { underVault?: boolean }) => {
    const [edited, room] = [new Set(unsaved.current.keys()), roomNow(underVault)]
    setWindows((ws, othersZ) => openItemWindow(ws, what, { ...how, room, unsaved: edited, othersZ }))
  }, [setWindows])
  /** Opens an item from a row of the Vault, which folds first where the DM View is small (#400): drawn so before the room is measured, the item goes right under its bar. */
  const openFromVault = useCallback(
    (what: OpenItem, { keep, quiet = false }: { keep: boolean; quiet?: boolean }) => {
      const folds = window.innerWidth < VAULT_FOLDS_UNDER
      if (folds) flushSync(() => changeVault({ folded: true }))
      open(what, { keep, quiet: quiet && !folds, underVault: folds })
    },
    [open, changeVault],
  )
  /** Closes the windows `picked` picks; one with unsaved edits asks first. False when the DM keeps it. */
  const closeWhere = useCallback(
    async (picked: (w: ItemWindow) => boolean) => {
      const closing = windowsRef.current.filter(picked)
      const edited = closing.filter((w) => unsaved.current.has(w.id))
      if (edited.length && !(await leaveUnsaved(ask, unsavedIn(edited[0]), saveAll(edited.map((w) => unsaved.current.get(w.id)!))))) return false
      setWindows((ws) => ws.filter((w) => !closing.some((c) => c.id === w.id)))
      return true
    },
    [ask, setWindows],
  )
  const close = useCallback((id: number) => closeWhere((w) => w.id === id), [closeWhere])
  /** Closes the windows showing `path` (#329), once it is shown to players. */
  const closeNote = useCallback((path: string) => closeWhere((w) => !w.item && currentNote(w.history) === path), [closeWhere])
  /** Saves the Notes with unsaved edits, or only those `within` a Note or folder, asking nothing but what a save asks; false when one is not saved. */
  const saveNotes = useCallback(async (within?: string) => {
    const edited = windowsRef.current.filter((w) => !w.item && unsaved.current.has(w.id) && (within === undefined || under(currentNote(w.history)!, within)))
    const save = saveAll(edited.map((w) => unsaved.current.get(w.id)!))
    return !!save && save()
  }, [])
  /** Counts the moves and deletes in the Notes tree, after which the open Notes are read again: links in them may be rewritten. */
  const [moves, setMoves] = useState(0)
  /** A Note or folder moved from `from` to `to`, or was deleted (`to` in `.trash`). */
  const noteMoved = useCallback(
    (from: string, to: string) => {
      setWindows((ws) => moveInItemWindows(ws, from, to))
      setMoves((n) => n + 1)
    },
    [setWindows],
  )
  /** Whether a window with a Library item has unsaved edits. */
  const libraryUnsaved = useCallback(() => windowsRef.current.some((w) => w.item && unsaved.current.has(w.id)), [])
  /** Whether Esc on the Map has a window to close, the Vault included. */
  const escCloses = useCallback(() => closedByEsc(windowsRef.current, null, vaultOpen.current) !== null, [])
  /** Esc inside window `inside`, or on the Map or in the Vault (null). */
  const closeByEsc = useCallback(
    (inside: number | null) => {
      const id = closedByEsc(windowsRef.current, inside, vaultOpen.current)
      if (id === 'vault') changeVault({ open: false })
      else if (id !== null) void close(id)
    },
    [close, changeVault],
  )
  /** Follows a link in window `id`, or goes Back or Forward, asking first about its unsaved edits unless another window shows that Note. */
  const step = useCallback(
    async (id: number, to: (h: NoteHistory) => NoteHistory, target?: NoteTarget) => {
      const win = windowsRef.current.find((w) => w.id === id)
      if (!win) return false
      const leaves = 'history' in stepOf(windowsRef.current, win, to)
      if (leaves && unsaved.current.has(id) && !(await leaveUnsaved(ask, UNSAVED, unsaved.current.get(id)!))) return false
      setWindows((ws, othersZ) => stepItemWindow(ws, id, to, othersZ, target))
      return true
    },
    [ask, setWindows],
  )
  const vaultState = useMemo<VaultState>(() => ({ ...vault, change: changeVault, toFront: vaultToFront, toggle: toggleVault, openItem: openFromVault }), [vault, changeVault, vaultToFront, toggleVault, openFromVault])
  return { floating, setFloating, windows, setWindows, unsaved: unsaved.current, leave, leaveNotesFor, open, close, closeNote, saveNotes, noteMoved, moves, libraryUnsaved, escCloses, closeByEsc, mapTakesEsc, step, vault: vaultState }
}
/** The Vault window as it is now, and what changes it: all that `Vault` needs of the stack it shares with the Item windows. */
export interface VaultState extends VaultWindow {
  change: (to: Partial<VaultWindow>) => void
  /** The DM used it: it comes on top. */
  toFront: () => void
  /** Opens it, on top, where it was last, at `section` or the one it was last at, or unfolds it there; or closes it (`toggledSection`). */
  toggle: (section?: VaultSection) => void
  /** Opens an item one of its rows shows, in the Reading window or one that is kept open; `quiet` leaves the focus on the row, unless that folds away. */
  openItem: (what: OpenItem, how: { keep: boolean; quiet?: boolean }) => void
}
export type ItemWindowsState = ReturnType<typeof useItemWindows>

/** Holds window `id` as one with unsaved edits, with its `save`, while `dirty`. */
function useUnsaved(unsaved: Unsaved, id: number, dirty: boolean, save: (() => Promise<boolean>) | null) {
  // Before anything else can happen: an item opened next must not replace it.
  useLayoutEffect(() => {
    if (!dirty) return
    unsaved.set(id, save)
    return () => void unsaved.delete(id)
  }, [dirty, save, unsaved, id])
}

/** The frame of an Item window (`FloatingBox`): its title bar, a double click on which keeps it open, and Esc. */
function WindowFrame({ win, state, name, plain = false, inFolder, title, dirty, box, historyInput, before, actions, onEsc, children }: {
  win: ItemWindow
  state: ItemWindowsState
  name: string
  /** A plain title bar on one line, without a border or grip: a Note's (#408). */
  plain?: boolean
  /** The name of the folder it is in, before its own where there is room; none at the top of the Notes folder. */
  inFolder?: string
  /** What resting on the name says. */
  title: string
  dirty: boolean
  box: RefObject<HTMLElement>
  historyInput?: ReturnType<typeof useHistoryInput>
  /** In the title bar, before the name and after it. */
  before?: ReactNode
  actions?: ReactNode
  /** Takes an Esc for something open in the window; false to let it close the window. */
  onEsc: (box: HTMLElement) => boolean
  children: ReactNode
}) {
  const { setWindows } = state
  const { id, kept } = win
  return (
    <FloatingBox
      box={box}
      className={plain ? 'item-window plain-bar' : 'item-window'}
      label={`Item window ${name}`}
      place={{ ...win.at, w: win.size.width, h: win.size.height }}
      least={ITEM_WINDOW_LEAST}
      room={useFloatingRoom(false)}
      z={win.z}
      quiet={win.quiet}
      onUsed={() => setWindows((ws, othersZ) => focusItemWindow(ws, id, othersZ))}
      onPlace={({ x, y, w, h }) => setWindows((ws) => placeItemWindow(ws, id, { x, y }, { width: w, height: h }))}
      onKeyDown={(e) => {
        // Esc closes the window with focus, as its X does; an editor popup that took the Esc (the [[ or / list) stays first.
        // While the DM places something, the Esc goes on to the Map and ends that; the window stays (#343).
        if (e.key !== 'Escape' || e.defaultPrevented || state.mapTakesEsc()) return
        e.stopPropagation()
        if (!onEsc(e.currentTarget)) state.closeByEsc(id)
      }}
      {...historyInput}
      barTitle={kept ? 'Drag to move' : 'Drag to move, double-click to keep open'}
      onBarDoubleClick={() => setWindows((ws) => keepItemWindow(ws, id))}
      bar={
        <>
          {!plain && <DotsSixIcon size={16} className="muted" />}
          {before}
          <span className="item-window-name">
            {inFolder && <span>{inFolder} /</span>}
            <strong className="item-window-title" title={title}>
              {name}
              {dirty && ' •'}
            </strong>
          </span>
          {actions}
          <button
            className="toggle icon"
            aria-label="Keep open"
            aria-pressed={kept}
            title={kept ? 'Kept open: click to let the next item replace it' : 'Keep open: the next item opens beside it, instead of in its place'}
            onClick={() => setWindows((ws) => toggleKept(ws, id))}
          >
            <PushPinIcon size={16} weight={kept ? 'fill' : 'regular'} />
          </button>
          <button className="icon" aria-label="Close" title="Close" onClick={() => void state.close(id)}>
            <XIcon size={16} />
          </button>
        </>
      }
    >
      {children}
    </FloatingBox>
  )
}

/**
 * The Item windows floating over the DM Map: each shows one Note as one live view (#298), moves by its header,
 * resizes by its corner and closes; links open in the same window (with Back and Forward), Ctrl+click in one that is kept
 * open. The next opened item replaces the Reading window, the one that is not kept (`openItemWindow`).
 * Or one Library item (#337), its card and the Library drawer's editor; or a PC's Character Sheet, to read (#402). DM-only, and saved with the Project (#401, `useSavedWindows`).
 */
export function ItemWindows({ state, folder, notes, library, pcs, onLibraryChange, ask, onError, onFilesAdded, headerActions, faded, children }: {
  state: ItemWindowsState
  /** The Library, for the windows showing its items. */
  library: LibraryView | null
  /** The Project's PCs, for the windows showing a Character Sheet. */
  pcs: PcView[]
  /** The Library after an item was changed in a window. */
  onLibraryChange: (library: LibraryView) => void
  /** The Notes folder, to read the open Notes again when the DM picks another. */
  folder: string | null
  /** What is in it. */
  notes: NotesList
  ask: Ask
  onError: (message: string) => void
  /** Files were dropped or pasted into a Note (their paths), for the tree's Undo. */
  onFilesAdded: (paths: string[]) => void
  /** More buttons for a window's header, for the Note it shows (Show to players, #319). */
  headerActions?: (path: string) => ReactNode
  /** What fades and lets clicks through to the Map: all the windows while the DM places something, or the Item windows only while they drag a Note, which the Vault's folders take too. */
  faded: 'all' | 'windows' | null
  /** The Vault, in the same stack. */
  children?: ReactNode
}) {
  const { windows } = state
  return (
    <div className="item-windows" data-faded={faded || undefined}>
      {windows.map((w) =>
        w.item?.kind === 'Character Sheet' ? (
          <SheetWindowBox key={w.id} win={w} pc={pcs.find((pc) => pc.id === w.item?.id)} state={state} />
        ) : w.item ? (
          <LibraryWindowBox key={w.id} win={w} item={w.item} library={library} ask={ask} state={state} onLibraryChange={onLibraryChange} />
        ) : (
        <NoteWindowBox
          key={w.id}
          win={w}
          folder={folder}
          notes={notes}
          state={state}
          onError={onError}
          onFilesAdded={onFilesAdded}
          headerActions={headerActions}
        />
        ),
      )}
      {children}
    </div>
  )
}

function NoteWindowBox({ win, folder, notes, state, onError, onFilesAdded, headerActions }: {
  win: ItemWindow
  folder: string | null
  notes: NotesList
  state: ItemWindowsState
  onError: (message: string) => void
  onFilesAdded: (paths: string[]) => void
  headerActions?: (path: string) => ReactNode
}) {
  const current = currentNote(win.history)!
  const { text, setDraft, loaded, dirty, save, viewLoads } = useNoteFile(current, folder, state.moves, onError)
  // Null until listed: a Note view draws its links against the list it starts with.
  const { paths, refresh } = notes
  const [heading, setHeading] = useState<NoteTarget | null>(null)
  // An outside change reloads the view at its top.
  useEffect(() => setHeading(null), [viewLoads])
  useEffect(() => setHeading(win.heading ?? null), [win.heading])
  useUnsaved(state.unsaved, win.id, dirty, save)
  const navigate = (step: (h: NoteHistory) => NoteHistory, target?: NoteTarget) => state.step(win.id, step, target)
  const box = useRef<HTMLElement>(null)
  const historyInput = useHistoryInput(box, navigate, lastUsedNote(state.windows) === current)
  const onEditorFocus = useLastNoteEditor(save)

  return (
    <WindowFrame
      win={win}
      state={state}
      name={noteName(current)}
      plain
      inFolder={nameOf(dirOf(current))}
      title={current}
      dirty={dirty}
      box={box}
      historyInput={historyInput}
      onEsc={closeLinkPreview}
      before={
        <>
          {win.history.at > 0 && (
            <button className="icon" aria-label="Back" title="Back (Alt+←, mouse Back)" onClick={() => void navigate(back)}>
              <ArrowLeftIcon size={16} />
            </button>
          )}
          {win.history.at < win.history.paths.length - 1 && (
            <button className="icon forward" aria-label="Forward" title="Forward (Alt+→, mouse Forward)" onClick={() => void navigate(forward)}>
              <ArrowRightIcon size={16} />
            </button>
          )}
        </>
      }
      actions={
        <>
          <span className="floating-bar-fill" />
          {/* First, so that when it goes no other button takes its place under the pointer. */}
          {dirty && (
            <button className="icon save" aria-label="Save" onClick={() => void save()} title="Save (Ctrl+S)">
              <FloppyDiskIcon size={16} />
            </button>
          )}
          {headerActions?.(current)}
          {notes.obsidian && (
            <button className="icon" aria-label="Open in Obsidian" title="Open in Obsidian" onClick={() => void api.openInObsidian(current).then((r) => !r.ok && onError(r.error))}>
              <ArrowSquareOutIcon size={16} />
            </button>
          )}
        </>
      }
    >
      <div className="item-window-note" onFocus={onEditorFocus}>
        {isImagePath(current) ? (
          <div className="item-window-body">
            <NoteImage path={current} />
          </div>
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
              onFollowLink={(path, name) => void navigate((h) => openInHistory(h, path), name ? { name } : undefined)}
              onFollowLinkInNew={(path, name) => state.open({ path }, { keep: true, target: name ? { name } : undefined })}
              onCreateNote={(path) =>
                void api.createNote(path).then(async (r) => {
                  if (!r.ok) return onError(r.error)
                  await refresh()
                  void navigate((h) => openInHistory(h, path))
                })
              }
              onFilesAdded={(added) => (void refresh(), onFilesAdded(added))}
              onError={onError}
            />
          )
        )}
      </div>
    </WindowFrame>
  )
}

/** An Item window showing a PC's whole Character Sheet (#402), to read: it changes nothing in the Project. */
function SheetWindowBox({ win, pc, state }: { win: ItemWindow; pc: PcView | undefined; state: ItemWindowsState }) {
  const box = useRef<HTMLElement>(null)
  if (!pc?.sheet) return null
  return (
    <WindowFrame
      win={win}
      state={state}
      name={pc.name}
      title={`${pc.name} (Character Sheet)`}
      dirty={false}
      box={box}
      onEsc={() => false}
      actions={
        <>
          <span className="muted small">Character Sheet</span>
          <span className="floating-bar-fill" />
        </>
      }
    >
      <div className="item-window-body">
        <CharacterSheetView pcName={pc.name} sheet={pc.sheet} tracking={pc.tracking} />
      </div>
    </WindowFrame>
  )
}

/**
 * An Item window showing one Library item (#337): its card as the Library drawer shows it, and Edit for the drawer's
 * own editor; Save writes to the Library (placed Tokens keep their copy), Cancel or Esc goes back to the card.
 */
function LibraryWindowBox({ win, item, library, ask, state, onLibraryChange }: {
  win: ItemWindow
  item: LibraryItem
  library: LibraryView | null
  ask: Ask
  state: ItemWindowsState
  onLibraryChange: (library: LibraryView) => void
}) {
  const entry = useMemo(() => library && libraryEntries(library).find((e) => e.kind === item.kind && e.id === item.id), [library, item])
  /** The folder of the Library whose item is being edited, or null. */
  const [editingIn, setEditingIn] = useState<string | null>(null)
  // Another Library was chosen: its item with the same id is not the one in the editor, so back to the card.
  if (editingIn !== null && library && library.folder !== editingIn) setEditingIn(null)
  const editing = editingIn !== null
  /** The editor's draft differs from the saved item, whether typed or changed with a button. */
  const [changed, setChanged] = useState(false)
  const dirty = editing && changed
  useUnsaved(state.unsaved, win.id, dirty, null)
  const leave = async () => !dirty || leaveUnsaved(ask, unsavedItem(item.kind))
  const back = () => (setEditingIn(null), setChanged(false))
  /** After a Save: the Library changed, and the item may have a new id (a built-in Spell saved as a Library copy). */
  const saved = (changed: LibraryView, id: string) => {
    onLibraryChange(changed)
    state.setWindows((ws) => showSavedItem(ws, win.id, id))
    back()
  }
  const name = entry?.name ?? item.id
  const edit = () => library && setEditingIn(library.folder)
  const itemBox = useRef<HTMLElement>(null)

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
            <PencilSimpleIcon size={14} /> Edit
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
                <PencilSimpleIcon size={14} /> Edit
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
    <WindowFrame
      win={win}
      state={state}
      name={name}
      title={`${name} (${item.kind})`}
      dirty={dirty}
      box={itemBox}
      // Esc: in Edit, back to the card; on the card, close as the X does.
      onEsc={() => {
        if (editing) void leave().then((ok) => ok && back())
        return editing
      }}
      actions={
        <>
          <span className="muted small">{item.kind}</span>
          <span className="floating-bar-fill" />
        </>
      }
    >
      <div className="item-window-body">{body}</div>
    </WindowFrame>
  )
}
