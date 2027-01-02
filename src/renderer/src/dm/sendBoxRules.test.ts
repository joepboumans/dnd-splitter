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
      warnings: [],
      canRevert: true,
    })
  })

  it('says one Unsent Change in the singular', () => {
    expect(sendBoxState(model({ count: 1, clearings: true }), shown)?.heading).toBe('1 Unsent Change')
  })

  it('says players switch to the open Map when they see another', () => {
    expect(sendBoxState(model({ count: 1, otherMapShown: true }, 'cave'), shown)).toMatchObject({ detail: 'Unsent: players switch to Tavern.' })
  })

  it('warns that Send switches players to another Map, also one never Sent and with the Table View window hidden', () => {
    for (const unsent of [{ count: 1, otherMapShown: true }, { count: 1, nothingSent: true }])
      for (const status of [shown, hidden]) expect(sendBoxState(model(unsent, 'cave'), status)).toMatchObject({ warnings: ['Send switches players to Tavern.'] })
    expect(sendBoxState(model({ count: 1, nothingSent: true }, null), shown)).toMatchObject({ warnings: [] })
  })

  it('warns that players are still off Table Scale once the Table Zoom itself no longer does', () => {
    const warnings = (live: number, sent: number | null, status = shown) => sendBoxState(model({ count: 1, tableViewRect: true }, 'tavern', { live, sent }), status)
    for (const status of [shown, hidden]) expect(warnings(1, 1 / 4, status)).toMatchObject({ warnings: ['Players are still at ¼×, not Table Scale.'] })
    expect(warnings(1 / 2, 1 / 4)).toMatchObject({ warnings: [] })
    expect(warnings(1, 1)).toMatchObject({ warnings: [] })
    expect(warnings(1, null)).toMatchObject({ warnings: [] })
    expect(sendBoxState(model({ count: 2, otherMapShown: true }, 'cave', { live: 1, sent: 1 / 2 }), shown)).toMatchObject({ warnings: ['Send switches players to Tavern.', 'Players are still at ½×, not Table Scale.'] })
  })

  it('cannot Revert before anything was Sent', () => {
    expect(sendBoxState(model({ count: 1, nothingSent: true }), shown)).toMatchObject({ canRevert: false })
  })

  it('shrinks to a pill when players see everything', () => {
    expect(sendBoxState(model({}), shown)).toEqual({ kind: 'pill', heading: 'Players see everything' })
  })

  it('says why nothing can be Sent while the Table View window is hidden', () => {
    expect(sendBoxState(model({ count: 3, areaIds: ['a', 'b', 'c'] }), hidden)).toEqual({
      kind: 'hidden',
      heading: '3 Unsent Changes',
      detail: 'The Table View window is hidden, so nothing can be Sent.',
      warnings: [],
      canRevert: true,
    })
    expect(sendBoxState(model({}), null)).toMatchObject({ kind: 'hidden', heading: 'No Unsent Changes', canRevert: false })
  })

  it('offers Show and Send while nothing was Sent and the Table View window is hidden, and says what players will see', () => {
    for (const status of [hidden, null])
      expect(sendBoxState(model({ count: 2, nothingSent: true, areaIds: ['a'] }, null, { live: 1, sent: null }), status)).toEqual({
        kind: 'showAndSend',
        heading: '2 Unsent Changes',
        detail: 'Nothing was Sent yet. Show and Send opens the Table View window, and players will see what is on the DM View now.',
        warnings: [],
        canRevert: false,
      })
    expect(sendBoxState(model({ count: 1, nothingSent: true }, null, { live: 1, sent: null }), shown)).toMatchObject({ kind: 'ready' })
  })

  it('has a last Send to show once any Map was Sent, also when the open one never was or the Sent one is deleted', () => {
    for (const shownMapId of ['cave', 'deleted']) expect(sendBoxState(model({ count: 1, nothingSent: true }, shownMapId), hidden)).toMatchObject({ kind: 'hidden' })
  })
})
