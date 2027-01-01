import { describe, expect, it } from 'vitest'
import type { Rect } from '../../../core/types'
import type { Room } from './freeArea'
import { boardSpot, freeSpot } from './freeSpot'

// Boxes as the panels are drawn at their default widths, at the two sizes every layout must fit (#377).
const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height })
/** The DM View with only the Dock, the Map tabs, the Hotbar and the Send box. */
const bare = (width: number, height: number): Room => ({
  window: { width, height },
  top: 66,
  panels: [rect(10, 10, 200, 40), rect(width - 294, 10, 284, 48), rect(width / 2 - 245, height - 58, 489, 48), rect(width - 290, height - 52, 280, 42)],
  wishedCorner: { x: width - 10, y: 68 },
})
const apart = (a: Rect, b: Rect) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y

describe('where a new window opens on an empty screen', () => {
  it('at its largest at the right, under the Dock', () => {
    expect(freeSpot(bare(1920, 1080), [])).toEqual(rect(1510, 68, 400, 560))
    expect(freeSpot(bare(1280, 800), [])).toEqual(rect(870, 68, 400, 560))
  })
})

describe('where a new window opens on a crowded screen', () => {
  /** Opens `count` windows after each other. */
  const opened = (room: Room, count: number) => {
    const windows: Rect[] = []
    for (let i = 0; i < count; i++) windows.push(freeSpot(room, windows))
    return windows
  }
  const column = (height: number) => rect(10, 10, 442, height - 20)

  it('beside the window that is there, at 1920x1080 three at their largest in a row', () => {
    expect(opened(bare(1920, 1080), 3)).toEqual([rect(1510, 68, 400, 560), rect(1100, 68, 400, 560), rect(690, 68, 400, 560)])
  })

  it('smaller where it must, never under 280x200, clear of every window and panel', () => {
    const { window, top, panels } = bare(1920, 1080)
    const room = { window, top, panels: [...panels, column(1080), rect(1580, 68, 330, 954)], wishedCorner: { x: 1570, y: 68 } }
    const windows = opened(room, 4)
    expect(windows.slice(0, 2)).toEqual([rect(1170, 68, 400, 560), rect(760, 68, 400, 560)])
    expect(windows[2].height).toBeLessThan(560)
    for (const [i, w] of windows.entries()) {
      expect(w.width).toBeGreaterThanOrEqual(280)
      expect(w.height).toBeGreaterThanOrEqual(200)
      for (const other of [...room.panels, ...windows.slice(0, i)]) expect(apart(w, other)).toBe(true)
    }
  })

  it('at 280x200 in a gap of just that size and a margin', () => {
    // A strip 300 px wide is left at the left edge, 220 px high.
    const room: Room = { window: { width: 1000, height: 700 }, top: 0, panels: [rect(300, 0, 700, 700), rect(0, 220, 300, 480)], wishedCorner: { x: 990, y: 68 } }
    expect(freeSpot(room, [])).toEqual(rect(10, 10, 280, 200))
  })

  it('against its neighbours, without the margin, before it overlaps one', () => {
    // 295 px is left beside a window: 280 fits, but not with 10 px on both sides.
    const other = rect(295, 0, 985, 800)
    const w = freeSpot({ window: { width: 1280, height: 800 }, top: 0, panels: [], wishedCorner: { x: 1270, y: 68 } }, [other])
    expect(w).toMatchObject({ width: 280, height: 200 })
    expect(apart(w, other)).toBe(true)
    expect(w.x).toBeGreaterThanOrEqual(0)
    // Smaller with the margin goes before larger without it.
    expect(freeSpot({ window: { width: 1000, height: 400 }, top: 0, panels: [], wishedCorner: { x: 990, y: 0 } }, [rect(325, 0, 675, 400)])).toEqual(rect(15, 10, 300, 260))
  })

  it('off the thing it was opened from where there is room, and near it, but never smaller for it', () => {
    // Under the pin is nearer than left of it.
    expect(freeSpot(bare(1280, 800), [], rect(1000, 100, 60, 40))).toEqual(rect(870, 150, 400, 560))
    expect(freeSpot(bare(1280, 800), [], rect(1000, 300, 60, 40))).toEqual(rect(590, 68, 400, 560))
    const tight: Room = { window: { width: 420, height: 580 }, top: 0, panels: [], wishedCorner: { x: 410, y: 10 } }
    expect(freeSpot(tight, [], rect(200, 200, 20, 20))).toEqual(rect(10, 10, 400, 560))
  })
})

