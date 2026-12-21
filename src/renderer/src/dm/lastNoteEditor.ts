import { useEffect, useRef, useState } from 'react'

type Save = () => void

/** The Note editor (the drawer's or a Note window's) the DM last worked in, which Ctrl+S saves from anywhere on the DM Screen (#325). */
export function lastNoteEditor() {
  let last: Save | null = null
  return {
    focused: (save: Save) => void (last = save),
    gone: (save: Save) => void (last === save && (last = null)),
    save: () => last?.(),
  }
}

/** The DM Screen's one list. */
export const noteEditors = lastNoteEditor()

/** Joins `noteEditors` while mounted: returns the focus handler for the box around a Note editor. */
export function useLastNoteEditor(save: () => unknown) {
  const latest = useRef(save)
  latest.current = save
  const [target] = useState<Save>(() => () => void latest.current())
  useEffect(() => () => noteEditors.gone(target), [target])
  return () => noteEditors.focused(target)
}
