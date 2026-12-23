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

/** The Note's bytes with `notion-hash` set to `hash` and nothing else changed, whatever its line endings and encoding. */
export function setHash(note: Buffer, hash: string): Buffer {
  // As latin1 every byte is one character, so all of them come back out as they were.
  const text = note.toString('latin1')
  const line = /^(---\r?\n(?:(?!---)[^\n]*\n)*?)notion-hash:[^\r\n]*/
  return Buffer.from(line.test(text) ? text.replace(line, `$1notion-hash: ${hash}`) : text.replace(/^---(\r?\n)/, `---$1notion-hash: ${hash}$1`), 'latin1')
}

/** A stamped Note's text without `notion-id` and `notion-hash`: a Note no import touches again. */
export function unstamp(note: string): string {
  return note.replace(/^---\n((?:(?!---).*\n)*?)---\n/, (_all, properties: string) => {
    const rest = properties.replace(/^notion-(?:id|hash):.*\n/gm, '')
    return rest && `---\n${rest}---\n`
  })
}
