import { describe, expect, it, vi } from 'vitest'

// The renderer's api reads window.dndSplitter on import; menuPlacement never calls it.
vi.stubGlobal('window', {})
const { menuPlacement } = await import('./HotbarMenu')

describe("where a Hotbar button's menu opens", () => {
  it('opens upwards from its button and ends where that ends', () => {
    expect(menuPlacement({ top: 710, right: 880 }, { width: 1264, height: 761 })).toEqual({ bottom: 57, right: 384 })
  })

  it('stays inside the window from a button near its left edge', () => {
    expect(menuPlacement({ top: 710, right: 60 }, { width: 1264, height: 761 })).toEqual({ bottom: 57, right: 1096 })
  })
})
