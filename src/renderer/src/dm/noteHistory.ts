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

const under = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`)

/** After `from` (a Note or folder) was renamed or moved to `to`. */
export function moveInHistory(h: NoteHistory, from: string, to: string): NoteHistory {
  return { ...h, paths: h.paths.map((p) => (under(p, from) ? to + p.slice(from.length) : p)) }
}

/** After `path` (a Note or folder) was deleted; the open Note is the nearest earlier one left, if any. */
export function removeFromHistory(h: NoteHistory, path: string): NoteHistory {
  const keep = (p: string) => !under(p, path)
  return { paths: h.paths.filter(keep), at: h.paths.slice(0, h.at + 1).filter(keep).length - 1 }
}
