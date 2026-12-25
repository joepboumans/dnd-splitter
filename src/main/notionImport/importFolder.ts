import type { Plan } from './planNotes'

/**
 * The folder an earlier import of this export is in, or null when there is none by its top page: it is then the one
 * named `name`. The DM may have renamed or moved the folder, or the page may have another title now, so the Note of the
 * top page says where it is. `ids` has the page id of every imported Note, by path; `named` is the folder on disk that
 * has the export's name.
 */
export function importFolder({ top, notes }: Plan, named: string, ids: ReadonlyMap<string, string>): string | null {
  if (!top) return null
  const pages = new Set(notes.map((note) => note.id))
  const inExport = [...ids].filter(([, id]) => pages.has(id))
  const isIn = (folder: string) => inExport.filter(([path]) => path.startsWith(`${folder}/`))
  if (isIn(named).some(([, id]) => id === top)) return null

  // A page under another imported one was a sub-page then, and its folder is that import's.
  const isSubPage = (path: string) => ids.has(`${parentOf(path)}.md`) && !pages.has(ids.get(`${parentOf(path)}.md`)!)
  const tops = inExport.filter(([path, id]) => id === top && path.includes('/') && !isSubPage(path)).map(([path]) => path)
  // The DM may have moved or copied that one Note, so the folder is where most of the pages are.
  const all = new Set(inExport.map(([, id]) => id)).size
  const hasMost = (folder: string) => new Set(isIn(folder).map(([, id]) => id)).size > all / 2
  for (const path of tops) for (let folder = parentOf(path); folder; folder = parentOf(folder)) if (hasMost(folder)) return folder
  return isIn(named).length || !tops.length ? null : parentOf(tops[0])
}

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
