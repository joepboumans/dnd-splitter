import { ArrowLeftIcon, ArrowRightIcon, ArrowSquareOutIcon, FloppyDiskIcon } from '@phosphor-icons/react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { fileKind, isImagePath, isNoteOrImage } from '../../../core/noteLinks'
import { noteName } from '../../../core/notePins'
import type { PcView } from '../../../core/types'
import { api } from '../api'
import { CharacterSheetView } from './CharacterSheetView'
import { LibraryWindowBox } from './LibraryWindow'
import { WindowFrame, useUnsaved } from './WindowFrame'
import { leaveUnsaved, type Ask } from './dialogs'
import { back, currentNote, forward, openInHistory, under, type NoteHistory } from './noteHistory'
import { NoteImage, NoteView } from './NoteView'
import {
  closedByEsc,
  isBoardWindow,
  lastUsedNote,
  openItemWindow,
  stepItemWindow,
  stepOf,
  toggleFullScreen,
  unsavedItem,
  type ItemWindow,
  type NoteTarget,
  type OpenHow,
  type OpenItem,
} from './itemWindowList'
import { freeAreaNow, roomNow } from './freeArea'
import { closeLinkPreview } from './noteEmbeds'
import { NO_FLOATING, stackTop, withMoved, withWindows, type Floating } from './savedWindows'
import { useHistoryInput } from './useHistoryInput'
import { useLastNoteEditor } from './lastNoteEditor'
import { dirOf, nameOf } from './noteFiles'
import type { LibraryShelf } from './useLibrary'
import { useNoteFile } from './useNoteFile'
import { useOpenSpell } from './useOpenSpell'
import { StoryBoardWindow } from './storyBoard/StoryBoardWindow'
import type { NotesList } from './useNotesList'
import { VAULT_FOLDS_UNDER, firstVaultBox, toggledSection, type VaultSection, type VaultWindow } from './vaultSections'

const UNSAVED = 'This Note has edits you have not saved.'

/** The windows with unsaved edits, each with its save; null for a Library item's, whose editor saves only by its own button. */
export type Unsaved = Map<number, (() => Promise<boolean>) | null>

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

/** The question about the windows with unsaved edits that are to close: names one, or counts them. */
const unsavedIn = (edited: ItemWindow[]) => {
  const [{ item }] = edited
  if (edited.length > 1) return `${edited.length} windows have edits you have not saved.`
  return item ? unsavedItem(item.kind) : isBoardWindow(edited[0]) ? 'This Story Board has changes that could not be saved.' : UNSAVED
}

/**
 * The windows floating over the DM View's Map: the Item windows (#318, #394) and the Vault (#396), which share one stack.
 * What is open, and every way to open, change and close one that asks about unsaved edits. `mapTakesEsc` says whether an Esc inside a window goes to the Map (`escapeTakenBy`).
 */
