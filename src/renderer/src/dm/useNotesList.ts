import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { NoteEntry } from '../../../shared/api'
import { api } from '../api'

interface Listed {
  entries: NoteEntry[] | null
  error: string | null
  /** The Notes folder is an Obsidian vault, so its Notes can be opened there. */
  obsidian: boolean
}

export interface NotesList extends Listed {
  /** Every file in the Notes folder: null until listed, none while it can't be. */
  paths: string[] | null
  /** Lists the Notes folder again; done once a list asked for then or later is in. */
  refresh: () => Promise<void>
}

/**
 * What is in the Notes folder, for the Vault's tree and the Item windows, whose links are drawn against it. Listed again when
 * the DM picks another `folder`, when a Notion import ends, and, while something that needs it is `shown`, as that opens and as
 * the DM comes back to the app, where they may have changed it.
 */
export function useNotesList(folder: string | null, shown: boolean): NotesList {
  const [listed, setListed] = useState<Listed>({ entries: null, error: null, obsidian: false })
  /** Counts the lists asked for: only the last one's answer is taken. */
  const asked = useRef(0)
  const last = useRef<Promise<void>>()
  const refresh = useCallback(() => {
    const mine = ++asked.current
    const list = async () => {
      const [r, obsidian] = await Promise.all([api.listNotes(), api.isObsidianVault()])
      // Overtaken, by the word that the list changed for one: who waits for this list waits for that one, or would go on with the old rows.
      if (mine !== asked.current) return last.current
      const next: Listed = { entries: r.ok ? r.value : null, error: r.ok ? null : r.error, obsidian: obsidian.ok && obsidian.value }
      // The same list stays the same object, so nothing is drawn again.
      setListed((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next))
    }
    return (last.current = list())
  }, [])
  useEffect(() => {
    if (!shown) return
    void refresh()
    const again = () => void refresh()
    window.addEventListener('focus', again)
    const stop = api.onNotesListChanged(again)
    return () => {
      window.removeEventListener('focus', again)
      stop()
    }
  }, [folder, shown, refresh])
  return useMemo(
    () => ({ ...listed, paths: listed.error !== null ? [] : listed.entries && listed.entries.filter((e) => !e.folder).map((e) => e.path), refresh }),
    [listed, refresh],
  )
}
