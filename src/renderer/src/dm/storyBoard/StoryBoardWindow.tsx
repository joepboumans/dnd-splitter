import { CornersOutIcon } from '@phosphor-icons/react'
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { readBoard } from '../../../../core/storyBoard'
import { api } from '../../api'
import type { ItemWindowsState } from '../ItemWindows'
import type { ItemWindow } from '../itemWindowList'
import { dirOf, nameOf, shownName } from '../noteFiles'
import { currentNote } from '../noteHistory'
import type { NotesList } from '../useNotesList'
import { WindowFrame } from '../WindowFrame'
import { BoardFiles, useBoardFiles } from './boardFiles'
import { BoardContext, type BoardHost } from './boardHost'

/** What draws a board, with React Flow: loaded when the first one opens, so the app starts no slower for it. */
const Board = lazy(() => import('./Board'))

/** An Item window showing a Story Board (#524), to read and move around in: it writes nothing. */
export function StoryBoardWindow({ win, notes, state, onError }: { win: ItemWindow; notes: NotesList; state: ItemWindowsState; onError: (message: string) => void }) {
  const path = currentNote(win.history)!
  const { paths, refresh } = notes
  const { open, moves } = state
  const [files] = useState(() => new BoardFiles())
  const text = useBoardFiles(files).read(path)
  useEffect(() => files.open(), [files])
  // A move in the Notes tree rewrites the paths in the board: at once, or its cards would say "Not found" until the file is looked at again.
  useEffect(() => void files.readAgain(path), [files, path, moves])
  // Another app that changed the board may have added files for it too.
  useEffect(() => void (text && refresh()), [text, refresh])

  const now = useMemo(() => (typeof text === 'string' ? readBoard(text) : undefined), [text])
  /** The board as it could last be read: what stays in sight while its file is damaged or read again. */
  const [last, setLast] = useState(now)
  if (now && now !== last) setLast(now)
  const board = now ?? last

  const host = useMemo<BoardHost>(() => {
    const check = (r: { ok: true } | { ok: false; error: string }) => r.ok || onError(r.error)
    return {
      files,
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
  }, [files, path, paths, open, refresh, onError])

  const box = useRef<HTMLElement>(null)
  const showAll = useRef(() => {})
  return (
    <WindowFrame
      win={win}
      state={state}
      name={shownName(path)}
      plain
      inFolder={nameOf(dirOf(path))}
      title={path}
      dirty={false}
      box={box}
      onEsc={() => false}
      actions={
        <>
          <span className="floating-bar-fill" />
          <button className="icon" aria-label="Show all" title="Show all: the whole board" onClick={() => showAll.current()}>
            <CornersOutIcon size={16} />
          </button>
        </>
      }
    >
      <div className="story-board">
        {now === null && (
          <p className="board-notice" role="alert">
            {board ? 'This file was damaged by another app. The board stays as it was until the file can be read again.' : 'This file is damaged, so its Story Board can’t be shown. The file is left as it is.'}
          </p>
        )}
        {text === null ? (
          <p className="board-notice" role="alert">
            Not found: {path}
          </p>
        ) : (
          board &&
          paths && (
            <BoardContext.Provider value={host}>
              <Suspense>
                <Board id={`board-${win.id}`} board={board} showAll={showAll} />
              </Suspense>
            </BoardContext.Provider>
          )
        )}
      </div>
    </WindowFrame>
  )
}
