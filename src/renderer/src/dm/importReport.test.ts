import { describe, expect, it } from 'vitest'
import type { FileImportReport, ImportReport } from '../../../core/converters/converter'
import { addedLine, importSummary } from './importReport'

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
          { index: 1, label: 'Shield', kind: 'spell', reason: 'No area' },
          { index: 2, label: 'Bless', kind: 'spell', reason: 'No area' },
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

  it('sums up Stat Blocks and Spells added, other skips, duplicates and spells skipped for having no area', () => {
    expect(importSummary(files)).toEqual({
      line: 'Imported 1 Stat Block and 2 Spells from 2 files, skipped 1, 1 already in the Library, 2 skipped: no area',
      noArea: ['Bless', 'Shield'],
    })
  })

  it('names only what came in', () => {
    expect(addedLine([{ index: 0, label: 'Fireball', kind: 'spell', id: 'f', name: 'Fireball', notes: [] }])).toBe('1 Spell')
    expect(addedLine([])).toBe('0 Stat Blocks')
  })
})
