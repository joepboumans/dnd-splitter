import { describe, expect, it } from 'vitest'
import { clampFloat } from '../../../shared/floatRect'
import { floatingRoom } from './floatingRoom'

const view = { width: 1280, height: 800 }
const dock = { x: 958, y: 10, width: 312, height: 48 }
const least = { w: 280, h: 220 }

describe('the room of the windows floating over the Map', () => {
  it('is below the Dock, and left of what is open under it when asked', () => {
    expect(floatingRoom(view, dock, null)).toEqual({ x: 0, y: 66, width: 1280, height: 734 })
    expect(floatingRoom(view, dock, { x: 870, y: 68, width: 400, height: 600 })).toEqual({ x: 0, y: 66, width: 862, height: 734 })
    // Nothing open there.
    expect(floatingRoom(view, dock, { x: 1270, y: 68, width: 0, height: 0 }).width).toBe(1280)
  })

  it('a window put under the Dock or what is open there is shown below or beside it, its size kept while there is room', () => {
    const room = floatingRoom(view, dock, { x: 870, y: 68, width: 400, height: 600 })
    expect(clampFloat({ x: 940, y: -30, w: 330, h: 524 }, room, least)).toEqual({ x: 532, y: 66, w: 330, h: 524 })
    // In a window too low for it, the top stays in reach.
    expect(clampFloat({ x: 100, y: 200, w: 330, h: 524 }, floatingRoom({ width: 1280, height: 260 }, dock, null), least)).toEqual({ x: 100, y: 66, w: 330, h: 220 })
  })
})
