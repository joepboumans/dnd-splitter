import { describe, expect, it } from 'vitest'
import { closeTracker, detailFloats, initialArrangement, openDrawer, openTracker, placeNotes, resizePanel, rightPlace, setFogEdge, shownWidths, toggleDrawer, toggleTracker, trackerAfterModel } from './panelArrangement'

const FLOATING = { floating: true, float: { x: 100, y: 100, w: 500, h: 400 } }

describe('what is on the right of the Map', () => {
  it('is the right panel until a drawer opens', () => {
    expect(rightPlace(initialArrangement)).toBe('rightPanel')
  })

  it('is the Library or the Notes in the right panel’s place, while that drawer is open', () => {
    const library = toggleDrawer(initialArrangement, 'library')
    expect(rightPlace(library)).toBe('libraryDrawer')
    const notes = toggleDrawer(initialArrangement, 'notes')
    expect(rightPlace(notes)).toBe('notesDrawer')
    expect(rightPlace(toggleDrawer(notes, 'notes'))).toBe('rightPanel')
  })

  it('has one drawer at a time: opening one closes the other', () => {
    const notes = toggleDrawer(toggleDrawer(initialArrangement, 'library'), 'notes')
    expect(notes.drawer).toBe('notes')
    expect(rightPlace(notes)).toBe('notesDrawer')
    expect(toggleDrawer(notes, 'library').drawer).toBe('library')
  })

  it('closes a drawer by its own button or key, and gives the right panel back', () => {
    const closed = toggleDrawer(toggleDrawer(initialArrangement, 'library'), 'library')
    expect(closed.drawer).toBeNull()
    expect(rightPlace(closed)).toBe('rightPanel')
  })

  it('keeps the Notes open when a Note opens in them', () => {
    const notes = openDrawer(initialArrangement, 'notes')
    expect(openDrawer(notes, 'notes').drawer).toBe('notes')
    expect(openDrawer(toggleDrawer(initialArrangement, 'library'), 'notes').drawer).toBe('notes')
  })

  it('is the right panel beside floating Notes, which are still the open drawer', () => {
    const floating = placeNotes(toggleDrawer(initialArrangement, 'notes'), FLOATING)
    expect(rightPlace(floating)).toBe('rightPanel')
    expect(floating.drawer).toBe('notes')
    expect(rightPlace(placeNotes(floating, { ...FLOATING, floating: false }))).toBe('notesDrawer')
  })

  it('closes floating Notes when the Library opens, and opens them floating again', () => {
    const library = toggleDrawer(placeNotes(toggleDrawer(initialArrangement, 'notes'), FLOATING), 'library')
    expect(library.drawer).toBe('library')
    const again = toggleDrawer(library, 'notes')
    expect(again.notesPane).toEqual(FLOATING)
    expect(rightPlace(again)).toBe('rightPanel')
  })
})

describe('the Fog Edge and Backdrop menu', () => {
  it('opens and closes apart from the drawers', () => {
    const open = setFogEdge(toggleDrawer(initialArrangement, 'library'), true)
    expect(open.fogEdge).toBe(true)
    expect(open.drawer).toBe('library')
    expect(toggleDrawer(open, 'library').fogEdge).toBe(true)
    expect(setFogEdge(open, false).fogEdge).toBe(false)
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

  it('leaves the drawer and the Fog Edge and Backdrop menu open, and they leave it open', () => {
    const drawerFirst = toggleTracker(setFogEdge(toggleDrawer(initialArrangement, 'library'), true))
    expect(drawerFirst).toMatchObject({ drawer: 'library', fogEdge: true, tracker: { open: true } })
    expect(closeTracker(drawerFirst)).toMatchObject({ drawer: 'library', fogEdge: true, tracker: { open: false } })
    expect(toggleDrawer(drawerFirst, 'notes').tracker.open).toBe(true)
    expect(toggleDrawer(drawerFirst, 'library').tracker.open).toBe(true)
  })
})

describe('how wide the panels are', () => {
  it('starts at the default widths, with the Notes about half the window', () => {
    expect(shownWidths(initialArrangement, 1920)).toEqual({ rightPanel: 330, libraryDrawer: 380, notesDrawer: 960, combatTracker: 440, detailWindow: 400 })
  })

  it('resizes one panel and leaves the others, open or not', () => {
    const resized = resizePanel(initialArrangement, 'libraryDrawer', 500)
    expect(shownWidths(resized, 1920)).toEqual({ rightPanel: 330, libraryDrawer: 500, notesDrawer: 960, combatTracker: 440, detailWindow: 400 })
    expect(resized.drawer).toBeNull()
  })

  it('keeps the width the DM dragged the Notes to, whatever the window', () => {
    expect(shownWidths(resizePanel(initialArrangement, 'notesDrawer', 700), 1920).notesDrawer).toBe(700)
  })
})

describe('whether the detail window floats over the Map', () => {
  const detailAt = (width: number) => resizePanel(initialArrangement, 'detailWindow', width)

  it('docks beside the Map while the Map keeps at least 400 px', () => {
    expect(detailFloats(detailAt(400), 1000)).toBe(false)
    expect(detailFloats(detailAt(400), 800)).toBe(false)
  })

  it('floats over the Map when docking would make the Map narrower than 400 px', () => {
    expect(detailFloats(detailAt(400), 799)).toBe(true)
    expect(detailFloats(detailAt(300), 500)).toBe(true)
  })
})
