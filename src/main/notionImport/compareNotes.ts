import { parseFrontMatter } from '../../core/noteEmbeds'
import { rewriteLinks } from '../../core/noteLinks'
import type { NotionChoice, NotionConflict } from '../../shared/api'
import type { NotesStore } from '../notesStore'
import { noteProperty, type MatchedNote, type Matches } from './matchNotes'
import { freeName, nameKey } from './names'
import type { PageSource } from './pageSource'
import { noteHash, restamp, unstamp } from './stamp'
import { takeTurns } from './takeTurns'
import type { NoteChange } from './writeNotes'

/** The bytes of each Note the DM was asked about, by page id, as they were when the list was made. */
export type Seen = ReadonlyMap<string, Buffer>

/** The export's side: each page as its Note, linking to where Notes are now, and its `pageSource` by id. */
export interface Pages {
  textOf: (note: MatchedNote) => string
  sources: ReadonlyMap<string, PageSource>
}

/** What the DM chose, by page id, and the list they chose from; null before any list. */
export interface Answers {
  choices: Readonly<Record<string, NotionChoice>>
  asked: Seen | null
}

export interface Comparison {
  changes: NoteChange[]
  /** The pages whose text these changes write, by id: the ones whose files are needed. */
  written: Set<string>
  /** The paths of the Notes whose text stays the DM's. */
  kept: string[]
  updated: number
  /** Every Note changed on both sides, and whether one of them has no choice that still holds. */
  conflicts: NotionConflict[]
  waiting: boolean
  seen: Seen
}

/**
 * Compares each Note with its page and says what to write. Notion changed it when its source is not `notion-source`, the
 * DM when its text is not `notion-hash`. A choice counts only while the Note is as it was in the list.
 */
export async function compareNotes(store: NotesStore, { notes }: Matches, { textOf, sources }: Pages, { choices, asked }: Answers): Promise<Comparison> {
  const files = store.list().filter((e) => !e.folder).map((e) => e.path)
  const taken = new Set([...files, ...notes.map((n) => n.path)].map(nameKey))
  const paths = [...new Set([...files, ...notes.map((n) => n.path)])]
  const moved = new Map(notes.filter((n) => n.path !== n.plannedPath).map((n) => [n.path, n.plannedPath]))
  /** Whether `text` is what the import wrote when it left `hash`, if need be with the links as before the DM moved Notes. */
  const asWritten = (text: string, path: string, hash: string) => noteHash(text) === hash || (moved.size > 0 && noteHash(rewriteLinks(text, path, paths, moved)) === hash)

  const result = { changes: [] as NoteChange[], written: new Set<string>(), kept: [] as string[], updated: 0, conflicts: [] as NotionConflict[], waiting: false, seen: new Map<string, Buffer>() }
  const turn = takeTurns()
  for (const note of notes) {
    await turn()
    const { id, path } = note
    if (note.isNew) {
      result.changes.push({ path, before: null, after: textOf(note) })
      result.written.add(id)
      continue
    }
    const source = sources.get(id)!.stamp
    if (source === note.stamp) {
      result.kept.push(path)
      continue
    }
    const theirs = textOf(note)
    const before = Buffer.from(store.readBytes(path))
    const mine = before.toString('utf8')
    const theirHash = noteHash(theirs)
    const hash = noteProperty(parseFrontMatter(mine), 'notion-hash')
    /** The DM's text with Notion's stamps: from now on only a later change in Notion counts as one. */
    const keep = { path, before, after: restamp(before, theirHash, source) }
    const take = { path, before, after: theirs }

    if (noteHash(mine) === theirHash) {
      result.changes.push(keep)
      result.kept.push(path)
      continue
    }
    if (!asWritten(mine, path, hash)) {
      result.seen.set(id, before)
      const same = !!asked?.get(id)?.equals(before)
      const choice = same ? choices[id] : undefined
      if (choice === 'mine') result.changes.push(keep)
      else if (choice === 'notion') result.changes.push(take)
      else if (choice === 'both') result.changes.push(keep, { path: freeName(`${path.slice(0, -'.md'.length)} (Notion)`, '.md', taken), before: null, after: unstamp(theirs) })
      else result.waiting = true
      if (choice === 'mine' || choice === 'both') result.kept.push(path)
      if (choice === 'notion' || choice === 'both') result.written.add(id)
      result.conflicts.push({ id, path, editedSince: !!asked && !same })
      continue
    }
    result.changes.push(take)
    result.written.add(id)
    result.updated++
  }
  return result
}
