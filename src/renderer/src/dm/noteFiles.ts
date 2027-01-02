import { noteName } from '../../../core/notePins'
import type { NoteEntry } from '../../../shared/api'

export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
/** A Note's name as shown. */
export const shownName = noteName
/** The question before a Note is saved over what another app, or another window, wrote in it. */
export const changedElsewhere = (path: string) => `${noteName(path)} was changed elsewhere since it was opened here. Save over those changes?`
/** The folder a path is in, '' for the top level of the Notes folder. */
export const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
export const joinPath = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)

/** How many folders deep a path is: 0 at the top level. */
export const depthOf = (path: string) => path.split('/').length - 1

/** How many Notes and other files are in each folder, those in its subfolders too, as the Notes section's heading counts them. */
export function folderCounts(entries: readonly NoteEntry[]): ReadonlyMap<string, number> {
  const counts = new Map(entries.filter((e) => e.folder).map((e) => [e.path, 0]))
  for (const { path, folder } of entries) if (!folder) for (let dir = dirOf(path); dir; dir = dirOf(dir)) counts.set(dir, (counts.get(dir) ?? 0) + 1)
  return counts
}

/** The folder a drop on the Notes tree moves into (#308): the folder dropped on, a Note's folder, or the top level (null: the empty tree). */
export const dropFolder = (entry: NoteEntry | null) => (entry === null ? '' : entry.folder ? entry.path : dirOf(entry.path))

/** Where `path` lands when moved into `folder`; null when it is there already, or the folder is it or inside it. */
export function movedInto(path: string, folder: string): string | null {
  if (folder === dirOf(path) || folder === path || folder.startsWith(`${path}/`)) return null
  return joinPath(folder, nameOf(path))
}

/** A file action in the Notes tree that Undo takes back, apart from the Map's Undo: a rename, move or delete by moving `from` back `to` where it was; a new Note, file or folder (`created`) by deleting it. */
export type UndoStep = { label: string } & ({ from: string; to: string } | { created: string; folder: boolean })

/** A file copied into the Notes folder, dropped or picked in the tree or in a Note. */
export const addedStep = (path: string): UndoStep => ({ label: `Added ${shownName(path)}`, created: path, folder: false })

const UNDO_LIMIT = 20

/** The steps of each Notes folder, by its path, the newest last: one folder's would act on another's files. */
export type UndoLists = ReadonlyMap<string, readonly UndoStep[]>

export const rememberStep = (lists: UndoLists, folder: string, step: UndoStep): UndoLists => new Map(lists).set(folder, [...(lists.get(folder) ?? []).slice(1 - UNDO_LIMIT), step])
export const takeStep = (lists: UndoLists, folder: string, step: UndoStep): UndoLists => new Map(lists).set(folder, (lists.get(folder) ?? []).filter((s) => s !== step))
