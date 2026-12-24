import { readCsv } from './readCsv'

/** A page in a database's folder: one of its rows. */
export interface RowPage {
  id: string
  /** Its title as far as its file's name tells it. */
  title: string
  markdown: string
}

export interface DatabaseRow {
  cells: string[]
  /** The id of the row's page, when the export has it. */
  page?: string
}

export interface Database {
  columns: string[]
  /** The column that holds each row's name. */
  nameColumn: number
  rows: DatabaseRow[]
  /** Each row page by id: the properties Notion wrote as lines under its heading, and its text without them. */
  pages: Map<string, { properties: [key: string, value: string][]; markdown: string }>
}

/**
 * A database from its table (`csv`) and the pages in its folder. The table's rows carry no page ids, so a row finds its
 * page by name, and rows of one name are told apart by their other properties.
 */
export function readDatabase(csv: string, rowPages: RowPage[]): Database {
  const [header = [], ...lines] = readCsv(csv)
  const columns = header.map((c) => oneLine(c))
  const rows: DatabaseRow[] = lines.map((cells) => ({ cells: columns.map((_, c) => cells[c] ?? '') }))
  const pages = [...rowPages].sort((a, b) => (a.id < b.id ? -1 : 1)).map((page) => ({ ...page, title: HEADING.exec(page.markdown)?.[1] ?? page.title }))

  const titles = new Set(pages.map((p) => nameKey(p.title)))
  const named = columns.map((_, c) => rows.filter((r) => titles.has(nameKey(r.cells[c]))).length)
  const nameColumn = Math.max(0, named.indexOf(Math.max(...named)))
  /** The columns that can be a property, longest first: one's name may start with another's. */
  const keys = columns.map((key, column) => ({ key, column })).filter(({ key, column }) => key && column !== nameColumn).sort((a, b) => b.key.length - a.key.length)

  const pageRows = matchRows(
    rows,
    pages.map((p) => {
      const found = new Map(readProperties(p.markdown, keys).properties)
      return { id: p.id, name: nameKey(p.title), values: columns.map((key, c) => (c === nameColumn ? p.title : (found.get(key) ?? ''))) }
    }),
    nameColumn,
  )
  return { columns, nameColumn, rows, pages: new Map(pages.map((p) => [p.id, readProperties(p.markdown, keys, pageRows.get(p.id))])) }
}

const HEADING = /^\s*# (.*)/

/** A value on one line, as a table's cell and a property are. */
export const oneLine = (text: string) => text.replace(/\s*[\r\n]\s*/g, ' ').trim()

/** Names that count as the same: the table and the page may differ in spaces and marks. */
const nameKey = (title: string) => title.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || title.trim() || 'untitled'

/** Values that count as the same: a link's address is relative to its file, so only the id in it counts. */
const valueKey = (value: string) =>
  oneLine(value)
    .replace(/\S+/g, (word) => /[0-9a-f]{32}/.exec(word)?.[0] ?? word)
    .replace(/\s+/g, ' ')

function groupBy<K, T>(items: readonly T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>()
  for (const item of items) {
    const group = groups.get(key(item))
    if (group) group.push(item)
    else groups.set(key(item), [item])
  }
  return groups
}

/** Gives each page the row it is, by id, and each of those rows its page. */
function matchRows(rows: DatabaseRow[], pages: { id: string; name: string; values: string[] }[], nameColumn: number): Map<string, DatabaseRow> {
  const matched = new Map<string, DatabaseRow>()
  const match = (page: { id: string }, row: DatabaseRow) => {
    row.page = page.id
    matched.set(page.id, row)
  }
  // Those alike in everything first, so only odd ones are left to compare with each other.
  const alike = groupBy(rows, (r) => r.cells.map(valueKey).join('\n'))
  for (const page of pages) {
    const row = alike.get(page.values.map(valueKey).join('\n'))?.shift()
    if (row) match(page, row)
  }
  const sameName = groupBy(rows.filter((r) => !r.page).map((row) => ({ row, keys: row.cells.map(valueKey) })), ({ row }) => nameKey(row.cells[nameColumn]))
  for (const page of pages) {
    if (matched.has(page.id)) continue
    const values = page.values.map(valueKey)
    const left = sameName.get(page.name) ?? []
    let best = -1
    let bestScore = -1
    left.forEach(({ keys }, i) => {
      const score = keys.filter((key, c) => key === values[c]).length
      if (score > bestScore) [best, bestScore] = [i, score]
    })
    if (best >= 0) match(page, left.splice(best, 1)[0].row)
  }
  return matched
}

/**
 * Takes the `Key: value` lines right under a row page's heading out of its text. Only a column of the database counts as
 * a key, once, and only where the page's own `row` has a value, as Notion leaves empty properties out: any other line is
 * the page's own text, which starts there.
 */
function readProperties(markdown: string, keys: { key: string; column: number }[], row?: DatabaseRow): { properties: [string, string][]; markdown: string } {
  const page = markdown.replaceAll('\r\n', '\n')
  const heading = /^\s*# .*/.exec(page)?.[0] ?? ''
  const left = keys.filter(({ column }) => !row || row.cells[column].trim())
  const properties: [string, string][] = []
  let at = heading.length + /^\s*/.exec(page.slice(heading.length))![0].length
  for (;;) {
    const found = left.findIndex(({ key }) => page.startsWith(`${key}: `, at))
    if (found < 0) break
    const { key, column } = left[found]
    const start = at + key.length + 2
    const lineEnd = page.indexOf('\n', start)
    // A value may have several lines; the table tells where it ends.
    const whole = row?.cells[column].replaceAll('\r\n', '\n').trim()
    const isWhole = !!whole && page.startsWith(whole, start) && /^[ \t]*(?:\n|$)/.test(page.slice(start + whole.length, start + whole.length + 100))
    const end = isWhole ? start + whole.length : lineEnd < 0 ? page.length : lineEnd
    const value = page.slice(start, end).trim()
    if (!value) break
    properties.push([key, value])
    left.splice(found, 1)
    const next = page.indexOf('\n', end)
    at = next < 0 ? page.length : next + 1
  }
  if (!properties.length) return { properties, markdown }
  const own = page.slice(at).replace(/^\s*\n/, '')
  return { properties, markdown: [heading.trim(), own].filter(Boolean).join('\n\n') }
}
