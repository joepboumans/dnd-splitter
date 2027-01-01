// What the Vault says after an import (ADR-0020, ADR-0028, ADR-0041): one summary line over every file. Pure.
import type { FileImportReport, ImportReport } from '../../../core/converters/converter'

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** What came in, such as "3 Stat Blocks and 2 Spells", "2 Spells" or "0 Stat Blocks". */
export function addedLine(added: ImportReport['added']): string {
  const spells = added.filter((a) => a.kind === 'spell').length
  const statBlocks = added.length - spells
  if (!spells) return plural(statBlocks, 'Stat Block')
  return statBlocks ? `${plural(statBlocks, 'Stat Block')} and ${plural(spells, 'Spell')}` : plural(spells, 'Spell')
}

const filledInLine = (report: Pick<ImportReport, 'skipped'>) => {
  const count = report.skipped.filter((s) => s.duplicate === 'filledIn').length
  return count ? `${plural(count, 'Spell')} filled in` : ''
}

/** What one file did, such as "2 Spells added, 1 Spell filled in". */
export const fileLine = (report: ImportReport): string => [`${addedLine(report.added)} added`, filledInLine(report)].filter(Boolean).join(', ')

/** The summary line of an import: what was added, filled in, left out and already there. */
export function importSummary(files: FileImportReport[]): string {
  const reports = files.flatMap((f) => (f.ok ? [f.report] : []))
  const skipped = reports.flatMap((r) => r.skipped)
  const already = skipped.filter((s) => s.duplicate && s.duplicate !== 'filledIn').length
  const sourcesAdded = skipped.filter((s) => s.duplicate === 'sourceAdded').length
  const otherSkips = skipped.filter((s) => !s.duplicate).length
  const failed = files.length - reports.length
  return [
    `Imported ${addedLine(reports.flatMap((r) => r.added))}${files.length > 1 ? ` from ${plural(files.length, 'file')}` : ''}`,
    failed ? `${plural(failed, 'file')} not imported` : '',
    filledInLine({ skipped }),
    otherSkips ? `skipped ${otherSkips}` : '',
    already ? `${already} already in the Library${sourcesAdded ? ` (${plural(sourcesAdded, 'source')} added)` : ''}` : '',
  ]
    .filter(Boolean)
    .join(', ')
}
