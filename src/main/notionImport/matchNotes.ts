import { parseFrontMatter, type FrontMatter } from '../../core/noteEmbeds'
import type { NotesStore } from '../notesStore'
import type { PlannedNote } from './planNotes'

/** A page with the path its Note has from now on. */
export interface MatchedNote extends PlannedNote {
  /** The Note's final path in the Notes folder: where the DM's Note of this page is, or a free one for a new page. */
  path: string
  /** The path the page alone would give, in the Notes folder. */
  plannedPath: string
  /** No Note of this page is there yet. */
  isNew: boolean
  /** The `notion-source` in the DM's Note, or ''. */
  stamp: string
}

export interface Matches {
  /** The import's folder, as it is spelled on disk. */
  folder: string
  notes: MatchedNote[]
  /** The Notes whose page is not in the export any more. */
  gone: string[]
  /** Where a folder planned inside the import's folder is, both with their last `/`. */
  folderOf: (planned: string) => string
  /** The `pathKey` of every path in the import's folder that is in use or given to a new Note. */
  taken: Set<string>
}

/** A property's value, or '' when there is none or it is a list. */
export function noteProperty(front: FrontMatter | null, key: string): string {
  const value = front?.properties.find((p) => p.key === key)?.value
  return typeof value === 'string' ? value : ''
}

/** Windows and macOS see `Goblin` and `goblin` as one file, and macOS both ways to write `é`. */
export const pathKey = (path: string) => path.normalize('NFC').toLowerCase()

/** `stem` + `ext`, or `stem (2)` + `ext`… when `taken` has it; takes it. */
export function freePath(stem: string, ext: string, taken: Set<string>): string {
  let path = stem + ext
  for (let n = 2; taken.has(pathKey(path)); n++) path = `${stem} (${n})${ext}`
  taken.add(pathKey(path))
  return path
}

/**
 * Finds the Note of each page by its `notion-id`, anywhere under the import's folder, so one the DM renamed or moved is
 * still found and stays there. Settles every Note's path before any page is converted, for the links between them.
 * Refuses a folder of that name that holds no imported Note: it is the DM's own.
 */
export function matchNotes(store: NotesStore, name: string, planned: PlannedNote[]): Matches {
  const all = store.list()
  const top = all.filter((e) => !e.path.includes('/'))
  const there = top.find((e) => e.path === name) ?? top.find((e) => pathKey(e.path) === pathKey(name))
  const folder = there?.path ?? name
  const inside = all.filter((e) => e.path.startsWith(`${folder}/`))

  const mine = new Map<string, string[]>()
  const stamps = new Map<string, string>()
  for (const { path } of inside.filter((e) => !e.folder && /\.md$/i.test(e.path))) {
    const front = parseFrontMatter(store.read(path))
    const id = noteProperty(front, 'notion-id')
    if (!id) continue
    mine.set(id, [...(mine.get(id) ?? []), path])
    stamps.set(path, noteProperty(front, 'notion-source'))
  }
  if (there && !mine.size && (inside.length || !there.folder)) {
    throw new Error(`The Notes folder already has a “${folder}” that is not from Notion. Rename it or move it away, then import again; nothing was imported.`)
  }

  const folders = new Set(inside.filter((e) => e.folder).map((e) => pathKey(e.path)))
  const taken = new Set(inside.map((e) => pathKey(e.path)))
  const byPath = new Map(planned.map((note) => [note.path, note]))
  const settled = new Map<string, string>()

  function pathOf(note: PlannedNote): string {
    const known = settled.get(note.id)
    if (known) return known
    // Two Notes with one id: the DM copied one. The one still in the page's own place is the import's.
    const found = mine.get(note.id)
    const slash = note.path.lastIndexOf('/') + 1
    const path = found
      ? (found.find((p) => pathKey(p) === pathKey(`${folder}/${note.path}`)) ?? found[0])
      : freePath(folderOf(note.path.slice(0, slash)) + note.path.slice(slash, -'.md'.length), '.md', taken)
    settled.set(note.id, path)
    return path
  }

  /** Where the planned folder `path` (with its `/`, '' for the import's own) is: beside its parent's Note, unless the DM moved only that Note. */
  function folderOf(path: string): string {
    if (!path) return `${folder}/`
    const bare = path.slice(0, -1)
    const slash = bare.lastIndexOf('/') + 1
    const usual = `${folderOf(bare.slice(0, slash))}${bare.slice(slash)}`
    const parent = byPath.get(`${bare}.md`)
    if (!parent) return `${usual}/`
    const beside = pathOf(parent).slice(0, -'.md'.length)
    return `${mine.has(parent.id) && !folders.has(pathKey(beside)) && folders.has(pathKey(usual)) ? usual : beside}/`
  }

  const notes = [...new Map(planned.map((note) => [note.id, note])).values()].map((note) => ({
    ...note,
    path: pathOf(note),
    plannedPath: `${folder}/${note.path}`,
    isNew: !mine.has(note.id),
    stamp: stamps.get(pathOf(note)) ?? '',
  }))
  const pages = new Set(planned.map((note) => note.id))
  return { folder, notes, gone: [...mine].filter(([id]) => !pages.has(id)).flatMap(([, paths]) => paths), folderOf, taken }
}
