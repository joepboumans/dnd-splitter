import { describe, expect, it } from 'vitest'
import type { DmScreenModel, UnsentChanges } from '../../../core/types'
import { mapBoxDocks, sendBoxState } from './sendBoxRules'

const none: UnsentChanges = {
  count: 0,
  nothingSent: false,
  otherMapShown: false,
  areaIds: [],
  removed: 0,
  tokenIds: [],
  removedTokens: 0,
  clearings: false,
  calibration: false,
  mapPieces: false,
  playerViewport: false,
  gridOverlay: false,
  backdrop: false,
}
const maps = [
  { id: 'tavern', name: 'Tavern' },
  { id: 'cave', name: 'Cave' },
] as DmScreenModel['maps']
const model = (unsent: Partial<UnsentChanges>, shownMapId: string | null = 'tavern') =>
  ({ map: {}, maps, openMapId: 'tavern', shownMapId, unsent: { ...none, ...unsent } }) as unknown as DmScreenModel
const shown = { playerScreenShown: true }
const hidden = { playerScreenShown: false }

describe('the Send box', () => {
  it('is not there without a Map', () => {
    expect(sendBoxState({ ...model({}), map: null }, shown)).toBeNull()
  })

  it('counts the Unsent Changes and says what they are, ready to Send or Revert', () => {
    expect(sendBoxState(model({ count: 2, tokenIds: ['a', 'b'] }), shown)).toEqual({
      kind: 'ready',
      heading: '2 Unsent Changes',
      detail: 'Unsent: 2 Tokens.',
      canRevert: true,
    })
  })

  it('says one Unsent Change in the singular', () => {
    expect(sendBoxState(model({ count: 1, clearings: true }), shown)?.heading).toBe('1 Unsent Change')
  })

  it('says players switch to the open Map when they see another', () => {
    expect(sendBoxState(model({ count: 1, otherMapShown: true }, 'cave'), shown)).toMatchObject({ detail: 'Unsent: players switch to Tavern.' })
  })

  it('cannot Revert before anything was Sent', () => {
    expect(sendBoxState(model({ count: 1, nothingSent: true }), shown)).toMatchObject({ canRevert: false })
  })

  it('shrinks to a pill when players see everything', () => {
    expect(sendBoxState(model({}), shown)).toEqual({ kind: 'pill', heading: 'Players see everything' })
  })

  it('says why nothing can be Sent while the Player Screen is hidden', () => {
    expect(sendBoxState(model({ count: 3, areaIds: ['a', 'b', 'c'] }), hidden)).toEqual({
      kind: 'hidden',
      heading: '3 Unsent Changes',
      detail: 'The Player Screen is hidden, so nothing can be Sent.',
      canRevert: true,
    })
    expect(sendBoxState(model({}), null)).toMatchObject({ kind: 'hidden', heading: 'No Unsent Changes', canRevert: false })
  })
})

describe('the Map box beside the Send box', () => {
  it('floats when the Map column has room for it between the Send box and the left edge', () => {
    expect(mapBoxDocks(1200)).toBe(false)
  })

  it('docks under the Map when centred it would reach the Send box', () => {
    expect(mapBoxDocks(900)).toBe(true)
  })
})
