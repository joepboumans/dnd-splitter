import { describe, expect, it } from 'vitest'
import type { DmViewModel, UnsentChanges } from '../../../core/types'
import { sendBoxState } from './sendBoxRules'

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
  tableViewRect: false,
  gridOverlay: false,
  backdrop: false,
  handouts: false,
  fogEdge: false,
}
const maps = [
  { id: 'tavern', name: 'Tavern' },
  { id: 'cave', name: 'Cave' },
] as DmViewModel['maps']
const model = (unsent: Partial<UnsentChanges>, shownMapId: string | null = 'tavern', zoom: { live: number; sent: number | null } = { live: 1, sent: 1 }) =>
  ({ map: {}, maps, openMapId: 'tavern', shownMapId, unsent: { ...none, ...unsent }, tableViewRect: { zoom: zoom.live }, tableZoom: { sent: zoom.sent } }) as unknown as DmViewModel
const shown = { tableViewWindowShown: true }
const hidden = { tableViewWindowShown: false }

describe('the Send box', () => {
  it('says there is nothing to Send without a Map', () => {
    expect(sendBoxState({ ...model({}), map: null }, shown)).toEqual({ kind: 'empty', heading: 'Nothing to Send yet' })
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

  it('says that players are still off Table Scale after the DM went back to it, until that is Sent', () => {
    const detail = (live: number, sent: number | null, status = shown) => sendBoxState(model({ count: 1, tableViewRect: true }, 'tavern', { live, sent }), status)
    expect(detail(1, 1 / 4)).toMatchObject({ detail: 'Unsent: Table View. Players are still at ¼×, not Table Scale.' })
    expect(detail(1 / 2, 1 / 4)).toMatchObject({ detail: 'Unsent: Table View.' })
    expect(detail(1, 1)).toMatchObject({ detail: 'Unsent: Table View.' })
    expect(detail(1, null)).toMatchObject({ detail: 'Unsent: Table View.' })
    expect(detail(1, 1 / 4, hidden)).toMatchObject({ detail: 'The Table View window is hidden, so nothing can be Sent.' })
  })

  it('says why nothing can be Sent while the Table View window is hidden', () => {
    expect(sendBoxState(model({ count: 3, areaIds: ['a', 'b', 'c'] }), hidden)).toEqual({
      kind: 'hidden',
      heading: '3 Unsent Changes',
      detail: 'The Table View window is hidden, so nothing can be Sent.',
      canRevert: true,
    })
    expect(sendBoxState(model({}), null)).toMatchObject({ kind: 'hidden', heading: 'No Unsent Changes', canRevert: false })
  })
})