describe('where a new window opens with the Vault open (#403)', () => {
  /** 1920x1080 with the Vault there. */
  const room = (vault: Rect): Room => {
    const now = bare(1920, 1080)
    return { ...now, panels: [...now.panels, vault], wishedCorner: { x: 1570, y: 68 }, beside: vault }
  }

  it('right beside it where it stands now, their tops in line', () => {
    // Where it first opens, at the right edge, and dragged to the left one.
    expect(freeSpot(room(rect(1580, 68, 330, 560)), [])).toEqual(rect(1170, 68, 400, 560))
    expect(freeSpot(room(rect(10, 120, 330, 560)), [])).toEqual(rect(350, 120, 400, 560))
  })

  it('at its other side, then next to the windows there, as it fills up around it', () => {
    const vault = rect(700, 200, 330, 560)
    const first = freeSpot(room(vault), [])
    expect(first).toEqual(rect(1040, 200, 400, 560))
    const second = freeSpot(room(vault), [first])
    expect(second).toEqual(rect(290, 200, 400, 560))
    expect(freeSpot(room(vault), [first, second])).toEqual(rect(1450, 200, 400, 560))
  })

  it('above or under it where there is no room beside it, and never smaller to be nearer', () => {
    // 1600 px wide: 160 px is left at each side, and 400x560 fits only under it.
    expect(freeSpot(room(rect(160, 68, 1600, 300)), [])).toMatchObject({ y: 378, width: 400, height: 560 })
    // 280 px is free right of it, enough for the smallest only.
    const kept = rect(640, 68, 1270, 560)
    expect(freeSpot(room(rect(10, 68, 330, 560)), [kept])).toMatchObject({ width: 340, height: 380, y: 638 })
  })

  it('beside its bar when it is folded, over it only when nothing fits', () => {
    expect(freeSpot(room(rect(10, 120, 330, 38)), [])).toEqual(rect(350, 120, 400, 560))
    const full: Room = { window: { width: 700, height: 500 }, top: 0, panels: [rect(10, 10, 680, 480)], wishedCorner: { x: 690, y: 68 }, beside: rect(10, 10, 680, 480) }
    expect(freeSpot(full, [])).toMatchObject({ width: 280, height: 200 })
  })
})

describe('where an item opened from a Vault that folded opens (#400)', () => {
  const room = (bar: Rect, more: Rect[] = []): Room => {
    const { window, top, panels } = bare(1280, 800)
    return { window, top, panels: [...panels, bar, ...more], wishedCorner: { x: bar.x + bar.width, y: bar.y + bar.height + 10 }, under: bar }
  }

  it('right under its bar, their right edges in line, as large as fits there', () => {
    expect(freeSpot(room(rect(940, 68, 330, 36)), [])).toEqual(rect(870, 114, 400, 560))
    // The Send box higher up: smaller under the bar, not larger beside it.
    expect(freeSpot(room(rect(940, 68, 330, 36), [rect(860, 600, 410, 42)]), [])).toEqual(rect(910, 114, 360, 440))
  })

  it('in line with the left edge of a bar at the left of the window', () => {
    expect(freeSpot(room(rect(10, 68, 330, 36)), [])).toEqual(rect(10, 114, 400, 560))
  })

  it('in a free spot near the bar where a window or the edge of the DM View is right under it', () => {
    const bar = rect(940, 68, 330, 36)
    const kept = rect(870, 114, 400, 560)
    expect(freeSpot(room(bar), [kept])).toEqual(rect(460, 114, 400, 560))
    const low = rect(500, 640, 330, 36)
    const place = freeSpot(room(low), [])
    expect(apart(place, low)).toBe(true)
    expect(place).toMatchObject({ width: 400, height: 560 })
  })
})

