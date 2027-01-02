import { ArrowsInIcon, ArrowsOutIcon, CornersOutIcon, VaultIcon } from '@phosphor-icons/react'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { readBoard } from '../../../../core/storyBoard'
import type { BoardView } from '../../../../core/windowArrangement'
import { api } from '../../api'
import type { ItemWindowsState } from '../ItemWindows'
import { coveringBoard, viewBoard, type ItemWindow } from '../itemWindowList'
import { dirOf, nameOf, shownName } from '../noteFiles'
import { currentNote } from '../noteHistory'
import type { NotesList } from '../useNotesList'
import { WindowFrame, useUnsaved } from '../WindowFrame'
import type { BoardActs } from './Board'
import { BoardChanges } from './boardChanges'
import { BoardFiles } from './boardFiles'
import { BoardContext, type BoardHost } from './boardHost'
import { leavesBoard } from './boardKeys'

/** What draws a board, with React Flow: loaded when the first one opens, so the app starts no slower for it. */
const Board = lazy(() => import('./Board'))

/** An Item window showing a Story Board (#524), to arrange its cards in (#525): each change is saved at once. It can fill the DM View (#530). */
export function StoryBoardWindow({ win, notes, state, dropped, onError }: {
  win: ItemWindow
  notes: NotesList
  state: ItemWindowsState
  /** The Note, image or Story Board the DM drags from the Vault, which becomes a card where it is let go of. */
  dropped: string | null
  onError: (message: string) => void
}) {
  const path = currentNote(win.history)!
  const { paths, refresh } = notes
  const { open, moves, holdApp, holdClosing, setWindows, vault } = state
  const { id, full } = win
  const [files] = useState(() => new BoardFiles())
  const [changes] = useState(() => new BoardChanges(path, (...to) => files.write(...to), onError, (unsaved) => holdApp(id, unsaved)))
  useEffect(() => files.open(), [files])
  useEffect(() => {
    changes.path = path
    let last: string | null | undefined
    // Each of its files calls this, and all but one are of its cards.
    const look = () => {
      const held = files.get(path)
      if (held !== last) changes.file((last = held))
    }
    look()
    return files.onChange(look)
  }, [files, changes, path])
  // A move in the Notes tree rewrites the paths in the board: at once, or its cards would say "Not found" until the file is looked at again.
  useEffect(() => void files.readAgain(path), [files, path, moves])
  // It counts as unsaved all the time: only a try says whether its changes can be saved (`leaveEdits`).
  useUnsaved(state.unsaved, win.id, true, useCallback(() => changes.save(), [changes]))

  useEffect(() => {
    window.addEventListener('beforeunload', holdClosing)
    return () => window.removeEventListener('beforeunload', holdClosing)
  }, [holdClosing])
  // What the DM leaves unsaved as it closes no longer counts.
  useEffect(() => () => holdApp(id, false), [id, holdApp])

  const { text, file, unsaved, versions } = useSyncExternalStore(changes.onChange, () => changes.now)
  const read = text !== undefined
  // Another app that changed the board may have added files for it too.
  useEffect(() => void (read && refresh()), [read, versions, refresh])
  const board = useMemo(() => (text === undefined ? undefined : readBoard(text)!), [text])
  const focusOn = useRef<string | null>(null)

  const host = useMemo<BoardHost>(() => {
    const check = (r: { ok: true } | { ok: false; error: string }) => r.ok || onError(r.error)
    return {
      files,
      changes,
      focusOn,
      path,
      paths: paths ?? [],
      open: (path, how) => open({ path }, how),
      create: async (path) => {
        if (!check(await api.createNote(path))) return
        await refresh()
        open({ path }, {})
      },
      openWebPage: (url) => void api.openWebPage(url).then(check),
    }
  }, [files, changes, path, paths, open, refresh, onError])

  const box = useRef<HTMLElement>(null)
  const acts = useRef<BoardActs>(null)
  const onView = useCallback((view: BoardView) => setWindows((ws) => viewBoard(ws, id, view)), [setWindows, id])
  // While it covers the Map the keyboard is its own when nothing else has it, as after the Vault or a window over it closed.
  const covers = coveringBoard(state.windows)?.id === id
  useEffect(() => {
    if (!covers) return
    // Once a window that just opened has taken it: two that take it in one go would take it from each other for ever.
    const timer = setTimeout(() => document.activeElement === document.body && box.current!.focus({ preventScroll: true }))
    return () => clearTimeout(timer)
  })
  return (
    <WindowFrame
      win={win}
      state={state}
      name={shownName(path)}
      plain
      inFolder={nameOf(dirOf(path))}
      title={path}
      dirty={unsaved}
      box={box}
      onKey={(e) => {
        acts.current?.onKey(e)
        if (!leavesBoard(e.nativeEvent)) e.stopPropagation()
      }}
      onEsc={() => acts.current?.onEsc() ?? false}
      actions={
        <>
          <span className="floating-bar-fill" />
          <button className="icon" aria-label="Show all" title="Show all: the whole board" onClick={() => acts.current?.showAll()}>
            <CornersOutIcon size={16} />
          </button>
          {full && (
            <button className="toggle icon" aria-label="Vault" aria-pressed={vault.open} title="Vault (L)" onClick={() => vault.toggle()}>
              <VaultIcon size={16} />
            </button>
          )}
          <button className="icon" aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen (Esc)' : 'Full screen: over the Map and every panel'} onClick={() => state.fullScreen(id)}>
            {full ? <ArrowsInIcon size={16} /> : <ArrowsOutIcon size={16} />}
          </button>
        </>
      }
    >
      <div className="story-board">
        {file === 'damaged' && (
          <p className="board-notice" role="alert">
            {board ? 'This file was damaged by another app. The board stays as it was until the file can be read again, and what you change is saved then.' : 'This file is damaged, so its Story Board can’t be shown. The file is left as it is.'}
          </p>
        )}
        {file === 'gone' ? (
          <p className="board-notice" role="alert">
            Not found: {path}
          </p>
        ) : (
          board &&
          paths && (
            <BoardContext.Provider value={host}>
              <Suspense>
                <Board id={`board-${id}`} board={board} view={win.view} onView={onView} dropped={dropped} acts={acts} />
              </Suspense>
            </BoardContext.Provider>
          )
        )}
      </div>
    </WindowFrame>
  )
}
