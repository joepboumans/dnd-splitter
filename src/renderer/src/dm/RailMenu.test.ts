import { describe, expect, it } from 'vitest'
import { menuPlacement } from './RailMenu'

describe("where a rail button's menu opens", () => {
  it('opens down from the top of a button in the upper half of the window, to its right', () => {
    expect(menuPlacement({ top: 200, bottom: 240, right: 50 }, 800)).toEqual({ top: 200, left: 56 })
  })

  it('opens upwards from the bottom of a button in the lower half, so it never runs off the window', () => {
    expect(menuPlacement({ top: 600, bottom: 640, right: 50 }, 800)).toEqual({ bottom: 160, left: 56 })
  })
})
