import { fileKey, type LinkTargets } from './linkTargets'
import type { FileContent } from './matchFiles'
import { splitId } from './names'
import { shortHash, type NoteContent } from './stamp'

/** What a page says in Notion, whatever the DM did to the Notes folder. */
export interface PageSource {
  /** The Note's `notion-source`: the hash of the converted page or database, then that of the files it links to, if any. */
  stamp: string
  /** The files it links to, by `fileKey`. */
  files: ReadonlySet<string>
}

/**
 * Runs `convert`, a page's or database's conversion, with every link by its target's own id, not by where the DM's Note
 * of it is, so the result changes only when Notion's side does: its text, a page it links to coming or going, or the
 * content of a file on it. `files` has each file's content by `fileKey`.
 */
export function pageSource(convert: (targets: LinkTargets) => NoteContent, pages: ReadonlySet<string>, files: ReadonlyMap<string, FileContent>): PageSource {
  const linked = new Set<string>()
  const targets: LinkTargets = {
    note: (id) => (pages.has(id) ? id : undefined),
    file: (path) => {
      const key = fileKey(path)
      if (!files.has(key)) return undefined
      linked.add(key)
      return idPath(key)
    },
  }
  const { properties, body } = convert(targets)
  const text = shortHash(properties + body)
  const contents = [...linked].map((key) => `${idPath(key)} ${files.get(key)!.hash}`).sort()
  return { stamp: contents.length ? `${text}-${shortHash(contents.join('\n'))}` : text, files: linked }
}

/** Whether the files a page links to are the same in two stamps. */
export const sameFiles = (a: string, b: string) => !!a.split('-')[1] && a.split('-')[1] === b.split('-')[1]

/** A path in the export with only the ids of its pages, as their titles can change. */
const idPath = (path: string) => path.split('/').map((s) => splitId(s).id ?? s).join('/')
