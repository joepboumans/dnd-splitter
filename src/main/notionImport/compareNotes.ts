import { parseFrontMatter } from '../../core/noteEmbeds'
import { rewriteLinks } from '../../core/noteLinks'
import type { NotionChoice, NotionConflict } from '../../shared/api'
import type { NotesStore } from '../notesStore'
import { freeNote, pathKey, type Matches } from './matchNotes'
import { noteHash, setHash, unstamp } from './stamp'
import type { NoteChange } from './writeNotes'

/** The bytes of each Note the DM was asked about, by page id, as they were when the list was made. */
export type Seen = ReadonlyMap<string, Buffer>

export interface Comparison {
  changes: NoteChange[]
  updated: number
  /** Every Note changed on both sides, and whether one of them has no choice that still holds. */
  conflicts: NotionConflict[]
  waiting: boolean
  seen: Seen
}

/**
 * Compares each Note with the text its page has now, against the hash of what the import last wrote, and says what to
 * write. A choice counts only while the Note is as it was in `asked`, the list the DM chose from; null before any list.
 */
export function compareNotes(store: NotesStore, { notes }: Matches, texts: ReadonlyMap<string, string>, choices: Readonly<Record<string, NotionChoice>>, asked: Seen | null): Comparison {
  const files = store.list().filter((e) => !e.folder).map((e) => e.path)
  const taken = new Set([...files, ...notes.map((n) => n.path)].map(pathKey))
  const paths = [...new Set([...files, ...notes.map((n) => n.path)])]
  const moved = new Map(notes.filter((n) => n.path !== n.plannedPath).map((n) => [n.path, n.plannedPath]))
  /** Whether `text` is what the import wrote when it left `hash`, if need be with the links as before the DM moved Notes. */
  const asWritten = (text: string, path: string, hash: string) => noteHash(text) === hash || (moved.size > 0 && noteHash(rewriteLinks(text, path, paths, moved)) === hash)

  const result = { changes: [] as NoteChange[], updated: 0, conflicts: [] as NotionConflict[], waiting: false, seen: new Map<string, Buffer>() }
  for (const note of notes) {
    const { id, path } = note
    const theirs = texts.get(id)!
    if (note.isNew) {
      result.changes.push({ path, before: null, after: theirs })
      continue
    }
    const before = Buffer.from(store.readBytes(path))
    const mine = before.toString('utf8')
    const theirHash = noteHash(theirs)
    const written = parseFrontMatter(mine)?.properties.find((p) => p.key === 'notion-hash')?.value
    const hash = typeof written === 'string' ? written : ''
    /** The DM's text with Notion's hash: from now on only a later change in Notion counts as one. */
    const keep = { path, before, after: setHash(before, theirHash) }
    const take = { path, before, after: theirs }

    if (noteHash(mine) === hash) {
      if (theirHash === hash) continue
    } else if (asWritten(theirs, path, hash)) {
      continue
    } else if (noteHash(mine) === theirHash) {
      result.changes.push(keep)
      continue
    } else if (!asWritten(mine, path, hash)) {
      result.seen.set(id, before)
      const same = !!asked?.get(id)?.equals(before)
      const choice = same ? choices[id] : undefined
      if (choice === 'mine') result.changes.push(keep)
      else if (choice === 'notion') result.changes.push(take)
      else if (choice === 'both') result.changes.push(keep, { path: freeNote(`${path.slice(0, -'.md'.length)} (Notion)`, taken), before: null, after: unstamp(theirs) })
      else result.waiting = true
      result.conflicts.push({ id, path, editedSince: !!asked && !same })
      continue
    }
    result.changes.push(take)
    result.updated++
  }
  return result
}
