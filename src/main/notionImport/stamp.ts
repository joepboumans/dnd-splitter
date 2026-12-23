import { createHash } from 'node:crypto'

/** The `notion-hash` and `notion-source` lines of a Note's front matter: what this import knows, not what the Note says. */
const STAMPS = /^notion-(?:hash|source):.*\n/gm
const FRONT_MATTER = /^---\n(?:(?!---).*\n)*/

/**
 * Tells whether a Note is still as the import wrote it: a hash of its whole text, front matter included, except the
 * `notion-hash` and `notion-source` lines. Line endings don't count.
 */
export function noteHash(note: string): string {
  return hash(note.replaceAll('\r\n', '\n').replace(FRONT_MATTER, (lines) => lines.replace(STAMPS, '')))
}

const hash = (content: string | Uint8Array) => createHash('sha256').update(content).digest('hex').slice(0, 32)
export const shortHash = (content: string | Uint8Array) => hash(content).slice(0, 16)

/**
 * A page's Note text: `body` under front matter with the page's id (`notion-id`), the hash of the result
 * (`notion-hash`), and what the page said in Notion (`notion-source`, see `pageSource`).
 */
export function stampNote(id: string, body: string, source: string): string {
  const note = (stamps: string) => `---\nnotion-id: ${id}\n${stamps}---\n${body}`
  return note(`notion-hash: ${noteHash(note(''))}\nnotion-source: ${source}\n`)
}

/** The Note's bytes with `notion-hash` and `notion-source` set and nothing else changed, whatever its line endings and encoding. */
export function restamp(note: Buffer, hash: string, source: string): Buffer {
  // As latin1 every byte is one character, so all of them come back out as they were.
  let text = note.toString('latin1')
  for (const [key, value] of [['notion-source', source], ['notion-hash', hash]]) {
    const line = new RegExp(`^(---\\r?\\n(?:(?!---)[^\\n]*\\n)*?)${key}:[^\\r\\n]*`)
    text = line.test(text) ? text.replace(line, `$1${key}: ${value}`) : text.replace(/^---(\r?\n)/, `---$1${key}: ${value}$1`)
  }
  return Buffer.from(text, 'latin1')
}

/** A stamped Note's text without `notion-id`, `notion-hash` and `notion-source`: a Note no import touches again. */
export function unstamp(note: string): string {
  return note.replace(/^---\n((?:(?!---).*\n)*?)---\n/, (_all, properties: string) => {
    const rest = properties.replace(/^notion-(?:id|hash|source):.*\n/gm, '')
    return rest && `---\n${rest}---\n`
  })
}
