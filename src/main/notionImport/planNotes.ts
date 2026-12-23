import { extname } from 'node:path'
import { cleanName, databaseId, pageId, splitId } from './names'
import type { ExportEntry } from './readExport'

/** A page or database and the Note it becomes. */
export interface PlannedNote {
  /** The page's or database's Notion id: 32 hex digits, the same in every export. */
  id: string
  /** The Note's path inside the import's folder. */
  path: string
  /** The page's Markdown; for a database without a page of its own, its table. */
  entry: ExportEntry
  /** A database's table, as CSV. */
  table?: ExportEntry
  /** The id of the database this page is a row of. */
  database?: string
}

/** An image or other file of the export, and where its copy goes: the folder of the page it is on. */
export interface PlannedFile {
  /** The copy's path inside the import's folder. */
  path: string
  entry: ExportEntry
}

/** A page with its sub-pages, a database with its rows, or a folder that is neither. */
interface Branch {
  id: string | null
  title: string
  entry?: ExportEntry
  table?: ExportEntry
  children: Map<string, Branch>
  /** The files in its folder. */
  files: ExportEntry[]
}

/**
 * Step 2: the import's folder, the Note each page and database becomes (`Parent.md`, with its sub-pages or rows in
 * `Parent/`), and where each image and attachment goes. Looks only at paths, never at an entry's bytes.
 */
export function planNotes(entries: ExportEntry[]): { folder: string; notes: PlannedNote[]; files: PlannedFile[] } {
  const root: Branch = { id: null, title: '', children: new Map(), files: [] }
  /** The titles of the export's top pages, by id. */
  const tops = new Map<string, string>()
  for (const entry of entries) {
    const isPage = !!pageId(entry.path)
    const isTable = !!databaseId(entry.path)
    if (/(?:^|\/)\.DS_Store$/.test(entry.path)) continue
    const segments = entry.path.split('/').filter((s) => s && s !== '.' && s !== '..')
    if (isPage || isTable) segments.push(segments.pop()!.replace(/(?:\.md|(?:_all)?\.csv)$/, ''))
    else segments.pop()
    const top = segments.map(splitId).find((s) => s.id)
    if ((isPage || isTable) && top?.id) tops.set(top.id, top.title)
    let branch = root
    for (const segment of segments) {
      const { id, title } = splitId(segment)
      const key = id ?? `/${title}`
      const child = branch.children.get(key) ?? { id, title, children: new Map(), files: [] }
      branch.children.set(key, child)
      branch = child
    }
    if (isPage) branch.entry ??= entry
    else if (!isTable) branch.files.push(entry)
    // `X.csv` holds only the current view's columns, so it counts only when it is all there is.
    else if (!branch.table || entry.path.endsWith('_all.csv')) branch.table = entry
  }
  // Several top pages (a whole workspace) have no one name that stays the same from export to export.
  return { folder: tops.size === 1 ? cleanName([...tops.values()][0]) : 'Notion', ...plannedIn(root, '') }
}

/**
 * The Notes and files of `branch`'s folder `prefix` and the folders in it. A name taken there gets ` (2)`, ` (3)`…: Notes
 * in order of id, then files in order of name.
 */
function plannedIn(branch: Branch, prefix: string): { notes: PlannedNote[]; files: PlannedFile[] } {
  const notes: PlannedNote[] = []
  const files: PlannedFile[] = []
  // Lower case, as Windows and macOS see `Goblin` and `goblin` as one file.
  const taken = new Set<string>()
  const order = (b: Branch) => b.id ?? `~${b.title}`
  for (const child of sorted([...branch.children.values()], order)) {
    const name = freeName(cleanName(child.title), '', taken)
    taken.add(`${name}.md`.toLowerCase())
    const path = prefix + name
    const entry = child.entry ?? child.table
    if (child.id && entry) {
      notes.push({ id: child.id, path: `${path}.md`, entry, ...(child.table && { table: child.table }), ...(branch.table && branch.id && { database: branch.id }) })
    }
    const inside = plannedIn(child, `${path}/`)
    for (const note of inside.notes) notes.push(note)
    for (const file of inside.files) files.push(file)
  }
  for (const entry of sorted(branch.files, (e) => e.path)) {
    const name = cleanName(entry.path.slice(entry.path.lastIndexOf('/') + 1))
    const ext = extname(name)
    files.push({ path: prefix + freeName(name.slice(0, name.length - ext.length), ext, taken), entry })
  }
  return { notes, files }
}

const sorted = <T>(items: T[], key: (item: T) => string) => items.sort((a, b) => (key(a) < key(b) ? -1 : 1))

/** `stem` + `ext`, numbered when `taken` has it already, and takes it. */
function freeName(stem: string, ext: string, taken: Set<string>): string {
  let free = stem + ext
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${stem} (${n})${ext}`
  taken.add(free.toLowerCase())
  return free
}
