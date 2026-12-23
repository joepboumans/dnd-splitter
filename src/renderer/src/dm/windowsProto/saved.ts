/** PROTOTYPE (#355), D: the open windows and the Vault come back after a restart, per Notes folder (the build: per Project). */
import { useEffect, useRef } from 'react'
import { api } from '../../api'
import { currentNote } from '../noteHistory'
import type { NoteWindow } from '../noteWindowList'
import type { Section } from './Vault'
import { windowBox } from './spot'
import { places } from './WindowsProto'

interface Saved { windows: NoteWindow[]; vaultOpen: boolean; section: Section; places: [string, { x: number; y: number; w: number; h: number }][] }
const keyOf = (folder: string) => `proto-windows:${folder}`

/** `switches` counts the switches of Project, each of which empties the windows first. */
export function useSavedWindows(on: boolean, folder: string | null, switches: number, now: Omit<Saved, 'places'>, restore: (s: Saved) => void) {
  /** The folder whose windows are on screen; nothing is written until they are back. */
  const ready = useRef<string | null>(null)
  const latest = useRef({ now, restore })
  latest.current = { now, restore }
  useEffect(() => {
    ready.current = null
    if (!on || !folder) return
    let stopped = false
    void (async () => {
      const text = localStorage.getItem(keyOf(folder))
      if (text) {
        const saved = JSON.parse(text) as Saved
        const r = await api.listNotes()
        if (stopped) return
        const there = r.ok ? new Set(r.value.map((e) => e.path)) : null
        for (const [id, at] of saved.places) places.set(id, at)
        // Topmost last: the last one drawn takes the focus, so Esc starts with it.
        const windows = saved.windows.filter((w) => w.item || !there || there.has(currentNote(w.history)!)).sort((a, b) => a.z - b.z)
        latest.current.restore({ ...saved, windows })
      }
      ready.current = folder
    })()
    return () => void (stopped = true)
  }, [on, folder, switches])
  const { windows, vaultOpen, section } = now
  useEffect(() => {
    const save = () => {
      if (!folder || ready.current !== folder) return
      const windows = latest.current.now.windows.map((w) => {
        const box = windowBox(w.id)
        return { ...w, heading: undefined, size: box ? { w: box.w, h: box.h } : w.size }
      })
      localStorage.setItem(keyOf(folder), JSON.stringify({ ...latest.current.now, windows, places: [...places] } satisfies Saved))
    }
    save()
    // A window resized by its corner changes nothing in the list.
    const after = () => setTimeout(save)
    addEventListener('pointerup', after, true)
    return () => removeEventListener('pointerup', after, true)
  }, [folder, windows, vaultOpen, section])
}
