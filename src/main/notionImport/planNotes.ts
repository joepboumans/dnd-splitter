import { extname } from 'node:path'
import { cleanName, databaseId, freeName, nameKey, splitId, withoutSuffix } from './names'
import type { ExportEntry, ExportFile } from './readExport'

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
  entry: ExportFile
}

/** Everything an export becomes. */
export interface Plan {
  /** The name of the import's folder. */
  folder: string
  /** The id of the export's top page, or null when it has several. */
  top: string | null
  notes: PlannedNote[]
  files: PlannedFile[]
}

/** A page with its sub-pages, a database with its rows, or a folder that is neither. */
interface Branch {
  id: string | null
  title: string
  entry?: ExportEntry
  table?: ExportEntry
  children: Map<string, Branch>
  /** The files in its folder. */
  files: ExportFile[]
}

/**
 * Step 2: the import's folder, the Note each page and database becomes (`Parent.md`, with its sub-pages or rows in
 * `Parent/`), and where each image and attachment goes. Looks only at paths, never at an entry's bytes.
 */
export function planNotes(entries: (ExportEntry | ExportFile)[]): Plan {
  const root: Branch = { id: null, title: '', children: new Map(), files: [] }
  /** The titles of the export's top pages, by id. */
  const tops = new Map<string, string>()
  for (const entry of entries) {
    if (/(?:^|\/)\.DS_Store$/.test(entry.path)) continue
    const segments = entry.path.split('/').filter((s) => s && s !== '.' && s !== '..')
    const last = segments.pop()!
    const isFile = 'file' in entry
    if (!isFile) segments.push(withoutSuffix(last))
    const top = segments.map(splitId).find((s) => s.id)
    if (!isFile && top?.id) tops.set(top.id, top.title)
    let branch = root
    for (const segment of segments) {
      const { id, title } = splitId(segment)
      const key = id ?? `/${title}`
      const child = branch.children.get(key) ?? { id, title, children: new Map(), files: [] }
      branch.children.set(key, child)
      branch = child
    }
    if (isFile) branch.files.push(entry)
    else if (!databaseId(entry.path)) branch.entry ??= entry
    // `X.csv` holds only the current view's columns, so it counts only when it is all there is.
    else if (!branch.table || entry.path.endsWith('_all.csv')) branch.table = entry
  }
  // Several top pages (a whole workspace) have no one name that stays the same from export to export.
  const [[top, title]] = tops.size === 1 ? tops : [[null, 'Notion']]
  return { folder: cleanName(title), top, ...plannedIn(root, '') }
}

/**
 * The Notes and files of `branch`'s folder `prefix` and the folders in it. A name taken there gets ` (2)`, ` (3)`…: Notes
 * in order of id, then files in order of name.
 */
function plannedIn(branch: Branch, prefix: string): { notes: PlannedNote[]; files: PlannedFile[] } {
  const notes: PlannedNote[] = []
  const files: PlannedFile[] = []
  const taken = new Set<string>()
  const order = (b: Branch) => b.id ?? `~${b.title}`
  for (const child of sorted([...branch.children.values()], order)) {
    const name = freeName(cleanName(child.title), '', taken)
    taken.add(nameKey(`${name}.md`))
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
