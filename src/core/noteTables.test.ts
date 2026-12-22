import { describe, expect, it } from 'vitest'
import { editTable, findTables, NEW_TABLE, readTable, setCell, type TableChange } from './noteTables'

const apply = (doc: string, c: TableChange | null) => doc.slice(0, c!.from) + c!.insert + doc.slice(c!.to)
const values = (doc: string, at = 0) => readTable(doc, at)!.rows.map((r) => r.map((c) => c.text))

describe('finding tables in a Note', () => {
  it('finds a header, a delimiter row and the rows up to a blank line, skipping code blocks and lone pipes', () => {
    const doc = 'Loot\n\n| Item | Value |\n| --- | ---: |\n| Rope | 1 gp |\n\nand/or | x\n```\n| a |\n| - |\n```\nEnd'
    const from = doc.indexOf('| Item')
    expect(findTables(doc)).toEqual([{ from, to: doc.indexOf('\n\nand') }])
  })

  it('needs as many delimiter cells as header cells', () => {
    expect(findTables('| a | b |\n| --- |\n| c | d |')).toEqual([])
  })
})

describe('the Markdown table and its cells', () => {
  it('reads cells with escaped pipes, alignment and uneven rows, header first', () => {
    const doc = '| Name | Note |\n|:---|:---:|\n| Bob | a \\| b |\n| Alice |'
    const t = readTable(doc, 0)!
    expect(values(doc)).toEqual([['Name', 'Note'], ['Bob', 'a | b'], ['Alice']])
    expect(t.align).toEqual([':---', ':---:'])
    expect(t.to).toBe(doc.length)
    // Each cell knows where its text is in the file.
    expect(doc.slice(t.rows[1][1].from, t.rows[1][1].to)).toBe('a \\| b')
  })

  it('reads tables without outer pipes', () => {
    expect(values('a | b\n--|--\nc | d')).toEqual([['a', 'b'], ['c', 'd']])
  })

  it('round-trips: writing back a cell unchanged leaves the file unchanged', () => {
    const doc = '| Name | Note |\n|:---|:---:|\n| Bob | a \\| b |\n| Alice |'
    expect(apply(doc, setCell(doc, 0, 1, 1, 'a | b'))).toBe(doc)
  })
})

describe('typing into a cell', () => {
  it('changes only that cell in a table typed without padding, escaping pipes', () => {
    const doc = '|a|b|\n|-|-|\n|c|d|'
    expect(apply(doc, setCell(doc, 0, 1, 0, 'x|y'))).toBe('|a|b|\n|-|-|\n|x\\|y|d|')
    expect(apply('| a |  |\n| - | - |', setCell('| a |  |\n| - | - |', 0, 0, 1, 'b'))).toBe('| a | b |\n| - | - |')
  })

  it('re-pads the whole table when its columns were padded', () => {
    const doc = '| Item | Value |\n| ---- | ----- |\n| Rope | 1 gp  |'
    expect(apply(doc, setCell(doc, 0, 1, 0, 'Lantern'))).toBe('| Item    | Value |\n| ------- | ----- |\n| Lantern | 1 gp  |')
  })

  it('fills a cell an uneven row lacks', () => {
    const doc = '| a | b |\n| - | - |\n| c |'
    expect(apply(doc, setCell(doc, 0, 1, 1, 'd'))).toBe('| a | b |\n| - | - |\n| c | d |')
  })

  it('changes only its own table: text around it and other tables stay as they are', () => {
    const other = '| x | y |\n| - | - |\n| 1 | 2 |'
    const doc = `Intro\n\n${other}\n\nMiddle\n\n| Item | Value |\n| ---- | ----- |\n| Rope | 1 gp  |\n\nEnd`
    const at = doc.indexOf('| Item')
    const out = apply(doc, setCell(doc, at, 1, 1, '25 gp'))
    expect(out).toBe(`Intro\n\n${other}\n\nMiddle\n\n| Item | Value |\n| ---- | ----- |\n| Rope | 25 gp |\n\nEnd`)
  })
})

describe('rows and columns', () => {
  const doc = '| a | b |\n| :- | -: |\n| c | d |'

  it('inserts a row above or below, never above the header', () => {
    expect(apply(doc, editTable(doc, 0, 'rowBelow', 1, 0))).toBe('| a | b |\n| :- | -: |\n| c | d |\n|  |  |')
    expect(apply(doc, editTable(doc, 0, 'rowAbove', 1, 0))).toBe('| a | b |\n| :- | -: |\n|  |  |\n| c | d |')
    expect(apply(doc, editTable(doc, 0, 'rowAbove', 0, 0))).toBe('| a | b |\n| :- | -: |\n|  |  |\n| c | d |')
  })

  it('deletes a row but not the header', () => {
    expect(apply(doc, editTable(doc, 0, 'deleteRow', 1, 0))).toBe('| a | b |\n| :- | -: |')
    expect(editTable(doc, 0, 'deleteRow', 0, 0)).toBeNull()
  })

  it('inserts a column left or right, keeping the other columns’ alignment', () => {
    expect(apply(doc, editTable(doc, 0, 'colRight', 1, 0))).toBe('| a |  | b |\n| :- | --- | -: |\n| c |  | d |')
    expect(apply(doc, editTable(doc, 0, 'colLeft', 1, 0))).toBe('|  | a | b |\n| --- | :- | -: |\n|  | c | d |')
  })

  it('deletes a column, but not the last one', () => {
    expect(apply(doc, editTable(doc, 0, 'deleteCol', 1, 0))).toBe('| b |\n| -: |\n| d |')
    expect(editTable('| a |\n| - |', 0, 'deleteCol', 0, 0)).toBeNull()
  })

  it('re-pads a padded table after a column is added', () => {
    const padded = '| Item | Value |\n| ---- | ----- |\n| Rope | 1 gp  |'
    expect(apply(padded, editTable(padded, 0, 'colRight', 0, 1))).toBe('| Item | Value |     |\n| ---- | ----- | --- |\n| Rope | 1 gp  |     |')
  })

  it('leaves text after the table alone', () => {
    const d = `${doc}\n\nAfter`
    expect(apply(d, editTable(d, 0, 'rowBelow', 1, 0))).toBe('| a | b |\n| :- | -: |\n| c | d |\n|  |  |\n\nAfter')
  })
})

describe('a new table', () => {
  it('is three columns with headers and two rows, readable as a table', () => {
    expect(values(NEW_TABLE)).toEqual([['Column 1', 'Column 2', 'Column 3'], ['', '', ''], ['', '', '']])
  })
})
