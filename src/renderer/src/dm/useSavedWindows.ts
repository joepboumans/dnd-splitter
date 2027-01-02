import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { DmViewModel } from '../../../core/types'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { libraryItems, type NamedItem } from './itemWindowList'
import type { ItemWindowsState } from './ItemWindows'
import { arrangementOf, bringBackLibraryItems, bringBackNotes, nameLibraryItems, openedArrangement, setNotesAside } from './savedWindows'
import type { NotesList } from './useNotesList'

/**
 * The Vault window and the Item windows of the Project (#401): brings them back when it is opened (`opened` says which one
 * `model` is of) and saves every change. A window whose Notes folder or Library can't be read waits, unseen but saved,
 * until it can. `entries` are the Library's items as last read, for their names.
 */
export function useSavedWindows({ floating, setFloating, unsaved }: ItemWindowsState, { model, opened, notes, entries, onLibraryRead }: {
  model: DmViewModel | null
  opened: number
  notes: NotesList
  entries: readonly NamedItem[]
  onLibraryRead: (library: LibraryView) => void
}) {
  /** The Project whose windows show. */
  const [shown, setShown] = useState<number | null>(null)
  /** The arrangement in the Project, to save only what differs. */
  const saved = useRef('')
  useLayoutEffect(() => {
    if (!model || shown === opened) return
    const { windowArrangement, pcs } = model
    saved.current = JSON.stringify(windowArrangement)
    setFloating((before) => openedArrangement(before, windowArrangement, pcs.filter((pc) => pc.sheet).map((pc) => pc.id)))
    setShown(opened)
  }, [model, opened, shown, setFloating])

  // Read for them afresh: the last list may be of another folder, and opening the Project may have added to the Library.
  const notesWait = floating.waiting.some((w) => !w.item)
  const { closed } = floating
  useEffect(() => {
    // Where the closed Story Boards were left goes with their files, so it is asked for them too.
    if (!notesWait && !closed.length) return
    let current = true
    void api.listNotes().then((r) => {
      if (current && r.ok) setFloating((now) => bringBackNotes(now, r.value.filter((e) => !e.folder).map((e) => e.path)))
    })
    return () => {
      current = false
    }
  }, [notesWait, closed, shown, notes, setFloating])
  const itemsWait = floating.waiting.some((w) => w.item)
  useEffect(() => {
    if (!itemsWait) return
    let current = true
    void api.loadLibrary().then((r) => {
      if (!current || !r.ok || r.library.error) return
      onLibraryRead(r.library)
      setFloating((now) => bringBackLibraryItems(now, libraryItems(r.library)))
    })
    return () => {
      current = false
    }
  }, [itemsWait, shown, entries, onLibraryRead, setFloating])
  // The Notes folder went while the app runs. Only on a new list: the last one's error may be of the folder before.
  useEffect(() => {
    if (notes.error !== null) setFloating((now) => setNotesAside(now, new Set(unsaved.keys())))
  }, [notes, unsaved, setFloating])

  useEffect(() => {
    if (shown !== opened) return
    // Named first, and saved with that: the Library that holds the names may be another one, or none, by the next change.
    if (nameLibraryItems(floating, entries) !== floating) return setFloating((now) => nameLibraryItems(now, entries))
    const arrangement = arrangementOf(floating)
    const json = JSON.stringify(arrangement)
    if (json === saved.current) return
    saved.current = json
    void api.arrangeWindows(opened, arrangement)
  }, [floating, entries, shown, opened, setFloating])
}
