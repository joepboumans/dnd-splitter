import { describe, expect, it } from 'vitest'
import { FIT_ROOM, freeArea, SIGHT_ROOM, type Cover } from './freeArea'

// Boxes as the panels are drawn at their default widths, at the two sizes every layout must fit (#377).
const laptop = { width: 1280, height: 800 }
const desktop = { width: 1920, height: 1080 }
const rail = (h: number): Cover => ({ edge: 'left', box: { x: 0, y: 0, width: 49, height: h } })
const column = (h: number, width = 442): Cover => ({ edge: 'left', box: { x: 59, y: 10, width, height: h - 20 } })
const tabs = (x: number): Cover => ({ edge: 'top', box: { x: x + 10, y: 10, width: 200, height: 40 } })
const right = (w: number, h: number, width = 330): Cover => ({ edge: 'right', box: { x: w - width, y: 0, width, height: h } })
const hotbar = (y: number): Cover => ({ edge: 'bottom', box: { x: 100, y, width: 489, height: 48 } })

describe('the free area at 1280x800', () => {
  it('is the whole window without panels', () => {
    expect(freeArea(laptop, [], FIT_ROOM)).toEqual({ x: 0, y: 0, width: 1280, height: 800 })
  })

  it('lies between the Tool Rail, the Map tabs and the right panel', () => {
    expect(freeArea(laptop, [rail(800), tabs(49), right(1280, 800)], FIT_ROOM)).toEqual({ x: 49, y: 50, width: 901, height: 750 })
  })

  it('ends at the Hotbar', () => {
    expect(freeArea(laptop, [rail(800), tabs(49), hotbar(742), right(1280, 800)], FIT_ROOM)).toEqual({ x: 49, y: 50, width: 901, height: 692 })
  })

  it('is narrower by the Combat column, and by a wider drawer', () => {
    expect(freeArea(laptop, [rail(800), tabs(501), right(1280, 800), column(800)], FIT_ROOM)).toEqual({ x: 501, y: 50, width: 449, height: 750 })
    expect(freeArea(laptop, [rail(800), tabs(501), right(1280, 800, 380), column(800)], FIT_ROOM)).toEqual({ x: 501, y: 50, width: 399, height: 750 })
  })

  const wide = [rail(800), tabs(761), right(1280, 800), column(800, 702)]

  it('to fit the Map, leaves out a panel that would leave it a sliver', () => {
    expect(freeArea(laptop, wide, FIT_ROOM)).toEqual({ x: 49, y: 50, width: 901, height: 750 })
  })

  it('to keep a Token in sight, takes what little is left', () => {
    expect(freeArea(laptop, wide, SIGHT_ROOM)).toEqual({ x: 761, y: 50, width: 189, height: 750 })
  })
})

describe('the free area at 1920x1080', () => {
  it('has room beside every panel at once', () => {
    const covers = [rail(1080), tabs(501), right(1920, 1080), column(1080)]
    expect(freeArea(desktop, covers, FIT_ROOM)).toEqual({ x: 501, y: 50, width: 1089, height: 1030 })
  })

  it('ends at the Hotbar', () => {
    expect(freeArea(desktop, [rail(1080), hotbar(1022)], FIT_ROOM)).toEqual({ x: 49, y: 0, width: 1871, height: 1022 })
  })

  it('leaves out a panel that is closed, and so has no size', () => {
    expect(freeArea(desktop, [{ edge: 'right', box: { x: 0, y: 0, width: 0, height: 0 } }], FIT_ROOM)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 })
  })
})
