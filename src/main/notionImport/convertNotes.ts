import { posix } from 'node:path'
import { strFromU8 } from 'fflate'
import { convertPage, convertValue } from './convertPage'
import type { LinkTargets } from './linkTargets'
import { cleanName, decodeLetters, splitId } from './names'
import type { PlannedNote } from './planNotes'
import { oneLine, readDatabase, type Database } from './readDatabase'
import type { ExportEntry } from './readExport'
import { propertyLines, type NoteContent } from './stamp'

/**
 * Converts any one of `notes`, with the others there to look things up in: a page to its text, a database to its table,
 * a database's row to its text and properties. Each database is read once, when it or a row of it is first asked for.
 */
export function noteConverter(notes: readonly PlannedNote[]): (note: PlannedNote, targets: LinkTargets) => NoteContent {
  const pageText = (note: PlannedNote) => (note.entry === note.table ? undefined : strFromU8(note.entry.bytes))
  const rowPages = new Map<string, PlannedNote[]>()
  const tables = new Map<string, ExportEntry>()
  for (const note of notes) {
    if (note.table) {
      tables.set(note.id, note.table)
      rowPages.set(note.id, [])
    }
  }
  for (const note of notes) if (note.database && note.entry !== note.table) rowPages.get(note.database)?.push(note)

  const databases = new Map<string, Database>()
  const databaseOf = (id: string) => {
    const read = () => readDatabase(strFromU8(tables.get(id)!.bytes), rowPages.get(id)!.map((n) => ({ id: n.id, title: exportTitle(n.entry.path), markdown: pageText(n)! })))
    const database = databases.get(id) ?? read()
    databases.set(id, database)
    return database
  }

  return (note, targets) => {
    const { id, entry, table } = note
    const row = note.database === undefined ? undefined : databaseOf(note.database).pages.get(id)
    let body = convertPage(row?.markdown ?? pageText(note) ?? `# ${exportTitle(entry.path)}`, entry.path, targets)
    if (table) body = [body.trimEnd(), tableText(databaseOf(id), posix.dirname(table.path), targets)].filter(Boolean).join('\n\n') + '\n'
    const properties = (row?.properties ?? []).map(([key, value]) => [key, convertValue(oneLine(value), posix.dirname(entry.path), targets)] as const)
    return { properties: propertyLines(properties), body }
  }
}

const exportTitle = (path: string) => decodeLetters(splitId(posix.basename(path).replace(/(?:\.md|(?:_all)?\.csv)$/, '')).title) || 'Untitled'

/** A database as a Markdown table, each name a link to its row's Note; '' without columns. */
function tableText({ columns, nameColumn, rows }: Database, folder: string, targets: LinkTargets): string {
  if (!columns.length) return ''
  const line = (cells: string[]) => `| ${cells.map(escapeCell).join(' | ')} |`
  const cell = (value: string) => convertValue(oneLine(value), folder, targets)
  return [
    line(columns),
    line(columns.map(() => '---')),
    ...rows.map(({ cells, page }) => {
      const note = page && targets.note(page)
      return line(cells.map((value, c) => (note && c === nameColumn ? nameLink(note, oneLine(value)) : cell(value))))
    }),
  ].join('\n')
}

/** The link in the name column: it shows the row's name, also when the Note's is another or needs its folder. */
const nameLink = (note: string, name: string) => `[[${note}${name && cleanName(name) !== note ? `|${name.replaceAll('[', '(').replaceAll(']', ')')}` : ''}]]`

/** A `|` as `\|`; backslashes right before one doubled, so they don't take its escape away. */
const escapeCell = (text: string) => text.replace(/(\\*)\|/g, '$1$1\\|')