describe('where a new window opens when nothing fits', () => {
  const whole = (w: Rect, { window }: Room) => w.x >= 0 && w.y >= 0 && w.x + w.width <= window.width && w.y + w.height <= window.height
  /** The room between the Combat column and the Library at 1280x800, which one window fills. */
  const { window, top, panels } = bare(1280, 800)
  const narrow: Room = { window, top, panels: [...panels, rect(10, 10, 442, 780), rect(940, 68, 330, 674)], wishedCorner: { x: 930, y: 68 } }

  it('over other windows, never over a panel or off the screen, and never with its corner on another window’s', () => {
    const windows: Rect[] = []
    for (let i = 0; i < 6; i++) {
      const w = freeSpot(narrow, windows)
      expect(whole(w, narrow)).toBe(true)
      for (const panel of narrow.panels) expect(apart(w, panel)).toBe(true)
      for (const other of windows) expect(Math.max(Math.abs(w.x - other.x), Math.abs(w.y - other.y))).toBeGreaterThanOrEqual(10)
      windows.push(w)
    }
    // At its largest again: smaller would cover the others all the same.
    expect(windows[1]).toMatchObject({ width: 400, height: 560 })
  })

  it('where every other window’s title bar can still be got at', () => {
    // As at 1280x800 with the Combat column and the Library open: two windows overlap already.
    const others = [rect(463, 68, 400, 560), rect(387, 132, 400, 560)]
    const room: Room = { window, top, panels: [...panels, rect(10, 10, 367, 780), rect(873, 68, 380, 566)], wishedCorner: { x: 863, y: 68 } }
    const w = freeSpot(room, others)
    for (const { x, y, width } of others) {
      const bar = rect(x, y, width, 36)
      const covered = Math.max(0, Math.min(w.x + w.width, bar.x + bar.width) - Math.max(w.x, bar.x)) * Math.max(0, Math.min(w.y + w.height, bar.y + 36) - Math.max(w.y, bar.y))
      expect(bar.width * bar.height - covered).toBeGreaterThanOrEqual(30 * 36)
    }
  })

  it('over the least of the other windows', () => {
    const room: Room = { window: { width: 1000, height: 580 }, top: 0, panels: [], wishedCorner: { x: 990, y: 10 } }
    // 190 px is free at the left: too narrow for any size.
    expect(freeSpot(room, [rect(200, 10, 790, 560)])).toEqual(rect(10, 10, 400, 560))
  })

  it('whole on the screen, at its smallest, when the panels leave no room at all', () => {
    const room: Room = { window: { width: 700, height: 500 }, top: 0, panels: [rect(10, 10, 442, 480), rect(400, 10, 290, 480)], wishedCorner: { x: 690, y: 68 } }
    const w = freeSpot(room, [])
    expect(whole(w, room)).toBe(true)
    expect(w).toMatchObject({ width: 280, height: 200 })
    const tiny: Room = { window: { width: 290, height: 205 }, top: 0, panels: [], wishedCorner: { x: 280, y: 68 } }
    expect(whole(freeSpot(tiny, []), tiny)).toBe(true)
    expect(freeSpot(tiny, [])).toMatchObject({ width: 280, height: 200 })
  })
})

describe('where a Story Board first opens', () => {
  const least = { w: 420, h: 300 }
  const column = (height: number) => rect(10, 10, 442, height - 20)
  const vault = (x: number) => rect(x, 68, 330, 560)

  it('as high as the free area and two thirds of its width, at its left, so that the next window has room beside it', () => {
    expect(boardSpot(bare(1920, 1080), least)).toEqual(rect(10, 68, 1267, 944))
    expect(boardSpot(bare(1280, 800), least)).toEqual(rect(10, 68, 840, 664))
    expect(freeSpot(bare(1920, 1080), [boardSpot(bare(1920, 1080), least)])).toEqual(rect(1510, 68, 400, 560))
  })

  it('covers no panel, the Combat column and a tool’s options included', () => {
    for (const [width, height] of [[1920, 1080], [1280, 800]]) {
      const { panels, ...room } = bare(width, height)
      const crowded = [...panels, column(height), rect(width / 2 - 245, height - 158, 489, 90)]
      const spot = boardSpot({ ...room, panels: crowded }, least)
      for (const panel of crowded) expect(apart(spot, panel)).toBe(true)
      expect(spot.width).toBeGreaterThanOrEqual(420)
    }
  })

  it('may cover the Vault, but leaves it in sight where it can', () => {
    const beside = (x: number): Room => ({ ...bare(1920, 1080), panels: [...bare(1920, 1080).panels, vault(x)], beside: vault(x) })
    expect(boardSpot(beside(1580), least)).toEqual(rect(10, 68, 1267, 944))
    expect(boardSpot(beside(10), least)).toEqual(rect(643, 68, 1267, 944))
    // In the middle there is no such place.
    expect(boardSpot(beside(800), least)).toMatchObject({ width: 1267, height: 944 })
  })

  it('is never smaller than it can be used at, whole in the DM View', () => {
    const { panels, ...room } = bare(1280, 800)
    expect(boardSpot({ ...room, panels: [...panels, rect(10, 10, 800, 780)] }, least)).toEqual(rect(820, 68, 420, 664))
    expect(boardSpot({ ...room, panels: [...panels, rect(10, 10, 900, 780)] }, least)).toMatchObject({ x: 850, width: 420 })
  })
})
