/** The Notes drawer's back/forward list (#272): the Notes opened, and which one is open. */
export interface NoteHistory {
  paths: readonly string[]
  /** The open Note's place in `paths`; -1 when none is open. */
  at: number
}

export const EMPTY_HISTORY: NoteHistory = { paths: [], at: -1 }

export const currentNote = (h: NoteHistory): string | null => h.paths[h.at] ?? null

export function openInHistory(h: NoteHistory, path: string): NoteHistory {
  if (currentNote(h) === path) return h
  const paths = [...h.paths.slice(0, h.at + 1), path]
  return { paths, at: paths.length - 1 }
}

export const back = (h: NoteHistory): NoteHistory => (h.at > 0 ? { ...h, at: h.at - 1 } : h)
export const forward = (h: NoteHistory): NoteHistory => (h.at < h.paths.length - 1 ? { ...h, at: h.at + 1 } : h)

/**
 * Which way a mouse button (Back 3, Forward 4), Alt+←/→, or Windows' `app-command` for the mouse buttons goes through
 * the Notes (#313); null for anything else. The app-command reaches the whole window, so it counts only while the
 * pointer was last over the drawer.
 */
export function historyStep(
  input: { button: number } | { key: string; altKey: boolean } | { command: string; overDrawer: boolean },
): typeof back | null {
  if ('button' in input) return input.button === 3 ? back : input.button === 4 ? forward : null
  if ('key' in input) return !input.altKey ? null : input.key === 'ArrowLeft' ? back : input.key === 'ArrowRight' ? forward : null
  if (!input.overDrawer) return null
  return input.command === 'browser-backward' ? back : input.command === 'browser-forward' ? forward : null
}

/**
 * Windows may report one mouse Back/Forward click both as the page's mouseup and as an `app-command`, in either order:
 * the first within 500 ms counts and the other is dropped (#313). The returned check says whether an input counts.
 */
export function oneStepPerClick(now: () => number = Date.now) {
  let last: { source: 'mouse' | 'command'; at: number } | null = null
  return (source: 'mouse' | 'command') => {
    const at = now()
    if (last && last.source !== source && at - last.at <= 500) {
      last = null
      return false
    }
    last = { source, at }
    return true
  }
}

/** Whether `path` is the Note or folder `folder`, or in it. */
export const under = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`)

/** After `from` (a Note or folder) was renamed or moved to `to`. */
export function moveInHistory(h: NoteHistory, from: string, to: string): NoteHistory {
  return { ...h, paths: h.paths.map((p) => (under(p, from) ? to + p.slice(from.length) : p)) }
}

/** After `path` (a Note or folder) was deleted; the open Note is the nearest earlier one left, if any. */
export function removeFromHistory(h: NoteHistory, path: string): NoteHistory {
  const keep = (p: string) => !under(p, path)
  return { paths: h.paths.filter(keep), at: h.paths.slice(0, h.at + 1).filter(keep).length - 1 }
}
