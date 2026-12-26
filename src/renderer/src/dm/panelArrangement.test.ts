import { describe, expect, it } from 'vitest'
import { closeTracker, initialArrangement, openDrawer, openFogEdge, openTracker, placeNotes, resizePanel, showSelectedAreas, shownWidths, toggleDrawer, toggleOnThisMap, toggleTracker, trackerAfterModel, underDock } from './panelArrangement'

const FLOATING = { floating: true, float: { x: 100, y: 100, w: 500, h: 400 } }
const DOCKED = { ...FLOATING, floating: false }
const library = toggleDrawer(initialArrangement, 'library')
const notes = toggleDrawer(initialArrangement, 'notes')
const lists = toggleOnThisMap(initialArrangement)
const fogEdge = openFogEdge(initialArrangement)
const floating = toggleDrawer(placeNotes(initialArrangement, FLOATING), 'notes')

describe('what is open under the Dock', () => {
  it('is nothing until the DM opens something', () => {
    expect(underDock(initialArrangement)).toBeNull()
  })

  it('is "On this Map", a drawer or the Fog Edge and Backdrop menu, and a button closes what it opened', () => {
    expect([lists, library, notes, fogEdge].map(underDock)).toEqual(['onThisMap', 'library', 'notes', 'fogEdge'])
    expect(underDock(toggleOnThisMap(lists))).toBeNull()
    expect(underDock(toggleDrawer(library, 'library'))).toBeNull()
  })

  it('is one thing at a time: opening one closes the other for good', () => {
    const ways = [(now: typeof lists) => (underDock(now) === 'onThisMap' ? now : toggleOnThisMap(now)), openFogEdge, (now: typeof lists) => openDrawer(now, 'library'), (now: typeof lists) => openDrawer(now, 'notes')]
    const places = ['onThisMap', 'fogEdge', 'library', 'notes']
    for (const from of [lists, library, notes, fogEdge])
      ways.forEach((open, i) => {
        const now = open(from)
        expect(underDock(now)).toBe(places[i])
        // Nothing is waiting behind it.
        const closed = i === 0 ? toggleOnThisMap(now) : i === 1 ? { ...now, panel: null } : toggleDrawer(now, places[i] as 'library' | 'notes')
        expect(underDock(closed)).toBeNull()
      })
  })

  it('keeps the Notes open when a Note opens in them', () => {
    expect(openDrawer(notes, 'notes').drawer).toBe('notes')
  })
})

describe('a selected Area', () => {
  it('shows under the Dock until it is deselected', () => {
    const area = showSelectedAreas(initialArrangement, true)
    expect(underDock(area)).toBe('area')
    expect(underDock(showSelectedAreas(area, false))).toBeNull()
  })

  it('covers what is open there, which comes back when it is deselected', () => {
    for (const open of [lists, library, notes, fogEdge]) {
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

describe('the popped-out Notes', () => {
  it('leave the place under the Dock free, and are still the open drawer', () => {
    expect(underDock(floating)).toBeNull()
    expect(floating.drawer).toBe('notes')
    expect(underDock(toggleOnThisMap(floating))).toBe('onThisMap')
    expect(toggleOnThisMap(floating).drawer).toBe('notes')
    expect(openFogEdge(floating).drawer).toBe('notes')
  })

  it('close by their button also with a selected Area under the Dock', () => {
    const area = showSelectedAreas(floating, true)
    expect(toggleDrawer(area, 'notes').drawer).toBeNull()
    expect(underDock(toggleDrawer(area, 'notes'))).toBe('area')
  })

  it('take the place under the Dock when they are docked, and leave it when they pop out', () => {
    for (const other of [toggleOnThisMap(floating), openFogEdge(floating), showSelectedAreas(floating, true)]) expect(underDock(placeNotes(other, DOCKED))).toBe('notes')
    expect(underDock(placeNotes(notes, FLOATING))).toBeNull()
  })

  it('close when the Library opens, and open floating again', () => {
    const now = toggleDrawer(floating, 'library')
    expect(now.drawer).toBe('library')
    expect(toggleDrawer(now, 'notes')).toMatchObject({ drawer: 'notes', notesPane: FLOATING })
  })

  it('stay where they are when the app says again where they float', () => {
    const area = showSelectedAreas(notes, true)
    expect(underDock(placeNotes(area, notes.notesPane))).toBe('area')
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
    expect(toggleDrawer(both, 'notes').tracker.open).toBe(true)
    expect(toggleOnThisMap(both).tracker.open).toBe(true)
  })
})

describe('how wide the panels are', () => {
  it('starts at the default widths, with the Notes about half the window', () => {
    expect(shownWidths(initialArrangement, 1920, 1468)).toEqual({ rightPanel: 330, libraryDrawer: 380, notesDrawer: 960, combatTracker: 440 })
  })

  it('resizes one panel and leaves the others, open or not', () => {
    const resized = resizePanel(initialArrangement, 'libraryDrawer', 500)
    expect(shownWidths(resized, 1920, 1468)).toEqual({ rightPanel: 330, libraryDrawer: 500, notesDrawer: 960, combatTracker: 440 })
    expect(resized.drawer).toBeNull()
  })

  it('keeps the width the DM dragged the Notes to, whatever the window', () => {
    expect(shownWidths(resizePanel(initialArrangement, 'notesDrawer', 700), 1920, 1468).notesDrawer).toBe(700)
  })

  it('narrows what is open under the Dock where a tool\'s options need the room beside the Combat column', () => {
    // 1264 px inside a 1280 px window; the column takes 452 with its margin and border.
    expect(shownWidths(initialArrangement, 1264, 812).notesDrawer).toBe(502)
    expect(shownWidths(resizePanel(initialArrangement, 'libraryDrawer', 700), 1264, 812).libraryDrawer).toBe(502)
    // With the column closed there is room for half the window.
    expect(shownWidths(initialArrangement, 1264, 1264).notesDrawer).toBe(632)
  })

  it('stops the Combat column where the least of what is under the Dock and of the options still fit beside it', () => {
    const wide = resizePanel(initialArrangement, 'combatTracker', 700)
    expect(shownWidths(wide, 1264, 602).combatTracker).toBe(662)
    expect(shownWidths(wide, 1264, 590).notesDrawer).toBe(280)
    expect(shownWidths(wide, 1920, 1208).combatTracker).toBe(700)
  })
})