export function useItemWindows(ask: Ask, mapTakesEsc: () => boolean, onError: (message: string) => void) {
  const [floating, setFloating] = useState(NO_FLOATING)
  const { windows, vault } = floating
  /** Changes the Item windows; `othersZ` is the highest place in the stack of the rest, the Vault or a window that waits (`topZ`), and `closed` the Story Boards that are closed. */
  const setWindows = useCallback(
    (change: (ws: ItemWindow[], othersZ: number, closed: ItemWindow[]) => ItemWindow[]) => setFloating((now) => withWindows(now, change(now.windows, stackTop({ ...now, windows: [] }), now.closed))),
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
  const windowsRef = useRef(windows)
  windowsRef.current = windows
  /** Asks about the unsaved edits in the windows `picked` picks; false when the DM keeps them. */
  const leaveEdits = useCallback(
    async (picked: (w: ItemWindow) => boolean) => {
      const edited: ItemWindow[] = []
      for (const w of windowsRef.current) {
        if (!picked(w) || !unsaved.current.has(w.id)) continue
        // A Story Board saves by itself: it has something left only when that fails now too.
        if (!isBoardWindow(w) || !(await unsaved.current.get(w.id)!())) edited.push(w)
      }
      return !edited.length || leaveUnsaved(ask, unsavedIn(edited), saveAll(edited.map((w) => unsaved.current.get(w.id)!)))
    },
    [ask],
  )
  /** Before a switch of Project, which takes them all; until it does, a window's edits still count as unsaved. */
  const leave = useCallback(() => leaveEdits(() => true), [leaveEdits])
  /** Who has something that is not saved yet and that the app may not quit without asking about. */
  const unsavedInApp = useRef(new Set<unknown>())
  /** The DM is leaving the app, whatever could not be saved. */
  const leavesApp = useRef(false)
  const asksToLeave = useRef(false)
  const appHeld = useCallback(() => !leavesApp.current && unsavedInApp.current.size > 0, [])
  const tellMain = useCallback(() => api.setUnsaved(appHeld()), [appHeld])
  /** `who` has something in a Story Board that is not saved, or no longer has. To be told at that very moment: main goes by it when this page is too busy to ask. */
  const holdApp = useCallback(
    (who: unknown, unsaved: boolean) => {
      if (unsaved === unsavedInApp.current.has(who)) return
      if (unsaved) unsavedInApp.current.add(who)
      else unsavedInApp.current.delete(who)
      tellMain()
    },
    [tellMain],
  )
  /** Before the app quits (#525): asks about the Story Boards with changes that can't be saved, once at a time; false when the DM stays. */
  const leaveApp = useCallback(async () => {
    if (asksToLeave.current) return false
    asksToLeave.current = true
    const left = await leaveEdits(isBoardWindow)
    asksToLeave.current = false
    if (!left) return false
    leavesApp.current = true
    tellMain()
    // Still here by then, as when an update can't be installed: the next time it asks again.
    setTimeout(() => {
      leavesApp.current = false
      tellMain()
    }, 10_000)
    return true
  }, [leaveEdits, tellMain])
  const askToLeave = useCallback(() => {
    // First, so that main knows this page answers.
    tellMain()
    void leaveApp().then((left) => left && window.close())
  }, [leaveApp, tellMain])
  useEffect(() => api.onAskToLeave(askToLeave), [askToLeave])
  /** For a Story Board's window, as the DM View closes: main may not have heard yet of a change made right before. */
  const holdClosing = useCallback(
    (e: BeforeUnloadEvent) => {
      if (!appHeld()) return
      e.preventDefault()
      askToLeave()
    },
    [appHeld, askToLeave],
  )
  /** Switches Notes folder with `pick`, which says whether the DM picked one: that closes the open Notes, first asking about their unsaved edits. */
  const leaveNotesFor = useCallback(
    async (pick: () => Promise<boolean>) => {
      const notes = windowsRef.current.filter((w) => !w.item)
      if (!(await leaveEdits((w) => !w.item))) return
      if (await pick()) setWindows((ws) => ws.filter((w) => !notes.some((n) => n.id === w.id)))
    },
    [leaveEdits, setWindows],
  )
  const vaultOpen = useRef(vault.open)
  vaultOpen.current = vault.open
  /** Opens an item, in a window or, for a file of another kind (`fileKind`), in the computer's default app. */
  const open = useCallback((what: OpenItem, { underVault, ...how }: Omit<OpenHow, 'unsaved' | 'room' | 'othersZ' | 'closed'> & { underVault?: boolean }) => {
    if ('path' in what && fileKind(what.path) === 'File') return void api.openNoteFile(what.path).then((r) => r.ok || onError(r.error))
    const [edited, room] = [new Set(unsaved.current.keys()), roomNow(underVault)]
    setWindows((ws, othersZ, closed) => openItemWindow(ws, what, { ...how, room, unsaved: edited, othersZ, closed }))
  }, [setWindows, onError])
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
      if (closing.some((w) => unsaved.current.has(w.id)) && !(await leaveEdits(picked))) return false
      setWindows((ws) => ws.filter((w) => !closing.some((c) => c.id === w.id)))
      return true
    },
    [leaveEdits, setWindows],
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
      setFloating((now) => withMoved(now, from, to))
      setMoves((n) => n + 1)
    },
    [],
  )
  /** Whether a window with a Library item has unsaved edits. */
  const libraryUnsaved = useCallback(() => windowsRef.current.some((w) => w.item && unsaved.current.has(w.id)), [])
  const fullScreen = useCallback((id: number) => setWindows((ws) => toggleFullScreen(ws, id)), [setWindows])
  /** Whether Esc on the Map has a window to close, the Vault included. */
  const escCloses = useCallback(() => closedByEsc(windowsRef.current, null, vaultOpen.current) !== null, [])
  /** Esc inside window `inside`, or on the Map or in the Vault (null). */
  const closeByEsc = useCallback(
    (inside: number | null) => {
      const id = closedByEsc(windowsRef.current, inside, vaultOpen.current)
      if (id === 'vault') changeVault({ open: false })
      else if (id !== null && windowsRef.current.find((w) => w.id === id)?.full) fullScreen(id)
      else if (id !== null) void close(id)
    },
    [close, changeVault, fullScreen],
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
  return { floating, setFloating, windows, setWindows, unsaved: unsaved.current, leave, leaveApp, holdApp, holdClosing, leaveNotesFor, open, close, closeNote, saveNotes, noteMoved, moves, libraryUnsaved, fullScreen, escCloses, closeByEsc, mapTakesEsc, step, vault: vaultState }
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

/**
 * The Item windows floating over the DM Map: each shows one Note as one live view (#298), moves by its header,
 * resizes by its corner and closes; links open in the same window (with Back and Forward), Ctrl+click in one that is kept
 * open. The next opened item replaces the Reading window, the one that is not kept (`openItemWindow`).
 * Or one Library item (#337), its card or its editor; a PC's Character Sheet, to read (#402); or a Story Board (#524). DM-only, and saved with the Project (#401, `useSavedWindows`).
 */
export function ItemWindows({ state, folder, notes, shelf, pcs, ask, onError, onFilesAdded, headerActions, faded, dropped, children }: {
  state: ItemWindowsState
  /** The Library, for the windows showing its items. */
  shelf: LibraryShelf
  /** The Project's PCs, for the windows showing a Character Sheet. */
  pcs: PcView[]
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
  /** The Note, image or Story Board the DM drags from the Vault: a Story Board doesn't fade for it but takes it (#525). */
  dropped: string | null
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
          <LibraryWindowBox key={w.id} win={w} item={w.item} shelf={shelf} ask={ask} state={state} />
        ) : isBoardWindow(w) ? (
          <StoryBoardWindow key={w.id} win={w} notes={notes} state={state} dropped={dropped} onError={onError} onFilesAdded={onFilesAdded} />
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
              onFollowLink={(path, name) => {
                const target = name ? { name } : undefined
                if (isNoteOrImage(path)) void navigate((h) => openInHistory(h, path), target)
                else state.open({ path }, { target })
              }}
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

/** An Item window showing a PC's whole Character Sheet (#402), to read: it changes nothing in the Project. Esc closes its open spell first. */
function SheetWindowBox({ win, pc, state }: { win: ItemWindow; pc: PcView | undefined; state: ItemWindowsState }) {
  const box = useRef<HTMLElement>(null)
  const openSpell = useOpenSpell(pc)
  if (!pc?.sheet) return null
  return (
    <WindowFrame
      win={win}
      state={state}
      name={pc.name}
      title={`${pc.name} (Character Sheet)`}
      dirty={false}
      box={box}
      onEsc={() => {
        openSpell.close()
        return openSpell.place !== null
      }}
      actions={
        <>
          <span className="muted small">Character Sheet</span>
          <span className="floating-bar-fill" />
        </>
      }
    >
      <div className="item-window-body">
        <CharacterSheetView pcName={pc.name} sheet={pc.sheet} tracking={pc.tracking} openSpell={openSpell} />
      </div>
    </WindowFrame>
  )
}
