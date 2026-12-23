import { createHash } from 'node:crypto'

/**
 * Tells whether a Note is still as the import wrote it: a hash of its whole text, front matter included, except the
 * `notion-hash` line itself. Line endings don't count.
 */
export function noteHash(note: string): string {
  const text = note.replaceAll('\r\n', '\n').replace(/^(---\n(?:(?!---).*\n)*?)notion-hash:.*\n/, '$1')
  return createHash('sha256').update(text).digest('hex').slice(0, 32)
}

/** A page's Note text: `body` under front matter with the page's id (`notion-id`) and the hash of the result (`notion-hash`). */
export function stampNote(id: string, body: string): string {
  const note = (hash: string) => `---\nnotion-id: ${id}\nnotion-hash: ${hash}\n---\n${body}`
  return note(noteHash(note('')))
}
