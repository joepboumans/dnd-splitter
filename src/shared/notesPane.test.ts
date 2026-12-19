import { describe, expect, it } from 'vitest'
import { clampFloat, docksOnDrop, popsOut, usableNotesPane } from './notesPane'

const view = { width: 1600, height: 900 }

describe('dropping the floating Notes window', () => {
  it('docks it when the pointer is let go at the right edge of the window', () => {
    expect(docksOnDrop(1599, 1600)).toBe(true)
    expect(docksOnDrop(1570, 1600)).toBe(true)
  })

  it('leaves it floating when let go anywhere else', () => {
    expect(docksOnDrop(1500, 1600)).toBe(false)
    expect(docksOnDrop(10, 1600)).toBe(false)
  })
})

describe('dragging the docked Notes drawer by its header bar', () => {
  it('pops it out once the pointer is pulled about 40 px out over the Map', () => {
    expect(popsOut(960, 1000)).toBe(true)
    expect(popsOut(700, 1000)).toBe(true)
  })

  it('keeps it docked while the pointer stays on or near the drawer', () => {
    expect(popsOut(961, 1000)).toBe(false)
    expect(popsOut(1100, 1000)).toBe(false)
  })
})

describe('keeping the floating Notes window inside the app window', () => {
  it('leaves a window that fits where it is', () => {
    expect(clampFloat({ x: 100, y: 80, w: 640, h: 600 }, view)).toEqual({ x: 100, y: 80, w: 640, h: 600 })
  })

  it('pulls a window dragged past an edge back in', () => {
    expect(clampFloat({ x: 1400, y: 700, w: 640, h: 600 }, view)).toEqual({ x: 960, y: 300, w: 640, h: 600 })
    expect(clampFloat({ x: -50, y: -20, w: 640, h: 600 }, view)).toEqual({ x: 0, y: 0, w: 640, h: 600 })
  })

  it('shrinks a window bigger than the app window, but not below its smallest size', () => {
    expect(clampFloat({ x: 0, y: 0, w: 2000, h: 1200 }, view)).toEqual({ x: 0, y: 0, w: 1600, h: 900 })
    expect(clampFloat({ x: 10, y: 10, w: 100, h: 50 }, view)).toEqual({ x: 10, y: 10, w: 360, h: 240 })
  })

  it('rounds to whole pixels', () => {
    expect(clampFloat({ x: 10.4, y: 10.6, w: 500.5, h: 400.2 }, view)).toEqual({ x: 10, y: 11, w: 501, h: 400 })
  })
})

describe('the Notes layout read back from the settings file', () => {
  it('is docked with no float rectangle when missing or hand-edited badly', () => {
    expect(usableNotesPane(undefined)).toEqual({ floating: false, float: null })
    expect(usableNotesPane({ floating: 'yes', float: { x: 'a' } })).toEqual({ floating: false, float: null })
  })

  it('keeps a saved floating window', () => {
    expect(usableNotesPane({ floating: true, float: { x: 10, y: 20, w: 500, h: 400 } })).toEqual({ floating: true, float: { x: 10, y: 20, w: 500, h: 400 } })
  })
})
