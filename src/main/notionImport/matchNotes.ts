import { parseFrontMatter, type FrontMatter } from '../../core/noteEmbeds'
import type { NotesStore } from '../notesStore'
import { importFolder } from './importFolder'
import { freeName, nameKey } from './names'
import type { Plan, PlannedNote } from './planNotes'
import { takeTurns } from './takeTurns'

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
  /** The `nameKey` of every path in the import's folder that is in use or given to a new Note. */
  taken: Set<string>
}

/** A property's value, or '' when there is none or it is a list. */
export function noteProperty(front: FrontMatter | null, key: string): string {
  const value = front?.properties.find((p) => p.key === key)?.value
  return typeof value === 'string' ? value : ''
}

/**
 * Finds the Note of each page by its `notion-id`, anywhere under the import's folder, so one the DM renamed or moved is
 * still found and stays there. The folder is found by the top page's Note, or else by name. Settles every Note's path before any page is converted, for the links between them.
 * Refuses a folder of that name that holds no imported Note: it is the DM's own.
 */
export async function matchNotes(store: NotesStore, plan: Plan): Promise<Matches> {
  const { folder: name, notes: planned } = plan
  const all = store.list()
  const ids = new Map<string, string>()
  const stamps = new Map<string, string>()
  const unread = new Map<string, unknown>()
  const turn = takeTurns()
  for (const { path } of all.filter((e) => !e.folder && /\.md$/i.test(e.path))) {
    await turn()
    let front: FrontMatter | null
    try {
      front = parseFrontMatter(store.read(path))
    } catch (error) {
      unread.set(path, error)
      continue
    }
    const id = noteProperty(front, 'notion-id')
    if (!id) continue
    ids.set(path, id)
    stamps.set(path, noteProperty(front, 'notion-source'))
  }

  const top = all.filter((e) => !e.path.includes('/'))
  const named = top.find((e) => e.path === name) ?? top.find((e) => nameKey(e.path) === nameKey(name))
  const folder = importFolder(plan, named?.path ?? name, ids) ?? named?.path ?? name
  const there = all.find((e) => e.path === folder)
  const inside = all.filter((e) => e.path.startsWith(`${folder}/`))
  // One of the import's own that can't be read just now would come in twice.
  for (const [path, error] of unread) if (path.startsWith(`${folder}/`)) throw error
  const mine = new Map<string, string[]>()
  for (const [path, id] of ids) if (path.startsWith(`${folder}/`)) mine.set(id, [...(mine.get(id) ?? []), path])
  if (there && !mine.size && (inside.length || !there.folder)) {
    throw new Error(`The Notes folder already has a “${folder}” that is not from Notion. Rename it or move it away, then import again; nothing was imported.`)
  }

  const folders = new Set(inside.filter((e) => e.folder).map((e) => nameKey(e.path)))
  const taken = new Set(inside.map((e) => nameKey(e.path)))
  const byPath = new Map(planned.map((note) => [note.path, note]))
  const settled = new Map<string, string>()

  function pathOf(note: PlannedNote): string {
    const known = settled.get(note.id)
    if (known) return known
    // Two Notes with one id: the DM copied one. The one still in the page's own place is the import's.
    const found = mine.get(note.id)
    const slash = note.path.lastIndexOf('/') + 1
    const path = found
      ? (found.find((p) => nameKey(p) === nameKey(`${folder}/${note.path}`)) ?? found[0])
      : freeName(folderOf(note.path.slice(0, slash)) + note.path.slice(slash, -'.md'.length), '.md', taken)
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
    return `${mine.has(parent.id) && !folders.has(nameKey(beside)) && folders.has(nameKey(usual)) ? usual : beside}/`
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
