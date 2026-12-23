import { statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { parseLinks, resolveLink } from '../../core/noteLinks'
import type { NotesStore } from '../notesStore'
import { fileKey } from './linkTargets'
import type { Matches } from './matchNotes'
import { freeName, nameKey, splitId } from './names'
import { sameFiles, type PageSource } from './pageSource'
import type { PlannedFile } from './planNotes'
import { fileHash } from './stamp'

/** An image or attachment of the export, and the file in the Notes folder that shows it. */
export interface MatchedFile {
  file: PlannedFile
  path: string
  /** Whether nothing is at `path` yet. */
  isNew: boolean
  /** The pages that link to it, or else the page whose folder it is in, by id. */
  pages: string[]
}

/**
 * Finds the DM's file for each file on a page. No file is ever overwritten: one with the same content is used where it
 * is; one the DM put in its place stays, as long as the page's files did not change in Notion; else it gets a free name.
 */
export async function matchFiles(store: NotesStore, { folder, notes, folderOf, taken }: Matches, files: PlannedFile[], sources: ReadonlyMap<string, PageSource>): Promise<MatchedFile[]> {
  const all = store.list().filter((e) => !e.folder).map((e) => e.path)
  const onDisk = new Map(all.filter((path) => path.startsWith(`${folder}/`)).map((path) => [nameKey(path), path]))
  const bySize = new Map<number, string[]>()
  for (const path of files.length ? onDisk.values() : []) {
    const size = statSync(join(store.folder, path)).size
    bySize.set(size, [...(bySize.get(size) ?? []), path])
  }
  const noteOf = new Map(notes.map((note) => [note.id, note]))
  const linkedBy = new Map<string, string[]>()
  for (const [id, { files }] of sources) for (const key of files) linkedBy.set(key, [...(linkedBy.get(key) ?? []), id])

  const hashes = new Map<string, Promise<string>>()
  /** The hash of the DM's file at `path`; '' when it is gone since, or can't be read. */
  const hashOf = (path: string) => {
    const known = hashes.get(path) ?? fileHash(join(store.folder, path)).catch(() => '')
    hashes.set(path, known)
    return known
  }

  async function match(file: PlannedFile): Promise<MatchedFile> {
    const key = fileKey(file.entry.path)
    const linking = linkedBy.get(key)
    const owner = splitId(key.split('/').at(-2) ?? '').id
    const pages = linking ?? (owner && noteOf.has(owner) ? [owner] : [])
    const slash = file.path.lastIndexOf('/') + 1
    const planned = folderOf(file.path.slice(0, slash)) + file.path.slice(slash)
    const there = onDisk.get(nameKey(planned))
    const used = (path: string) => ({ file, path, isNew: false, pages })

    const same: string[] = []
    for (const path of bySize.get(file.entry.size) ?? []) if ((await hashOf(path)) === file.entry.hash) same.push(path)
    if (same.length) return used(same.find((path) => path === there) ?? same.find((path) => path.startsWith(planned.slice(0, planned.lastIndexOf('/') + 1))) ?? same[0])

    const ext = extname(planned)
    const stem = planned.slice(0, planned.length - ext.length)
    // The page's files are as at the last import, so what differs is the DM's: the file under this name their Note shows.
    const kept = pages.map((id) => noteOf.get(id)!).find((note) => !note.isNew && sameFiles(note.stamp, sources.get(note.id)!.stamp))
    if (kept) {
      const shown = new Set(parseLinks(store.read(kept.path)).map((link) => resolveLink(link, kept.path, all)))
      const numbered = [...onDisk.values()].filter((path) => path.startsWith(`${stem} (`) && /^ \(\d+\)$/.test(path.slice(stem.length, path.length - ext.length)) && path.endsWith(ext))
      const mine = [there, ...numbered].find((path) => path && shown.has(path)) ?? there
      if (mine) return used(mine)
    }
    if (there && !linking) return used(there)
    return { file, path: freeName(stem, ext, taken), isNew: true, pages }
  }

  const matched: MatchedFile[] = []
  for (const file of files) matched.push(await match(file))
  return matched
}
