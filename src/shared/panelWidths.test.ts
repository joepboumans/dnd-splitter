import { describe, expect, it } from 'vitest'
import { clampPanelWidth, draggedPanelWidth, notesDrawerWidth, usablePanelWidths } from './panelWidths'

describe('panel width', () => {
  it('keeps a width between 280 and 700 px', () => {
    expect(clampPanelWidth(450)).toBe(450)
    expect(clampPanelWidth(100)).toBe(280)
    expect(clampPanelWidth(1200)).toBe(700)
  })

  it('lets the docked Notes widen to a reading pane of up to 1600 px', () => {
    expect(clampPanelWidth(1200, 'notesDrawer')).toBe(1200)
    expect(clampPanelWidth(2000, 'notesDrawer')).toBe(1600)
    expect(draggedPanelWidth('notesDrawer', 800, -300)).toBe(1100)
  })

  it('rounds to whole pixels', () => {
    expect(clampPanelWidth(333.6)).toBe(334)
  })
})

describe('dragging a panel by its inner edge', () => {
  it('widens the right panel when its left edge is dragged left', () => {
    expect(draggedPanelWidth('rightPanel', 330, -50)).toBe(380)
  })

  it('widens the Library drawer, on the right side, when its left edge is dragged left', () => {
    expect(draggedPanelWidth('libraryDrawer', 380, -50)).toBe(430)
  })

  it('widens the Combat Tracker and the detail window, on the left side, when their right edge is dragged right', () => {
    expect(draggedPanelWidth('combatTracker', 440, 50)).toBe(490)
    expect(draggedPanelWidth('detailWindow', 400, -50)).toBe(350)
  })

  it('stops at the narrowest and widest a panel can be', () => {
    expect(draggedPanelWidth('rightPanel', 330, 200)).toBe(280)
    expect(draggedPanelWidth('libraryDrawer', 380, -900)).toBe(700)
    expect(draggedPanelWidth('combatTracker', 440, -900)).toBe(280)
  })
})

describe('panel widths read back from the settings file', () => {
  it('gives the Combat Tracker and detail window their defaults when settings from before ADR-0015 lack them', () => {
    expect(usablePanelWidths({ rightPanel: 520, libraryDrawer: 300 })).toEqual({ rightPanel: 520, libraryDrawer: 300, notesDrawer: 0, combatTracker: 440, detailWindow: 400 })
  })
})

describe('the docked Notes drawer width', () => {
  it('is about half the window until the DM resizes it, then what they chose', () => {
    expect(notesDrawerWidth(0, 1920)).toBe(960)
    expect(notesDrawerWidth(0, 400)).toBe(280)
    expect(notesDrawerWidth(700, 1920)).toBe(700)
  })
})
