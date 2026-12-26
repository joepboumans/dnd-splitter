import { describe, expect, it } from 'vitest'
import { FIT_ROOM, freeArea, SIGHT_ROOM, type Cover } from './freeArea'

// Boxes as the panels are drawn at their default widths, at the two sizes every layout must fit (#377).
const laptop = { width: 1280, height: 800 }
const desktop = { width: 1920, height: 1080 }
const column = (h: number, width = 442): Cover => ({ edge: 'left', box: { x: 10, y: 10, width, height: h - 20 } })
const dock = (w: number): Cover => ({ edge: 'top', box: { x: w - 294, y: 10, width: 284, height: 48 } })
const tabs = (x: number): Cover => ({ edge: 'top', box: { x: x + 10, y: 10, width: 200, height: 40 } })
const under = (w: number, h: number, width = 330): Cover => ({ edge: 'right', box: { x: w - 10 - width, y: 68, width, height: h - 200 } })
const hotbar = (y: number): Cover => ({ edge: 'bottom', box: { x: 100, y, width: 489, height: 48 } })

describe('the free area at 1280x800', () => {
  it('is the whole window without panels', () => {
    expect(freeArea(laptop, [], FIT_ROOM)).toEqual({ x: 0, y: 0, width: 1280, height: 800 })
  })

  it('lies under the Map tabs and the Dock, from edge to edge', () => {
    expect(freeArea(laptop, [tabs(0), dock(1280)], FIT_ROOM)).toEqual({ x: 0, y: 58, width: 1280, height: 742 })
  })

  it('ends at the Hotbar', () => {
    expect(freeArea(laptop, [tabs(0), dock(1280), hotbar(742)], FIT_ROOM)).toEqual({ x: 0, y: 58, width: 1280, height: 684 })
  })

  it('ends at the Send box where that stands above the Hotbar', () => {
    const sendBox: Cover = { edge: 'bottom', box: { x: 860, y: 690, width: 410, height: 42 } }
    expect(freeArea(laptop, [tabs(452), dock(1280), hotbar(742), sendBox, column(800)], FIT_ROOM)).toEqual({ x: 452, y: 58, width: 828, height: 632 })
  })

  it('ends at what is open under the Dock, and starts at the Combat column', () => {
    expect(freeArea(laptop, [tabs(0), dock(1280), under(1280, 800)], FIT_ROOM)).toEqual({ x: 0, y: 58, width: 940, height: 742 })
    expect(freeArea(laptop, [tabs(452), dock(1280), under(1280, 800, 380), column(800)], FIT_ROOM)).toEqual({ x: 452, y: 58, width: 438, height: 742 })
  })

  const wide = [tabs(712), dock(1280), under(1280, 800), column(800, 702)]

  it('to fit the Map, leaves out a panel that would leave it a sliver', () => {
    expect(freeArea(laptop, wide, FIT_ROOM)).toEqual({ x: 0, y: 58, width: 940, height: 742 })
  })

  it('to keep a Token in sight, takes what little is left', () => {
    expect(freeArea(laptop, wide, SIGHT_ROOM)).toEqual({ x: 712, y: 58, width: 228, height: 742 })
  })
})

describe('the free area at 1920x1080', () => {
  it('has room beside every panel at once', () => {
    const covers = [tabs(452), dock(1920), under(1920, 1080), column(1080)]
    expect(freeArea(desktop, covers, FIT_ROOM)).toEqual({ x: 452, y: 58, width: 1128, height: 1022 })
  })

  it('ends at the Hotbar', () => {
    expect(freeArea(desktop, [hotbar(1022)], FIT_ROOM)).toEqual({ x: 0, y: 0, width: 1920, height: 1022 })
  })

  it('leaves out a panel that is closed, and so has no size', () => {
    expect(freeArea(desktop, [{ edge: 'right', box: { x: 0, y: 0, width: 0, height: 0 } }], FIT_ROOM)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 })
  })
})
