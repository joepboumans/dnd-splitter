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
  it('widens what the Dock opens when its left edge is dragged left', () => {
    expect(draggedPanelWidth('rightPanel', 330, -50)).toBe(380)
  })

  it('widens the Library drawer, on the right side, when its left edge is dragged left', () => {
    expect(draggedPanelWidth('libraryDrawer', 380, -50)).toBe(430)
  })

  it('widens the Combat column, on the left side, when its right edge is dragged right', () => {
    expect(draggedPanelWidth('combatColumn', 340, 50)).toBe(390)
  })

  it('stops at the narrowest and widest a panel can be', () => {
    expect(draggedPanelWidth('rightPanel', 330, 200)).toBe(280)
    expect(draggedPanelWidth('libraryDrawer', 380, -900)).toBe(700)
    expect(draggedPanelWidth('combatColumn', 340, -900)).toBe(280)
  })
})

describe('panel widths read back from the settings file', () => {
  it('starts the Combat column at 340 px, whatever the Combat Tracker and the detail window were before it', () => {
    expect(usablePanelWidths({ rightPanel: 520, libraryDrawer: 300, detailWindow: 350, combatTracker: 600 })).toEqual({ rightPanel: 520, libraryDrawer: 300, notesDrawer: 0, combatColumn: 340 })
  })

  it('keeps the width the DM dragged the Combat column to, also where that is wider than the other panels go', () => {
    expect(usablePanelWidths({ combatColumn: 1000 }).combatColumn).toBe(1000)
    expect(usablePanelWidths({ combatColumn: 100 }).combatColumn).toBe(280)
  })
})

describe('the docked Notes drawer width', () => {
  it('is about half the window until the DM resizes it, then what they chose', () => {
    expect(notesDrawerWidth(0, 1920)).toBe(960)
    expect(notesDrawerWidth(0, 400)).toBe(280)
    expect(notesDrawerWidth(700, 1920)).toBe(700)
  })
})
