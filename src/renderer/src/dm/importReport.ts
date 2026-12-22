// What the Library drawer says after an import (ADR-0020, ADR-0028): one summary line over every file, and the
// spells skipped for having no area, listed apart so a bulk import's hundreds of them do not bury the rest. Pure.
import { NO_AREA, type FileImportReport, type ImportReport } from '../../../core/converters/converter'

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** A spell skipped because neither its fields nor its text give it an area. */
export const isNoArea = (skip: ImportReport['skipped'][number]) => skip.kind === 'spell' && skip.reason === NO_AREA

/** What came in, such as "3 Stat Blocks and 2 Spells", "2 Spells" or "0 Stat Blocks". */
export function addedLine(added: ImportReport['added']): string {
  const spells = added.filter((a) => a.kind === 'spell').length
  const statBlocks = added.length - spells
  if (!spells) return plural(statBlocks, 'Stat Block')
  return statBlocks ? `${plural(statBlocks, 'Stat Block')} and ${plural(spells, 'Spell')}` : plural(spells, 'Spell')
}

/** The summary line of an import, and the names of the spells skipped for having no area, A-Z. */
export function importSummary(files: FileImportReport[]): { line: string; noArea: string[] } {
  const reports = files.flatMap((f) => (f.ok ? [f.report] : []))
  const skipped = reports.flatMap((r) => r.skipped)
  const already = skipped.filter((s) => s.duplicate).length
  const sourcesAdded = skipped.filter((s) => s.duplicate === 'sourceAdded').length
  const noArea = skipped.filter(isNoArea).map((s) => s.label)
  const otherSkips = skipped.length - already - noArea.length
  const failed = files.length - reports.length
  const line = [
    `Imported ${addedLine(reports.flatMap((r) => r.added))}${files.length > 1 ? ` from ${plural(files.length, 'file')}` : ''}`,
    failed ? `${plural(failed, 'file')} not imported` : '',
    otherSkips ? `skipped ${otherSkips}` : '',
    already ? `${already} already in the Library${sourcesAdded ? ` (${plural(sourcesAdded, 'source')} added)` : ''}` : '',
    noArea.length ? `${noArea.length} skipped: no area` : '',
  ]
    .filter(Boolean)
    .join(', ')
  return { line, noArea: noArea.sort((a, b) => a.localeCompare(b)) }
}
