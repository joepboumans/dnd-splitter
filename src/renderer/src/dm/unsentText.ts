import type { UnsentChanges } from '../../../core/types'

/** The Send button's tooltip line: what players would see change. */
export function describeUnsent(u: UnsentChanges): string {
  if (u.count === 0) return 'Players already see everything on your screen.'
  if (u.nothingSent) return 'Nothing has been Sent yet: the Player Screen is black.'
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const parts = [
    u.otherMapShown && 'players see another Map',
    u.areaIds.length > 0 && plural(u.areaIds.length, 'Area'),
    u.removed > 0 && `${u.removed} deleted`,
    u.tokenIds.length > 0 && plural(u.tokenIds.length, 'Token'),
    u.removedTokens > 0 && `${u.removedTokens} Token${u.removedTokens === 1 ? '' : 's'} deleted`,
    u.playerViewport && 'Player Viewport',
    u.gridOverlay && 'grid overlay',
    u.calibration && 'Calibration',
    u.mapPieces && 'Map Pieces',
    u.backdrop && 'Backdrop colour',
  ].filter(Boolean)
  return `Unsent: ${parts.join(', ')}.`
}
