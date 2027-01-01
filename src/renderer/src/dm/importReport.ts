// What the Vault says after an import (ADR-0020, ADR-0028, ADR-0041): one summary line over every file, and a line for each entry. Pure.
import type { FileImportReport, ImportReport } from '../../../core/converters/converter'
import { FILLABLE_NAMES } from '../../../core/spellFill'

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** What came in, such as "3 Stat Blocks and 2 Spells", "2 Spells" or "0 Stat Blocks". */
export function addedLine(added: ImportReport['added']): string {
  const spells = added.filter((a) => a.kind === 'spell').length
  const statBlocks = added.length - spells
  if (!spells) return plural(statBlocks, 'Stat Block')
  return statBlocks ? `${plural(statBlocks, 'Stat Block')} and ${plural(spells, 'Spell')}` : plural(spells, 'Spell')
}

/** What one file did, such as "2 Spells added, 1 Spell filled in". */
export function fileLine({ added, filledIn }: ImportReport): string {
  const filled = filledIn.length ? `${plural(filledIn.length, 'Spell')} filled in` : ''
  return [filled && !added.length ? '' : `${addedLine(added)} added`, filled].filter(Boolean).join(', ')
}

/** The summary line of an import: what was added, filled in, left out and already there. */
export function importSummary(files: FileImportReport[]): string {
  const reports = files.flatMap((f) => (f.ok ? [f.report] : []))
  const [added, filledIn, skipped] = [reports.flatMap((r) => r.added), reports.flatMap((r) => r.filledIn), reports.flatMap((r) => r.skipped)]
  const filled = plural(filledIn.length, 'Spell')
  /** Files that only fill in did that, rather than import nothing. */
  const onlyFilled = filledIn.length > 0 && !added.length
  const already = skipped.filter((s) => s.duplicate).length
  const sourcesAdded = skipped.filter((s) => s.duplicate === 'sourceAdded').length
  const otherSkips = skipped.length - already
  const failed = files.length - reports.length
  return [
    `${onlyFilled ? `Filled in ${filled}` : `Imported ${addedLine(added)}`}${files.length > 1 ? ` from ${plural(files.length, 'file')}` : ''}`,
    failed ? `${plural(failed, 'file')} not imported` : '',
    filledIn.length && !onlyFilled ? `${filled} filled in` : '',
    otherSkips ? `skipped ${otherSkips}` : '',
    already ? `${already} already in the Library${sourcesAdded ? ` (${plural(sourcesAdded, 'source')} added)` : ''}` : '',
  ]
    .filter(Boolean)
    .join(', ')
}

/** The entries of a file that were not added, in its order, each with what became of it; `wrong` when it did not come in at all. */
export function notAdded({ filledIn, skipped }: ImportReport): { index: number; label: string; says: string; wrong: boolean }[] {
  return [
    ...filledIn.map(({ index, label, filled }) => ({ index, label, says: `Filled in: ${filled.map((part) => FILLABLE_NAMES[part]).join(', ')}`, wrong: false })),
    ...skipped.map(({ index, label, reason, duplicate }) => ({ index, label, says: duplicate ? reason : `Skipped: ${reason}`, wrong: !duplicate })),
  ].sort((a, b) => a.index - b.index)
}
