import { describe, expect, it } from 'vitest'
import { keepViewInColumn, keepViewOnPage, returnViewToColumn } from './stableView'

const world = { x: 40, y: 25 }
const start = { left: 48, top: 44 }

describe('keeping the view the DM panned or zoomed when the canvas moves or changes size', () => {
  it('keeps the Map as far from the column\'s left edge when the Combat Tracker pushes the canvas right, and back', () => {
    const opened = { left: 428, top: 44 }
    expect(keepViewInColumn(world, start, opened)).toEqual({ x: 40, y: 25 })
    expect(keepViewInColumn(world, opened, start)).toEqual({ x: 40, y: 25 })
  })

  it('moves the Map up when something above pushes the canvas down, so it stays where it was on the page', () => {
    expect(keepViewInColumn(world, start, { left: 48, top: 90 })).toEqual({ x: 40, y: -21 })
  })

  it('leaves the Map where it is when only the far edges move, as on a window resize or a wider right panel', () => {
    expect(keepViewInColumn(world, start, { left: 48, top: 44 })).toEqual({ x: 40, y: 25 })
  })
})

describe('holding the Map still on the page while the DM presses on it', () => {
  it('moves the Map left by the width of the window that docks beside it mid-drag', () => {
    expect(keepViewOnPage(world, start, { left: 428, top: 44 })).toEqual({ x: -340, y: 25 })
  })

  it('moves the Map up when something above pushes the canvas down', () => {
    expect(keepViewOnPage(world, start, { left: 48, top: 90 })).toEqual({ x: 40, y: -21 })
  })
})

describe('giving a held view back to its column', () => {
  const docked = { left: 428, top: 90 }

  it('puts the Map as far from the column\'s left edge as it was before the hold', () => {
    expect(returnViewToColumn({ x: -340, y: -21 }, start, docked)).toEqual({ x: 40, y: -21 })
  })

  it('ends where the view would be without a hold', () => {
    expect(returnViewToColumn(keepViewOnPage(world, start, docked), start, docked)).toEqual(keepViewInColumn(world, start, docked))
  })
})
