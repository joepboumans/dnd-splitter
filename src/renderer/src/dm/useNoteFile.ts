import { useCallback, useEffect, useRef, useState } from 'react'
import { isImagePath } from '../../../core/noteLinks'
import { noteName } from '../../../core/notePins'
import { api } from '../api'
import { useAsk } from './dialogs'

/**
 * The open Note's text as read, the DM's edits to it, and saving them; shared by the Notes drawer and the Note windows
 * (#318). The DM Screen watches every open Note (`api.watchNotes`); a change on disk reloads the Note only while it has
 * no unsaved edits. A save over a change made since (in the other copy of a Note open in two places, or another app)
 * asks first, so neither copy's edits are lost unasked.
 */
export function useNoteFile(current: string | null, folder: string | null, onError: (message: string) => void) {
  /** The open Note's text as saved, and with the DM's edits. */
  const [text, setText] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  /** The Note `text` was read from: for one render after a switch it is still the last Note's. */
  const [loaded, setLoaded] = useState<string | null>(null)
  /** Bumped to load the open Note again, after a move rewrote its links. */
  const [reloads, setReloads] = useState(0)
  /** Bumped to load outside changes into the Note view. */
  const [viewLoads, setViewLoads] = useState(0)
  const dirty = draft !== null && draft !== text
  const ask = useAsk()
  const live = useRef({ dirty, text })
  live.current = { dirty, text }

  useEffect(() => {
    setText(null)
    setDraft(null)
    if (!current || isImagePath(current)) return
    let live = true
    void api.readNote(current).then((r) => {
      if (!live) return
      if (!r.ok) return onError(r.error)
      setText(r.value)
      setDraft(r.value)
      setLoaded(current)
    })
    return () => {
      live = false
    }
  }, [current, reloads, onError, folder])
  useEffect(
    () =>
      api.onNoteChanged((change) => {
        const { dirty, text } = live.current
        if (change.path !== current || dirty || change.text === text) return
        setText(change.text)
        setDraft(change.text)
        setViewLoads((n) => n + 1)
      }),
    [current],
  )

  /** Writes the open Note's edits; true when there were none or they are saved. */
  const save = useCallback(async (): Promise<boolean> => {
    if (!current || draft === null || draft === text) return true
    const onDisk = await api.readNote(current)
    const question = `${noteName(current)} was changed elsewhere since it was opened here. Save over those changes?`
    if (onDisk.ok && onDisk.value !== text && !(await ask(question, 'Save over them'))) return false
    const r = await api.writeNote(current, draft)
    if (!r.ok) return (onError(r.error), false)
    setText(draft)
    return true
  }, [current, draft, text, onError, ask])

  return { text, setDraft, loaded, dirty, save, viewLoads, reload: () => setReloads((n) => n + 1) }
}
