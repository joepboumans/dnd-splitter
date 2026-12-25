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
  clearings: false,
  fogEdge: false,
  calibration: false,
  mapPieces: false,
  tableViewRect: false,
  gridOverlay: false,
  backdrop: false,
  handouts: false,
}

describe('the Send button’s description of Unsent Changes', () => {
  it('names the Clearings when the DM used the Fog tool', () => {
    expect(describeUnsent({ ...none, count: 2, clearings: true, tokenIds: ['t'] })).toBe('Unsent: 1 Token, Clearings.')
  })

  it('names the Fog Edge', () => {
    expect(describeUnsent({ ...none, count: 1, fogEdge: true })).toBe('Unsent: Fog Edge.')
  })

  it('names Map Pieces when only a Map Piece moved', () => {
    expect(describeUnsent({ ...none, count: 1, mapPieces: true })).toBe('Unsent: Map Pieces.')
  })

  it('lists Map Pieces among the other changes', () => {
    expect(describeUnsent({ ...none, count: 2, calibration: true, mapPieces: true })).toBe('Unsent: Calibration, Map Pieces.')
  })

  it('says players switch to the open Map when they see another one', () => {
    expect(describeUnsent({ ...none, count: 2, otherMapShown: true, tokenIds: ['t'] }, 'Cave')).toBe('Unsent: players switch to Cave, 1 Token.')
  })

  it('says players switch to a Map never Sent, rather than that the Table View window is black', () => {
    expect(describeUnsent({ ...none, count: 1, nothingSent: true }, 'Cave')).toBe('Cave was never Sent: players switch to it.')
    expect(describeUnsent({ ...none, count: 1, nothingSent: true })).toBe('Nothing has been Sent yet: the Table View window is black.')
  })
})
