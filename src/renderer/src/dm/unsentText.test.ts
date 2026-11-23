import { describe, expect, it } from 'vitest'
import type { UnsentChanges } from '../../../core/types'
import { describeUnsent } from './unsentText'

const none: UnsentChanges = {
  count: 0,
  nothingSent: false,
  otherMapShown: false,
  areaIds: [],
  removed: 0,
  tokenIds: [],
  removedTokens: 0,
  calibration: false,
  mapPieces: false,
  playerViewport: false,
  gridOverlay: false,
  backdrop: false,
}

describe('the Send button’s description of Unsent Changes', () => {
  it('names Map Pieces when only a Map Piece moved', () => {
    expect(describeUnsent({ ...none, count: 1, mapPieces: true })).toBe('Unsent: Map Pieces.')
  })

  it('lists Map Pieces among the other changes', () => {
    expect(describeUnsent({ ...none, count: 2, calibration: true, mapPieces: true })).toBe('Unsent: Calibration, Map Pieces.')
  })

  it('says players see another Map when the open Map is not the shown one', () => {
    expect(describeUnsent({ ...none, count: 2, otherMapShown: true, tokenIds: ['t'] })).toBe('Unsent: players see another Map, 1 Token.')
  })
})
