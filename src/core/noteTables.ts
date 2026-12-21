/**
 * Markdown (GFM) tables in a Note as rows of cells, and the edits the Note view makes to them (#311). Every edit is a
 * change to one table's text: the rest of the file stays as it is. A table whose columns were padded to line up is
 * padded again after an edit; one typed without padding keeps its own spacing where it can.
 */

/** One cell: its text with `\|` read as `|`, and where that text sits in the file. */
export interface TableCell {
  text: string
  from: number
  to: number
}

export interface NoteTable {
  /** The header row first, then the body rows; rows may have fewer cells than the header. */
  rows: TableCell[][]
  /** Each column's delimiter cell as written, such as `---` or `:-:`. */
  align: string[]
  /** Whether the columns' pipes line up, so edits pad it again. */
  padded: boolean
  from: number
  to: number
}

/** A change to the file: put `insert` in place of `from` to `to`. */
export interface TableChange {
  from: number
  to: number
  insert: string
}

export type TableEdit = 'rowAbove' | 'rowBelow' | 'deleteRow' | 'colLeft' | 'colRight' | 'deleteCol'

/** What the Table button and `/table` insert: three columns, a header and two rows. */
export const NEW_TABLE = '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |'

const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

/** A line's cells as raw text with offsets into the line, split on pipes not escaped with `\`; outer pipes optional. */
function splitRow(line: string): { raw: string; start: number }[] {
  const pipes: number[] = []
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') i++
    else if (line[i] === '|') pipes.push(i)
  }
  const first = line.search(/\S/)
  const last = line.trimEnd().length - 1
  const bounds = [pipes[0] === first ? first : -1, ...pipes.filter((p) => p !== first && p !== last), pipes.at(-1) === last && last !== first ? last : line.length]
  return bounds.slice(1).map((end, i) => ({ raw: line.slice(bounds[i] + 1, end), start: bounds[i] + 1 }))
}

interface Line {
  text: string
  from: number
}

function linesFrom(doc: string, at: number): Line[] {
  const out: Line[] = []
  for (let from = at; from <= doc.length; ) {
    const end = doc.indexOf('\n', from)
    const to = end < 0 ? doc.length : end
    out.push({ text: doc.slice(from, to), from })
    if (end < 0) break
    from = end + 1
  }
  return out
}

/** How many lines from `i` make a table: 0 when line `i` is not a table's header. */
function tableLength(lines: Line[], i: number): number {
  const [head, delim] = [lines[i]?.text, lines[i + 1]?.text]
  if (!head?.includes('|') || !delim || !DELIMITER.test(delim) || splitRow(head).length !== splitRow(delim).length) return 0
  let n = 2
  while (lines[i + n]?.text.includes('|') && lines[i + n].text.trim()) n++
  return n
}

/** Every table in a Note, outside code blocks. */
export function findTables(doc: string): { from: number; to: number }[] {
  const lines = linesFrom(doc, 0)
  const out: { from: number; to: number }[] = []
  let fence = false
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i].text)) fence = !fence
    const n = fence ? 0 : tableLength(lines, i)
    if (!n) continue
    out.push({ from: lines[i].from, to: lines[i + n - 1].from + lines[i + n - 1].text.length })
    i += n - 1
  }
  return out
}

/** The table starting at `at` in `doc`, or null when none starts there. */
export function readTable(doc: string, at: number): NoteTable | null {
  const all = linesFrom(doc, at)
  const n = tableLength(all, 0)
  if (!n) return null
  const lines = all.slice(0, n)
  const cells = (l: Line): TableCell[] =>
    splitRow(l.text).map(({ raw, start }) => {
      const lead = raw.length - raw.trimStart().length
      const text = raw.trim()
      const from = l.from + start + (text ? lead : Math.min(1, raw.length))
      return { text: text.replace(/\\\|/g, '|'), from, to: from + text.length }
    })
  const pipesAt = (l: Line) => splitRow(l.text).map((c) => `${c.start}+${c.raw.length}`).join()
  const padded = lines.every((l) => pipesAt(l) === pipesAt(lines[0]) && splitRow(l.text).every((c) => /^ .* $/.test(c.raw)))
  const last = lines[n - 1]
  return {
    rows: [lines[0], ...lines.slice(2)].map(cells),
    align: splitRow(lines[1].text).map((c) => c.raw.trim()),
    padded,
    from: at,
    to: last.from + last.text.length,
  }
}

