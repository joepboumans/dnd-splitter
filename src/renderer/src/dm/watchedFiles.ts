import { api } from '../api'

/** What each part of the DM View wants watched in the Notes folder, for a change by another app: the open Notes, the shown Handouts, each Story Board. */
const wanted = new Map<unknown, readonly string[]>()

/** Watches `paths` for `owner`, in place of those it wanted before. `api.onNoteChanged` tells of a change. */
export function watchFiles(owner: unknown, paths: readonly string[]) {
  if (paths.length) wanted.set(owner, paths)
  else wanted.delete(owner)
  // Main watches one list, so it always gets all of it.
  void api.watchNotes([...new Set([...wanted.values()].flat())])
}
