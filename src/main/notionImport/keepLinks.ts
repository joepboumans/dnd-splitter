import { parseLinks, resolveLink } from '../../core/noteLinks'
import type { NotesStore } from '../notesStore'
import { linkNames } from './linkTargets'
import { relinked } from './stamp'
import { takeTurns } from './takeTurns'
import type { NoteChange } from './writeNotes'

/**
 * `changes` with every link in the Notes at `kept`, whose text stays the DM's, still opening the Note or file it opens
 * now. A link by name can go to another one of that name once this import adds it; such a link gets its folder in front,
 * and nothing else in the Note changes. `files` are the paths of the images and attachments the import adds.
 */
export async function keepLinks(store: NotesStore, kept: string[], changes: NoteChange[], files: string[]): Promise<NoteChange[]> {
  const added = [...changes.filter((c) => !c.before).map((c) => c.path), ...files]
  if (!added.length) return changes
  const now = store.list().flatMap((e) => (e.folder ? [] : [e.path]))
  const later = [...now, ...added]
  const name = linkNames(later)
  /** What a link that an added file could take ends in. */
  const taking = new Set(added.map(lastName).flatMap((n) => [n, n.replace(/\.md$/, '')]))

  function withLinks(note: Buffer, path: string): Buffer {
    // As latin1 every byte is one character, so all the others come back out as they were.
    let text = note.toString('latin1')
    for (const link of parseLinks(text).reverse()) {
      const target = Buffer.from(link.target, 'latin1').toString('utf8')
      if (link.kind !== 'wiki' || !taking.has(lastName(target))) continue
      const opens = resolveLink({ kind: 'wiki', target }, path, now)
      if (opens === null || resolveLink({ kind: 'wiki', target }, path, later) === opens) continue
      const at = link.start + (link.embed ? '![[' : '[[').length
      text = text.slice(0, at) + Buffer.from(name(opens), 'utf8').toString('latin1') + text.slice(at + link.target.length)
    }
    return Buffer.from(text, 'latin1')
  }

  const byPath = new Map(changes.map((change) => [change.path, change]))
  const turn = takeTurns()
  for (const path of kept) {
    await turn()
    const change = byPath.get(path)
    const before = change?.before ?? Buffer.from(store.readBytes(path))
    const text = change ? Buffer.from(change.after) : before
    const after = withLinks(text, path)
    if (!after.equals(text)) byPath.set(path, { path, before, after: relinked(text, after) })
  }
  return [...byPath.values()]
}

const lastName = (path: string) => path.slice(path.lastIndexOf('/') + 1).toLowerCase()
