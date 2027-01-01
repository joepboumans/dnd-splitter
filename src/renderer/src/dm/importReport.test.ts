import { describe, expect, it } from 'vitest'
import type { FileImportReport, ImportReport } from '../../../core/converters/converter'
import { addedLine, fileLine, importSummary, notAdded } from './importReport'

const report = (did: Partial<ImportReport>): ImportReport => ({ added: [], filledIn: [], skipped: [], ...did })

describe('the import report (ADR-0020, ADR-0028)', () => {
  const files: FileImportReport[] = [
    {
      name: 'spells-xphb.json',
      ok: true,
      report: report({
        added: [
          { index: 0, label: 'Fireball', kind: 'spell', id: 'fireball', name: 'Fireball', notes: [] },
          { index: 3, label: 'Cone of Cold', kind: 'spell', id: 'cone-of-cold', name: 'Cone of Cold', notes: [] },
        ],
        filledIn: [
          { index: 1, label: 'Shield', id: 'shield', filled: ['level', 'range'] },
          { index: 5, label: 'Bless', id: 'bless', filled: ['castingTime'] },
        ],
        skipped: [{ index: 4, label: 'Burning Hands', kind: 'spell', reason: 'Already in the Library', duplicate: 'already' }],
      }),
    },
    {
      name: 'bestiary.json',
      ok: true,
      report: report({ added: [{ index: 0, label: 'Goblin', id: 'goblin', name: 'Goblin', notes: [] }], skipped: [{ index: 1, label: 'Ghost', reason: 'Has no usable AC' }] }),
    },
  ]

  it('sums up Stat Blocks and Spells added, Spells filled in, other skips and duplicates', () => {
    expect(importSummary(files)).toBe('Imported 1 Stat Block and 2 Spells from 2 files, 2 Spells filled in, skipped 1, 1 already in the Library')
  })

  const one = (did: Partial<ImportReport>): FileImportReport & { ok: true } => ({ name: 'spells.json', ok: true, report: report(did) })

  it('says of files that only fill in what they did, and not that nothing came in (#488)', () => {
    const fills = one({ filledIn: [{ index: 0, label: 'Shield', id: 'shield', filled: ['level'] }] })
    expect(importSummary([fills])).toBe('Filled in 1 Spell')
    expect(fileLine(fills.report)).toBe('1 Spell filled in')
    expect(importSummary([fills, fills, { name: 'broken.json', ok: false, error: 'Is not JSON' }])).toBe('Filled in 2 Spells from 3 files, 1 file not imported')
  })

  it('says of a file that only has what was there that nothing came in', () => {
    const there = one({ skipped: [{ index: 0, label: 'Goblin', reason: 'Already in the Library, source added', duplicate: 'sourceAdded' }] })
    expect(importSummary([there])).toBe('Imported 0 Stat Blocks, 1 already in the Library (1 source added)')
    expect(fileLine(there.report)).toBe('0 Stat Blocks added')
  })

  it('lists what it did not add in the order of the file, each with what became of it (#488)', () => {
    expect(notAdded(files[0]!.ok ? files[0]!.report : report({}))).toEqual([
      { index: 1, label: 'Shield', says: 'Filled in: level, range', wrong: false },
      { index: 4, label: 'Burning Hands', says: 'Already in the Library', wrong: false },
      { index: 5, label: 'Bless', says: 'Filled in: casting time', wrong: false },
    ])
    expect(notAdded(files[1]!.ok ? files[1]!.report : report({}))).toEqual([{ index: 1, label: 'Ghost', says: 'Skipped: Has no usable AC', wrong: true }])
  })

  it('says of each file what it added and filled in (#488)', () => {
    expect(files.map((f) => f.ok && fileLine(f.report))).toEqual(['2 Spells added, 2 Spells filled in', '1 Stat Block added'])
  })

  it('names only what came in', () => {
    expect(addedLine([{ index: 0, label: 'Fireball', kind: 'spell', id: 'f', name: 'Fireball', notes: [] }])).toBe('1 Spell')
    expect(addedLine([])).toBe('0 Stat Blocks')
  })
})
