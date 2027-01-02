import { useCallback, useLayoutEffect, useReducer, useRef } from 'react'
import { isImagePath } from '../../../../core/noteLinks'
import { api } from '../../api'
import { noteFileUrl } from '../NoteView'
import { watchFiles } from '../watchedFiles'

/** What a file holds: its text, or for an image a URL to show it by. Null when it is gone or can't be read, undefined while it loads. */
type Held = string | null | undefined

const revoke = (path: string, held: Held) => {
  if (held && isImagePath(path)) URL.revokeObjectURL(held)
}

/**
 * The files one Story Board's window shows: the board itself, its cards' Notes and images, and what those embed. Each is read once,
 * however many cards show it, and again when it changes on disk.
 */
// shortcut: a file that left the board is watched until its window closes; drop it if a board's Notes ever change by the hundred.
export class BoardFiles {
  private held = new Map<string, Held>()
  private asked = new Set<string>()
  private listeners = new Set<() => void>()
  /** Counts the times it was closed: what was asked for before that is no longer wanted. */
  private closed = 0

  get(path: string): Held {
    if (!this.held.has(path)) {
      this.held.set(path, undefined)
      if (!this.asked.size) queueMicrotask(() => this.readAsked())
      this.asked.add(path)
    }
    return this.held.get(path)
  }

  /** Whether any of them is still being read for the first time. */
  get reading() {
    return [...this.held.values()].includes(undefined)
  }

  /** Reads `path` again, when it is one of these. */
  async readAgain(path: string) {
    if (!this.held.has(path)) return
    const { closed } = this
    const held = isImagePath(path) ? await noteFileUrl(path) : await api.readNote(path).then((r) => (r.ok ? r.value : null))
    if (closed === this.closed) this.put(path, held)
    else revoke(path, held)
  }

  /** Writes `text` to the board or Note at `path` if that still holds `over`; the answer is null, or else what it holds by now (`api.writeNote`). */
  async write(path: string, text: string, over: string) {
    const r = await api.writeNote(path, text, over)
    if (r.ok) this.put(path, r.value ?? text)
    return r
  }

  /** Makes the Note at `path`, which is gone, with `text`. */
  async make(path: string, text: string) {
    const r = await api.createNote(path, text)
    if (r.ok) this.put(path, text)
    return r
  }

  async isGone(path: string) {
    return !(await api.readNote(path)).ok
  }

  /** What `path` holds, once it is read. */
  async text(path: string) {
    if (this.get(path) === undefined) await this.readAgain(path)
    return this.get(path) ?? null
  }

  /** Calls `listener` after any of them came in or changed; returns what stops that. */
  onChange(listener: () => void) {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Follows their changes on disk; returns what stops that and lets go of them all. */
  open() {
    const stop = api.onNoteChanged(({ path, text }) => {
      if (isImagePath(path) && text !== null) void this.readAgain(path)
      else if (this.held.has(path)) this.put(path, text)
    })
    // Opened again, as React does to every component while developing: who showed a file asks for it again.
    if (this.closed) this.tell()
    return () => {
      stop()
      watchFiles(this, [])
      this.held.forEach((held, path) => revoke(path, held))
      this.held.clear()
      this.asked.clear()
      this.closed++
    }
  }

  private readAsked() {
    if (!this.asked.size) return
    // Watched first: no change after the reading is missed.
    watchFiles(this, [...this.held.keys()])
    for (const path of this.asked) void this.readAgain(path)
    this.asked.clear()
  }

  private put(path: string, held: Held) {
    const before = this.held.get(path)
    if (before === held) return
    this.held.set(path, held)
    this.tell()
    revoke(path, before)
  }

  private tell() {
    this.listeners.forEach((listener) => listener())
  }
}

/** Reads `files` for a component, which is drawn again once one it read is in or has changed. `drawn` counts those times. */
export function useBoardFiles(files: BoardFiles): { read: (path: string) => Held; drawn: number } {
  const [drawn, draw] = useReducer((n: number) => n + 1, 0)
  const shown = useRef(new Map<string, Held>())
  useLayoutEffect(() => {
    const check = () => {
      for (const [path, held] of shown.current) {
        if (files.get(path) === held) continue
        shown.current.clear()
        return draw()
      }
    }
    // One may have come in since this was drawn.
    check()
    return files.onChange(check)
  }, [files])
  const read = useCallback(
    (path: string) => {
      const held = files.get(path)
      shown.current.set(path, held)
      return held
    },
    [files],
  )
  return { read, drawn }
}
