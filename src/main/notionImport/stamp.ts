import { createHash } from 'node:crypto'

/**
 * Tells whether a Note is still as the import wrote it: a hash of its whole text, front matter included, except the
 * `notion-hash` line itself. Line endings don't count.
 */
export function noteHash(note: string): string {
  const text = note.replaceAll('\r\n', '\n').replace(/^(---\n(?:(?!---).*\n)*?)notion-hash:.*\n/, '$1')
  return createHash('sha256').update(text).digest('hex').slice(0, 32)
}

/**
 * A page's Note text: `body` under front matter with the page's id (`notion-id`), the hash of the result (`notion-hash`)
 * and a database row's `properties`. A property of the DM's with one of those two names gets a number, so the import's
 * own are always there once.
 */
export function stampNote(id: string, body: string, properties: readonly (readonly [key: string, value: string])[] = []): string {
  const taken = new Set(['notion-id', 'notion-hash'])
  const lines = properties.map(([key, value]) => {
    let free = key
    for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${key} (${n})`
    taken.add(free.toLowerCase())
    return `${yamlText(free, /^[\p{L}\p{N}][^:"]*$/u)}: ${yamlText(value, /^[\p{L}\p{N}].*$/u)}\n`
  })
  const note = (hash: string) => `---\nnotion-id: ${id}\nnotion-hash: ${hash}\n${lines.join('')}---\n${body}`
  return note(noteHash(note('')))
}

/** `text` as YAML: as it is when it is `plain` and has nothing YAML reads as its own, else in quotes. */
function yamlText(text: string, plain: RegExp): string {
  const line = text.replace(/[\p{Cc}\u2028\u2029]/gu, ' ').trim()
  return plain.test(line) && !/:(?:\s|$)|\s#/.test(line) ? line : `"${line.replace(/[\\"]/g, '\\$&')}"`
}
