import { describe, expect, it } from 'vitest'
import { closeTracker, initialArrangement, openFogEdge, openTracker, resizePanel, showSelectedAreas, shownWidths, toggleDrawer, toggleOnThisMap, toggleTracker, trackerAfterModel, underDock, widestPanels } from './panelArrangement'
import { hotbarPlace } from './hotbarPlace'

const library = toggleDrawer(initialArrangement, 'library')
const lists = toggleOnThisMap(initialArrangement)
const fogEdge = openFogEdge(initialArrangement)

describe('what is open under the Dock', () => {
  it('is nothing until the DM opens something', () => {
    expect(underDock(initialArrangement)).toBeNull()
  })

  it('is "On this Map", the Library or the Fog Edge and Backdrop menu, and a button closes what it opened', () => {
    expect([lists, library, fogEdge].map(underDock)).toEqual(['onThisMap', 'library', 'fogEdge'])
    expect(underDock(toggleOnThisMap(lists))).toBeNull()
    expect(underDock(toggleDrawer(library, 'library'))).toBeNull()
  })

  it('is one thing at a time: opening one closes the other for good', () => {
    const ways = [(now: typeof lists) => (underDock(now) === 'onThisMap' ? now : toggleOnThisMap(now)), openFogEdge, (now: typeof lists) => (underDock(now) === 'library' ? now : toggleDrawer(now, 'library'))]
    const places = ['onThisMap', 'fogEdge', 'library']
    for (const from of [lists, library, fogEdge])
      ways.forEach((open, i) => {
        const now = open(from)
        expect(underDock(now)).toBe(places[i])
        // Nothing is waiting behind it.
        const closed = i === 0 ? toggleOnThisMap(now) : i === 1 ? { ...now, panel: null } : toggleDrawer(now, 'library')
        expect(underDock(closed)).toBeNull()
      })
  })
})

describe('a selected Area', () => {
  it('shows under the Dock until it is deselected', () => {
    const area = showSelectedAreas(initialArrangement, true)
    expect(underDock(area)).toBe('area')
    expect(underDock(showSelectedAreas(area, false))).toBeNull()
  })

  it('covers what is open there, which comes back when it is deselected', () => {
    for (const open of [lists, library, fogEdge]) {
      const over = showSelectedAreas(open, true)
      expect(underDock(over)).toBe('area')
      expect(over.drawer).toBe(open.drawer)
      expect(showSelectedAreas(over, false)).toEqual(open)
    }
  })

  it('gives way to what a button brings in front of it, and shows again when that closes', () => {
    const front = toggleDrawer(showSelectedAreas(library, true), 'library')
    expect(underDock(front)).toBe('library')
    expect(underDock(toggleDrawer(front, 'library'))).toBe('area')
    const list = toggleOnThisMap(showSelectedAreas(lists, true))
    expect(underDock(list)).toBe('onThisMap')
    expect(underDock(toggleOnThisMap(list))).toBe('area')
    expect(underDock(showSelectedAreas(list, true))).toBe('area')
  })
})

describe('when the Combat Tracker opens and closes', () => {
  it('starts closed on an empty Project', () => {
    expect(trackerAfterModel(initialArrangement, { tokenCount: 0 }).tracker.open).toBe(false)
  })

  it('opens by itself when the first Token is placed', () => {
    const before = trackerAfterModel(initialArrangement, { tokenCount: 0 })
    expect(trackerAfterModel(before, { tokenCount: 1 }).tracker.open).toBe(true)
  })

  it('stays closed once the DM closed it, however many Tokens are placed', () => {
    const closed = closeTracker(initialArrangement)
    expect(trackerAfterModel(closed, { tokenCount: 2 }).tracker.open).toBe(false)
  })

  it('T opens a closed Combat Tracker and closes an open one', () => {
    const open = toggleTracker(initialArrangement)
    expect(open.tracker.open).toBe(true)
    const closed = toggleTracker(open)
    expect(closed.tracker.open).toBe(false)
    expect(trackerAfterModel(closed, { tokenCount: 2 }).tracker.open).toBe(false)
  })

  it('Start combat opens it, even after the DM closed it', () => {
    expect(openTracker(closeTracker(initialArrangement)).tracker).toEqual({ open: true, closedByDm: false })
  })

  it('stays closed when Combat comes back by Undo of End combat or Redo of Start combat', () => {
    expect(trackerAfterModel(closeTracker(initialArrangement), { tokenCount: 1 }).tracker.open).toBe(false)
  })

  it('leaves what is open under the Dock alone, and that leaves it alone', () => {
    const both = toggleTracker(library)
    expect(underDock(both)).toBe('library')
    expect(underDock(closeTracker(both))).toBe('library')
    expect(toggleDrawer(both, 'library').tracker.open).toBe(true)
    expect(toggleOnThisMap(both).tracker.open).toBe(true)
  })
})

describe('how wide the panels are', () => {
  it('starts at the default widths', () => {
    expect(shownWidths(initialArrangement, 1920, 1468)).toEqual({ rightPanel: 330, libraryDrawer: 380, combatColumn: 340 })
  })

  it('resizes one panel and leaves the others, open or not', () => {
    const resized = resizePanel(initialArrangement, 'libraryDrawer', 500)
    expect(shownWidths(resized, 1920, 1468)).toEqual({ rightPanel: 330, libraryDrawer: 500, combatColumn: 340 })
    expect(resized.drawer).toBeNull()
  })

  it('narrows what is open under the Dock where a tool\'s options need the room beside the Combat column', () => {
    // 1264 px inside a 1280 px window; the column takes 352 with its margin and border.
    const wide = resizePanel(initialArrangement, 'libraryDrawer', 700)
    expect(shownWidths(wide, 1264, 912).libraryDrawer).toBe(602)
    // With the column closed there is room for all of it.
    expect(shownWidths(wide, 1264, 1264).libraryDrawer).toBe(700)
  })

  it('stops the Combat column just before the Hotbar in the middle of the window', () => {
    const wide = resizePanel(initialArrangement, 'combatColumn', 1500)
    // Inside the frame of a 1280, a 1920 and a 2560 px wide window.
    for (const [windowWidth, widest] of [[1264, 365], [1904, 685], [2544, 1005]]) {
      expect(widestPanels(windowWidth, 900).combatColumn).toBe(widest)
      expect(shownWidths(wide, windowWidth, 900).combatColumn).toBe(widest)
      // It takes 12 px more with its margin and border. The 489 px Hotbar stays in the middle, a margin away from it.
      const left = widest + 12
      const { middle } = hotbarPlace(windowWidth, { left, width: windowWidth - left })
      expect(left + middle).toBe(windowWidth / 2)
      expect(middle - 489 / 2).toBeGreaterThanOrEqual(10)
      expect(middle - 489 / 2).toBeLessThan(11)
    }
  })

  it('narrows the Combat column in a smaller window, never under 280 px, and gives it its chosen width back', () => {
    const chosen = resizePanel(initialArrangement, 'combatColumn', 600)
    expect([1904, 1264, 1000, 1904].map((w) => shownWidths(chosen, w, 900).combatColumn)).toEqual([600, 365, 280, 600])
    expect(chosen.widths.combatColumn).toBe(600)
  })

  it('leaves what is under the Dock its least width beside the widest Combat column', () => {
    expect(shownWidths(initialArrangement, 1264, 590).libraryDrawer).toBe(280)
  })
})
