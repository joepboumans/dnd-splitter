import type { NoteEntry } from '../../../shared/api'

export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
/** A Note's name as shown: its file name without `.md`. */
export const shownName = (path: string) => nameOf(path).replace(/\.md$/i, '')
/** The folder a path is in, '' for the top level of the Notes folder. */
export const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
export const joinPath = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)

/** The folder a drop on the Notes tree moves into (#308): the folder dropped on, a Note's folder, or the top level (null: the empty tree). */
export const dropFolder = (entry: NoteEntry | null) => (entry === null ? '' : entry.folder ? entry.path : dirOf(entry.path))

/** Where `path` lands when moved into `folder`; null when it is there already, or the folder is it or inside it. */
export function movedInto(path: string, folder: string): string | null {
  if (folder === dirOf(path) || folder === path || folder.startsWith(`${path}/`)) return null
  return joinPath(folder, nameOf(path))
}

/** A file action in the Notes tree that Undo takes back: create, rename, move or delete. Per session, apart from the Map's Undo. */
export interface UndoStep {
  label: string
  undo: () => Promise<unknown>
}

const UNDO_LIMIT = 20

export const pushUndo = (stack: readonly UndoStep[], step: UndoStep): UndoStep[] => [...stack.slice(1 - UNDO_LIMIT), step]
