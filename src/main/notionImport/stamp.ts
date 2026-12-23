import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { freeName } from './names'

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

const hash = (content: string) => createHash('sha256').update(content).digest('hex').slice(0, 32)
export const shortHash = (content: string) => hash(content).slice(0, 16)

/** The `shortHash` of a file's bytes, or of its first `size` ones, read a piece at a time. */
export async function fileHash(path: string, size = Infinity): Promise<string> {
  const sum = createHash('sha256')
  if (size) for await (const piece of createReadStream(path, { end: size - 1 })) sum.update(piece as Buffer)
  return sum.digest('hex').slice(0, 16)
}

/** What a page's Note says: the front matter lines of its own properties (`propertyLines`), and its text. */
export interface NoteContent {
  properties: string
  body: string
}

/**
 * A page's Note text: its content under front matter with the page's id (`notion-id`), the hash of the result
 * (`notion-hash`), and what the page said in Notion (`notion-source`, see `pageSource`).
 */
export function stampNote(id: string, { properties, body }: NoteContent, source: string): string {
  const note = (stamps: string) => `---\nnotion-id: ${id}\n${stamps}${properties}---\n${body}`
  return note(`notion-hash: ${noteHash(note(''))}\nnotion-source: ${source}\n`)
}

/**
 * A database row's properties as front matter lines. One with the name of a line `stampNote` writes gets a number, so
 * the import's own are always there once.
 */
export function propertyLines(properties: readonly (readonly [key: string, value: string])[]): string {
  const taken = new Set(['notion-id', 'notion-hash', 'notion-source'])
  return properties.map(([key, value]) => `${yamlText(freeName(key, '', taken), /^[\p{L}\p{N}][^:"]*$/u)}: ${yamlText(value, /^[\p{L}\p{N}]/u)}\n`).join('')
}

/** `text` as YAML: as it is when it is `plain` and has nothing YAML reads as its own, else in quotes. */
function yamlText(text: string, plain: RegExp): string {
  const line = text.replace(/[\p{Cc}\u2028\u2029]/gu, ' ').trim()
  return plain.test(line) && !/:(?:\s|$)|\s#/.test(line) ? line : `"${line.replace(/[\\"]/g, '\\$&')}"`
}

/** The Note's bytes with `notion-hash`, and `notion-source` if given, set and nothing else changed, whatever its line endings and encoding. */
export function restamp(note: Buffer, hash: string, source?: string): Buffer {
  // As latin1 every byte is one character, so all of them come back out as they were.
  let text = note.toString('latin1')
  for (const [key, value] of [['notion-source', source], ['notion-hash', hash]]) {
    if (value === undefined) continue
    const line = new RegExp(`^(---\\r?\\n(?:(?!---)[^\\n]*\\n)*?)${key}:[^\\r\\n]*`)
    text = line.test(text) ? text.replace(line, `$1${key}: ${value}`) : text.replace(/^---(\r?\n)/, `---$1${key}: ${value}$1`)
  }
  return Buffer.from(text, 'latin1')
}

/**
 * What to write when the app rewrites links in a Note, from `before` to `after`: an imported Note the DM did not edit
 * still counts as such.
 */
export function relinked(before: Buffer, after: Buffer): Buffer {
  const hash = /^---\r?\n(?:(?!---)[^\n]*\n)*?notion-hash: *([0-9a-f]{32})/.exec(before.toString('latin1'))?.[1]
  return hash && hash === noteHash(before.toString('utf8')) ? restamp(after, noteHash(after.toString('utf8'))) : after
}

/** A stamped Note's text without `notion-id`, `notion-hash` and `notion-source`: a Note no import touches again. */
export function unstamp(note: string): string {
  return note.replace(/^---\n((?:(?!---).*\n)*?)---\n/, (_all, properties: string) => {
    const rest = properties.replace(/^notion-(?:id|hash|source):.*\n/gm, '')
    return rest && `---\n${rest}---\n`
  })
}
