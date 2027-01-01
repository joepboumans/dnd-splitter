import { describe, expect, it } from 'vitest'
import type { FileImportReport, ImportReport } from '../../../core/converters/converter'
import { addedLine, fileLine, importSummary } from './importReport'

const report = (added: ImportReport['added'], skipped: ImportReport['skipped']): ImportReport => ({ added, skipped })

describe('the import report (ADR-0020, ADR-0028)', () => {
  const files: FileImportReport[] = [
    {
      name: 'spells-xphb.json',
      ok: true,
      report: report(
        [
          { index: 0, label: 'Fireball', kind: 'spell', id: 'fireball', name: 'Fireball', notes: [] },
          { index: 3, label: 'Cone of Cold', kind: 'spell', id: 'cone-of-cold', name: 'Cone of Cold', notes: [] },
        ],
        [
          { index: 1, label: 'Shield', kind: 'spell', reason: 'Filled in: level, range', duplicate: 'filledIn' },
          { index: 2, label: 'Bless', kind: 'spell', reason: 'Filled in: save', duplicate: 'filledIn' },
          { index: 4, label: 'Burning Hands', kind: 'spell', reason: 'Already in the Library', duplicate: 'already' },
        ],
      ),
    },
    {
      name: 'bestiary.json',
      ok: true,
      report: report([{ index: 0, label: 'Goblin', id: 'goblin', name: 'Goblin', notes: [] }], [{ index: 1, label: 'Ghost', reason: 'Has no usable AC' }]),
    },
  ]

  it('sums up Stat Blocks and Spells added, Spells filled in, other skips and duplicates', () => {
    expect(importSummary(files)).toBe('Imported 1 Stat Block and 2 Spells from 2 files, 2 Spells filled in, skipped 1, 1 already in the Library')
  })

  it('says of a file that only fills in what it did (#488)', () => {
    const one = (skipped: ImportReport['skipped']): FileImportReport[] => [{ name: 'spells.json', ok: true, report: report([], skipped) }]
    expect(importSummary(one([{ index: 0, label: 'Shield', kind: 'spell', reason: 'Filled in: level', duplicate: 'filledIn' }]))).toBe('Imported 0 Stat Blocks, 1 Spell filled in')
    expect(importSummary(one([{ index: 0, label: 'Goblin', reason: 'Already in the Library, source added', duplicate: 'sourceAdded' }]))).toBe('Imported 0 Stat Blocks, 1 already in the Library (1 source added)')
  })

  it('says of each file what it added and filled in (#488)', () => {
    expect(files.map((f) => f.ok && fileLine(f.report))).toEqual(['2 Spells added, 2 Spells filled in', '1 Stat Block added'])
  })

  it('names only what came in', () => {
    expect(addedLine([{ index: 0, label: 'Fireball', kind: 'spell', id: 'f', name: 'Fireball', notes: [] }])).toBe('1 Spell')
    expect(addedLine([])).toBe('0 Stat Blocks')
  })
})
