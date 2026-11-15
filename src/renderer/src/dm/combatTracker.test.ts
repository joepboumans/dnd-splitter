import { describe, expect, it } from 'vitest'
import { closeTracker, detailWindowFloats, initialTrackerVisibility, toggleTracker, trackerAfterModel } from './combatTracker'

const noTokens = { tokenCount: 0, inCombat: false }
const oneToken = { tokenCount: 1, inCombat: false }

describe('when the Combat Tracker opens and closes', () => {
  it('starts closed on an empty Project', () => {
    expect(trackerAfterModel(initialTrackerVisibility, null, noTokens).open).toBe(false)
  })

  it('opens by itself when the first Token is placed', () => {
    const before = trackerAfterModel(initialTrackerVisibility, null, noTokens)
    expect(trackerAfterModel(before, noTokens, oneToken).open).toBe(true)
  })

  it('stays closed once the DM closed it, however many Tokens are placed', () => {
    const closed = closeTracker()
    expect(trackerAfterModel(closed, oneToken, { tokenCount: 2, inCombat: false }).open).toBe(false)
  })

  it('T opens a closed Combat Tracker and closes an open one', () => {
    const open = toggleTracker(initialTrackerVisibility)
    expect(open.open).toBe(true)
    const closed = toggleTracker(open)
    expect(closed.open).toBe(false)
    expect(trackerAfterModel(closed, oneToken, { tokenCount: 2, inCombat: false }).open).toBe(false)
  })

  it('opens when Combat starts, even after the DM closed it', () => {
    const closed = closeTracker()
    expect(trackerAfterModel(closed, oneToken, { tokenCount: 1, inCombat: true }).open).toBe(true)
  })

  it('stays closed during Combat once the DM closes it then', () => {
    const inCombat = { tokenCount: 1, inCombat: true }
    const closed = closeTracker()
    expect(trackerAfterModel(closed, inCombat, inCombat).open).toBe(false)
  })
})

describe('whether the detail window floats over the Map', () => {
  it('docks beside the Map while the Map keeps at least 400 px', () => {
    expect(detailWindowFloats(1000, 400)).toBe(false)
    expect(detailWindowFloats(800, 400)).toBe(false)
  })

  it('floats over the Map when docking would make the Map narrower than 400 px', () => {
    expect(detailWindowFloats(799, 400)).toBe(true)
    expect(detailWindowFloats(500, 300)).toBe(true)
  })
})
