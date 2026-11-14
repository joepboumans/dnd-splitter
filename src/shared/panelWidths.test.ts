import { describe, expect, it } from 'vitest'
import { clampPanelWidth, draggedPanelWidth } from './panelWidths'

describe('panel width', () => {
  it('keeps a width between 280 and 700 px', () => {
    expect(clampPanelWidth(450)).toBe(450)
    expect(clampPanelWidth(100)).toBe(280)
    expect(clampPanelWidth(1200)).toBe(700)
  })

  it('rounds to whole pixels', () => {
    expect(clampPanelWidth(333.6)).toBe(334)
  })
})

describe('dragging a panel by its inner edge', () => {
  it('widens the right panel when its left edge is dragged left', () => {
    expect(draggedPanelWidth('rightPanel', 330, -50)).toBe(380)
  })

  it('widens the Library drawer when its right edge is dragged right', () => {
    expect(draggedPanelWidth('libraryDrawer', 380, 50)).toBe(430)
  })

  it('stops at the narrowest and widest a panel can be', () => {
    expect(draggedPanelWidth('rightPanel', 330, 200)).toBe(280)
    expect(draggedPanelWidth('libraryDrawer', 380, 900)).toBe(700)
  })
})
