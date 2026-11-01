import { describe, expect, it } from 'vitest'
import { zoomWarning } from './zoomWarning'

describe('the Player Zoom warning next to Send', () => {
  it('says nothing at Table Scale, or before anything was Sent', () => {
    expect(zoomWarning(1, 1)).toBeNull()
    expect(zoomWarning(1, null)).toBeNull()
  })

  it('warns as soon as the DM Screen is zoomed, even before Send', () => {
    expect(zoomWarning(1 / 2, 1)).toBe('Player Zoom ½× · 0 for Table Scale')
    expect(zoomWarning(1 / 2, null)).toBe('Player Zoom ½× · 0 for Table Scale')
  })

  it('keeps warning after going back to 1× until that is Sent', () => {
    expect(zoomWarning(1, 1 / 4)).toBe('Players still at ¼× · Send for Table Scale')
  })
})
