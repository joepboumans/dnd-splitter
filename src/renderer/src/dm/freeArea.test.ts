import { describe, expect, it } from 'vitest'
import { FIT_ROOM, freeArea, SIGHT_ROOM, type Cover } from './freeArea'

// Boxes as the panels are drawn at their default widths, at the two sizes every layout must fit (#377).
const laptop = { width: 1280, height: 800 }
const desktop = { width: 1920, height: 1080 }
const rail = (h: number): Cover => ({ edge: 'left', box: { x: 0, y: 0, width: 49, height: h } })
const tracker = (h: number): Cover => ({ edge: 'left', box: { x: 49, y: 0, width: 440, height: h } })
const details = (h: number): Cover => ({ edge: 'left', box: { x: 490, y: 35, width: 401, height: h - 35 } })
const tabs = (x: number, width: number): Cover => ({ edge: 'top', box: { x, y: 0, width, height: 35 } })
const right = (w: number, h: number, width = 330): Cover => ({ edge: 'right', box: { x: w - width, y: 0, width, height: h } })
const hotbar = (y: number): Cover => ({ edge: 'bottom', box: { x: 100, y, width: 489, height: 48 } })
const turnBox = (right: number): Cover => ({ edge: 'right', box: { x: right - 290, y: 45, width: 280, height: 400 } })

describe('the free area at 1280x800', () => {
  it('is the whole window without panels', () => {
    expect(freeArea(laptop, [], FIT_ROOM)).toEqual({ x: 0, y: 0, width: 1280, height: 800 })
  })

  it('lies between the Tool Rail, the Map tabs and the right panel', () => {
    expect(freeArea(laptop, [rail(800), tabs(49, 901), right(1280, 800)], FIT_ROOM)).toEqual({ x: 49, y: 35, width: 901, height: 765 })
  })

  it('ends at the Hotbar', () => {
    expect(freeArea(laptop, [rail(800), tabs(49, 901), hotbar(742), right(1280, 800)], FIT_ROOM)).toEqual({ x: 49, y: 35, width: 901, height: 707 })
  })

  it('is narrower by the Combat Tracker, and by a wider drawer', () => {
    expect(freeArea(laptop, [rail(800), tracker(800), tabs(489, 461), right(1280, 800)], FIT_ROOM)).toEqual({ x: 489, y: 35, width: 461, height: 765 })
    expect(freeArea(laptop, [rail(800), tracker(800), tabs(489, 411), right(1280, 800, 380)], FIT_ROOM)).toEqual({ x: 489, y: 35, width: 411, height: 765 })
  })

  const all = [rail(800), tracker(800), tabs(489, 461), right(1280, 800), details(800)]

  it('to fit the Map, leaves out a panel that would leave it a sliver', () => {
    expect(freeArea(laptop, all, FIT_ROOM)).toEqual({ x: 489, y: 35, width: 461, height: 765 })
  })

  it('to keep a Token in sight, takes what little is left', () => {
    expect(freeArea(laptop, all, SIGHT_ROOM)).toEqual({ x: 891, y: 35, width: 59, height: 765 })
  })
})

describe('the free area at 1920x1080', () => {
  it('has room beside every panel at once', () => {
    const covers = [rail(1080), tracker(1080), tabs(489, 1101), right(1920, 1080), details(1080)]
    expect(freeArea(desktop, covers, FIT_ROOM)).toEqual({ x: 891, y: 35, width: 699, height: 1045 })
    expect(freeArea(desktop, [...covers, turnBox(1590)], FIT_ROOM)).toEqual({ x: 891, y: 35, width: 409, height: 1045 })
  })

  it('ends at the Hotbar', () => {
    expect(freeArea(desktop, [rail(1080), hotbar(1022)], FIT_ROOM)).toEqual({ x: 49, y: 0, width: 1871, height: 1022 })
  })

  it('leaves out a panel that is closed, and so has no size', () => {
    expect(freeArea(desktop, [{ edge: 'right', box: { x: 0, y: 0, width: 0, height: 0 } }], FIT_ROOM)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 })
  })
})
