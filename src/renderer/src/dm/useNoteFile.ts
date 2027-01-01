import { useCallback, useEffect, useRef, useState } from 'react'
import { isImagePath } from '../../../core/noteLinks'
import { noteName } from '../../../core/notePins'
import { api } from '../api'
import { useAsk } from './dialogs'

/**
 * The open Note's text as read, the DM's edits to it, and saving them; for an Item window
 * (#318). The DM View watches every open Note (`api.watchNotes`); a change on disk reloads the Note only while it has
 * no unsaved edits. So does a move in the Notes tree (`moves` counts them), which may rewrite its links while the watching starts
 * afresh. A save over a change made since (in the other copy of a Note open in two places, or another app)
 * asks first, so neither copy's edits are lost unasked.
 */
export function useNoteFile(current: string, folder: string | null, moves: number, onError: (message: string) => void) {
  /** The open Note's text as saved, and with the DM's edits. */
  const [text, setText] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  /** The Note `text` was read from: for one render after a switch it is still the last Note's. */
  const [loaded, setLoaded] = useState<string | null>(null)
  /** Bumped to load outside changes into the Note view. */
  const [viewLoads, setViewLoads] = useState(0)
  const dirty = draft !== null && draft !== text
  const ask = useAsk()
  /** Both as they are now: a save, an outside change or a key can come before the render that follows the last one. */
  const live = useRef({ text, draft })
  const put = useCallback((next: { text?: string | null; draft?: string | null }) => {
    Object.assign(live.current, next)
    setText(live.current.text)
    setDraft(live.current.draft)
  }, [])
  const edit = useCallback((draft: string) => put({ draft }), [put])

  useEffect(() => {
    put({ text: null, draft: null })
    if (isImagePath(current)) return
    let live = true
    void api.readNote(current).then((r) => {
      if (!live) return
      if (!r.ok) return onError(r.error)
      put({ text: r.value, draft: r.value })
      setLoaded(current)
    })
    return () => {
      live = false
    }
  }, [current, onError, folder, put])
  /** Shows `onDisk`, unless the DM has unsaved edits. */
  const reload = useCallback((onDisk: string) => {
    const { draft, text } = live.current
    if (draft !== text || onDisk === text) return
    put({ text: onDisk, draft: onDisk })
    setViewLoads((n) => n + 1)
  }, [put])
  // A Note deleted by another app keeps what it shows, so the DM can still read and save it.
  useEffect(() => api.onNoteChanged(({ path, text }) => path === current && text !== null && reload(text)), [current, reload])
  const seenMoves = useRef(moves)
  useEffect(() => {
    if (seenMoves.current === moves) return
    seenMoves.current = moves
    if (isImagePath(current)) return
    // Without a text it is being read already: it was moved itself.
    void api.readNote(current).then((r) => r.ok && live.current.text !== null && reload(r.value))
  }, [moves, current, reload])

  /** Writes the open Note's edits; true when there were none or they are saved. */
  const save = useCallback(async (): Promise<boolean> => {
    const { draft } = live.current
    if (draft === null || draft === live.current.text) return true
    const onDisk = await api.readNote(current)
    const question = `${noteName(current)} was changed elsewhere since it was opened here. Save over those changes?`
    if (onDisk.ok && onDisk.value !== live.current.text && !(await ask(question, 'Save over them'))) return false
    const r = await api.writeNote(current, draft)
    if (!r.ok) return (onError(r.error), false)
    put({ text: draft })
    return true
  }, [current, onError, ask, put])

  return { text, setDraft: edit, loaded, dirty, save, viewLoads }
}
