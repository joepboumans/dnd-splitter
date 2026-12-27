import { useCallback, useMemo, useState } from 'react'
import { rememberStep, takeStep, type UndoLists, type UndoStep } from './noteFiles'

export interface NotesUndo {
  /** The step Undo takes back next. */
  last: UndoStep | undefined
  remember: (step: UndoStep) => void
  /** The step is being taken back: it leaves the list. */
  take: (step: UndoStep) => void
}

/** The Undo of the Notes tree in the Notes `folder` there is now: held here for as long as the app runs, whether the tree shows or not (#399). */
export function useNotesUndo(folder: string | null): NotesUndo {
  const [lists, setLists] = useState<UndoLists>(new Map())
  const remember = useCallback((step: UndoStep) => setLists((now) => (folder === null ? now : rememberStep(now, folder, step))), [folder])
  const take = useCallback((step: UndoStep) => setLists((now) => (folder === null ? now : takeStep(now, folder, step))), [folder])
  const last = folder === null ? undefined : lists.get(folder)?.at(-1)
  return useMemo(() => ({ last, remember, take }), [last, remember, take])
}
