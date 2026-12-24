import { posix } from 'node:path'
import { decodeLetters } from './names'

/** Where a converted page's links go: each answer is what goes in the `[[…]]`, or undefined when the export has no such target. */
export interface LinkTargets {
  /** The Note of the page or database with this Notion id. */
  note(id: string): string | undefined
  /** The copy of the file at this path in the export. */
  file(exportPath: string): string | undefined
}

/**
 * The targets for `convertPage`. `notes` (Notion id to path) and `files` (path in the export to path) say where each one
 * is in the Notes folder now, which after a rename or move is not where the import first put it. `all` is every file the
 * Notes folder holds once the import is done, so a name the DM uses elsewhere too gets its folder in front.
 */
export function linkTargets({ notes, files, all }: { notes: ReadonlyMap<string, string>; files: ReadonlyMap<string, string>; all: Iterable<string> }): LinkTargets {
  const name = linkNames([...all, ...notes.values(), ...files.values()])
  const byExportPath = new Map([...files].map(([from, to]) => [fileKey(from), to]))
  const named = (path: string | undefined) => (path === undefined ? undefined : name(path))
  return { note: (id) => named(notes.get(id)), file: (exportPath) => named(byExportPath.get(fileKey(exportPath))) }
}

/** One key for a file however its name was encoded: Notion percent-encodes some letters on disk, and in links again. */
export const fileKey = (path: string) => posix.join('/', decodeLetters(path).normalize('NFC'))

const lastSegment = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** Names each of `paths` in a link: its name alone, or with as many of its folders in front as tell it from the others. */
export function linkNames(paths: string[]): (path: string) => string {
  const written = (path: string) => path.replace(/\.md$/i, '')
  // Without case, as links are resolved.
  const sameName = new Map<string, Set<string>>()
  for (const path of paths) {
    const link = written(path).toLowerCase()
    const key = lastSegment(link)
    sameName.set(key, (sameName.get(key) ?? new Set()).add(link))
  }
  const known = new Map<string, string>()
  const nameOf = (path: string) => {
    const link = written(path)
    const rivals = [...(sameName.get(lastSegment(link).toLowerCase()) ?? [])]
    const segments = link.split('/')
    for (let from = segments.length - 1; from > 0; from--) {
      const short = segments.slice(from).join('/')
      // `[[@…]]` is a Library reference (#327).
      if (short.startsWith('@')) continue
      const wanted = short.toLowerCase()
      if (rivals.filter((r) => r === wanted || r.endsWith(`/${wanted}`)).length <= 1) return short
    }
    return link.startsWith('@') ? `/${link}` : link
  }
  return (path) => {
    const name = known.get(path) ?? nameOf(path)
    known.set(path, name)
    return name
  }
}