const escape = (s: string) => s.replace(/\|/g, '\\|')

/** The table's text from cell values; padded so the pipes line up, or one space each side. */
function write(rows: string[][], align: string[], padded: boolean): string {
  const width = align.map((_, c) => (padded ? Math.max(3, ...rows.map((r) => escape(r[c] ?? '').length)) : 0))
  const line = (cells: string[]) => `| ${align.map((_, c) => cells[c].padEnd(width[c])).join(' | ')} |`
  // Padded, the dashes fill the column; the colons stay.
  const delim = align.map((a, c) => (padded ? a.replace(/-+/, '-'.repeat(width[c] - a.replace(/-+/, '').length)) : a))
  return [line(rows[0].map(escape)), line(delim), ...rows.slice(1).map((r) => line(align.map((_, c) => escape(r[c] ?? ''))))].join('\n')
}

/** The change from the table's old text to `text`, trimmed to the part that differs. */
function change(doc: string, t: { from: number; to: number }, text: string): TableChange {
  const old = doc.slice(t.from, t.to)
  let s = 0
  while (s < old.length && s < text.length && old[s] === text[s]) s++
  let e = 0
  while (e < old.length - s && e < text.length - s && old[old.length - 1 - e] === text[text.length - 1 - e]) e++
  return { from: t.from + s, to: t.to - e, insert: text.slice(s, text.length - e) }
}

const valuesOf = (t: NoteTable) => t.rows.map((r) => t.align.map((_, c) => r[c]?.text ?? ''))

/** Puts `value` in the cell at `row` (0 is the header) and `col` of the table starting at `at`. */
export function setCell(doc: string, at: number, row: number, col: number, value: string): TableChange {
  const t = readTable(doc, at)!
  const cell = t.rows[row][col]
  if (cell && !t.padded) return change(doc, cell, escape(value))
  const rows = valuesOf(t)
  rows[row][col] = value
  if (t.padded) return change(doc, t, write(rows, t.align, true))
  // A row lacking the cell: only that row is written out again.
  const text = write(rows, t.align, false).split('\n')[row ? row + 1 : 0]
  const line = linesFrom(doc, at)[row ? row + 1 : 0]
  return change(doc, { from: line.from, to: line.from + line.text.length }, text)
}

/** Adds or deletes a row or column next to the cell at `row`, `col`; null when it would take the header or last column. */
export function editTable(doc: string, at: number, edit: TableEdit, row: number, col: number): TableChange | null {
  const t = readTable(doc, at)!
  const rows = valuesOf(t)
  const align = [...t.align]
  const blank = () => align.map(() => '')
  if (edit === 'rowAbove') rows.splice(Math.max(1, row), 0, blank())
  if (edit === 'rowBelow') rows.splice(row + 1, 0, blank())
  if (edit === 'deleteRow') {
    if (row === 0) return null
    rows.splice(row, 1)
  }
  if (edit === 'colLeft' || edit === 'colRight') {
    const c = col + (edit === 'colRight' ? 1 : 0)
    rows.forEach((r) => r.splice(c, 0, ''))
    align.splice(c, 0, '---')
  }
  if (edit === 'deleteCol') {
    if (align.length === 1) return null
    rows.forEach((r) => r.splice(col, 1))
    align.splice(col, 1)
  }
  if (t.padded || edit.startsWith('col') || edit === 'deleteCol') return change(doc, t, write(rows, align, t.padded))
  // A row added or taken away in a table without padding: the other rows stay as typed.
  const lines = linesFrom(doc, at)
  if (edit === 'deleteRow') {
    const l = lines[row + 1]
    return { from: lines[row].from + lines[row].text.length, to: l.from + l.text.length, insert: '' }
  }
  const at2 = edit === 'rowAbove' ? Math.max(1, row) : row + 1
  const after = lines[at2] // the line the new row goes after: the delimiter row when it is the first body row
  return { from: after.from + after.text.length, to: after.from + after.text.length, insert: `\n${write([blank(), blank()], align, false).split('\n')[2]}` }
}
