import { cleanName, pageId, splitId } from './names'
import type { ExportEntry } from './readExport'

/** A page and the Note it becomes. */
export interface PlannedNote {
  /** The page's Notion id: 32 hex digits, the same in every export. */
  id: string
  /** The Note's path inside the import's folder. */
  path: string
  entry: ExportEntry
}

/** A page with its sub-pages, or a folder that is no page (a database's, whose page is a CSV). */
interface Branch {
  id: string | null
  title: string
  entry?: ExportEntry
  children: Map<string, Branch>
}

/** Step 2: the import's folder, and the Note each page becomes: `Parent.md`, with its sub-pages in `Parent/`. */
export function planNotes(entries: ExportEntry[]): { folder: string; notes: PlannedNote[] } {
  const root: Branch = { id: null, title: '', children: new Map() }
  /** The titles of the export's top pages, by id. */
  const tops = new Map<string, string>()
  for (const entry of entries) {
    if (!pageId(entry.path)) continue
    const segments = entry.path.slice(0, -'.md'.length).split('/').filter((s) => s && s !== '.' && s !== '..')
    const top = segments.map(splitId).find((s) => s.id)
    if (top?.id) tops.set(top.id, top.title)
    let branch = root
    for (const segment of segments) {
      const { id, title } = splitId(segment)
      const key = id ?? `/${title}`
      const child = branch.children.get(key) ?? { id, title, children: new Map() }
      branch.children.set(key, child)
      branch = child
    }
    branch.entry ??= entry
  }
  // Several top pages (a whole workspace) have no one name that stays the same from export to export.
  return { folder: tops.size === 1 ? cleanName([...tops.values()][0]) : 'Notion', notes: notesIn(root, '') }
}

/** The Notes of `branch`'s children in the folder `prefix`; a name taken there gets ` (2)`, ` (3)`…, in order of id. */
function notesIn(branch: Branch, prefix: string): PlannedNote[] {
  const order = (b: Branch) => b.id ?? `~${b.title}`
  const children = [...branch.children.values()].sort((a, b) => (order(a) < order(b) ? -1 : 1))
  // Lower case, as Windows and macOS see `Goblin` and `goblin` as one file.
  const taken = new Set<string>()
  return children.flatMap((child) => {
    const name = cleanName(child.title)
    let free = name
    for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${name} (${n})`
    taken.add(free.toLowerCase())
    const path = prefix + free
    const note = child.id && child.entry ? [{ id: child.id, path: `${path}.md`, entry: child.entry }] : []
    return [...note, ...notesIn(child, `${path}/`)]
  })
}
