import type { UnsentChanges } from '../../../core/types'

/**
 * What the Send box says on pointing at its count: what players would see change. `switchTo` is the open Map's name when players see
 * another Map, so Send switches them to it.
 */
export function describeUnsent(u: UnsentChanges, switchTo: string | null = null): string {
  if (u.count === 0) return 'Players already see everything on your screen.'
  if (u.nothingSent) return switchTo ? `${switchTo} was never Sent: players switch to it.` : 'Nothing has been Sent yet: the Table View window is black.'
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const parts = [
    u.otherMapShown && `players switch to ${switchTo ?? 'this Map'}`,
    u.areaIds.length > 0 && plural(u.areaIds.length, 'Area'),
    u.removed > 0 && `${u.removed} deleted`,
    u.tokenIds.length > 0 && plural(u.tokenIds.length, 'Token'),
    u.removedTokens > 0 && `${u.removedTokens} Token${u.removedTokens === 1 ? '' : 's'} deleted`,
    u.clearings && 'Clearings',
    u.fogEdge && 'Fog Edge',
    u.tableViewRect && 'Table View',
    u.gridOverlay && 'grid overlay',
    u.calibration && 'Calibration',
    u.mapPieces && 'Map Pieces',
    u.backdrop && 'Backdrop colour',
    u.handouts && 'Handouts',
  ].filter(Boolean)
  return `Unsent: ${parts.join(', ')}.`
}
