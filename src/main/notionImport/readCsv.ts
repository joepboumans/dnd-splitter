/** The rows of a CSV as Notion writes it: a byte order mark first, cells quoted when they hold a comma, a quote or a line break. */
export function readCsv(csv: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let at = csv.startsWith('\uFEFF') ? 1 : 0
  while (at < csv.length) {
    let cell = ''
    if (csv[at] === '"') {
      let end: number
      do {
        end = csv.indexOf('"', at + 1)
        if (end < 0) end = csv.length
        cell += csv.slice(at + 1, end)
        at = end + 1
        // Two quotes are one quote of the cell's own.
        if (csv[at] === '"') cell += '"'
      } while (csv[at] === '"')
    }
    const plain = /[^,\r\n]*/y
    plain.lastIndex = at
    cell += plain.exec(csv)?.[0] ?? ''
    at = Math.max(at, plain.lastIndex)
    row.push(cell)
    if (csv[at] === ',') {
      at++
      if (at < csv.length) continue
      row.push('')
    }
    at += csv.startsWith('\r\n', at) ? 2 : 1
    rows.push(row)
    row = []
  }
  return rows
}
