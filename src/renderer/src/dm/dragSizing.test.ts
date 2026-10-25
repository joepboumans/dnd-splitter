import { describe, expect, it } from 'vitest'
import { draggedMarkerView, dragMarkerHandle, markerDragLabel, markerFromDrag, markerHandles, rectangleDragLabel } from './dragSizing'

const PPS = 100 // pixels per Square (5 ft)
const origin = { x: 1000, y: 1000 }

describe('markerFromDrag', () => {
  it('sets a sphere radius from drag length in 5 ft steps', () => {
    expect(markerFromDrag('sphere', origin, { x: 1400, y: 1000 }, PPS, false).sizeFt).toBe(20)
  })

  it('rounds the size to the nearest 5 ft', () => {
    expect(markerFromDrag('sphere', origin, { x: 1000, y: 1260 }, PPS, false).sizeFt).toBe(15)
    expect(markerFromDrag('sphere', origin, { x: 1000, y: 1240 }, PPS, false).sizeFt).toBe(10)
  })

  it('never makes a marker smaller than 5 ft', () => {
    expect(markerFromDrag('cube', origin, { x: 1010, y: 1000 }, PPS, false).sizeFt).toBe(5)
  })

  it('points a cone the way it is dragged, clockwise from right, in 15° steps', () => {
    expect(markerFromDrag('cone', origin, { x: 1300, y: 1300 }, PPS, false).rotation).toBe(45)
    expect(markerFromDrag('cone', origin, { x: 1000, y: 1400 }, PPS, false).rotation).toBe(90)
    // 50° snaps to 45°, 53° to 60°.
    const at = (deg: number) => ({ x: 1000 + 400 * Math.cos((deg * Math.PI) / 180), y: 1000 + 400 * Math.sin((deg * Math.PI) / 180) })
    expect(markerFromDrag('line', origin, at(50), PPS, false).rotation).toBe(45)
    expect(markerFromDrag('cube', origin, at(53), PPS, false).rotation).toBe(60)
  })

  it('rotates freely, to the nearest degree, while Shift is held', () => {
    const at50 = { x: 1000 + 400 * Math.cos((50 * Math.PI) / 180), y: 1000 + 400 * Math.sin((50 * Math.PI) / 180) }
    expect(markerFromDrag('cone', origin, at50, PPS, true).rotation).toBe(50)
  })

  it('ignores drag direction for a sphere', () => {
    expect(markerFromDrag('sphere', origin, { x: 1300, y: 1300 }, PPS, false).rotation).toBe(0)
  })

  it('gives rotations between 0° and 360°', () => {
    expect(markerFromDrag('cone', origin, { x: 1000, y: 600 }, PPS, false).rotation).toBe(270)
    expect(markerFromDrag('cone', origin, { x: 1400, y: 990 }, PPS, false).rotation).toBe(0)
  })
})

describe('markerDragLabel', () => {
  it('shows size in feet and Squares, and the angle', () => {
    expect(markerDragLabel('cone', { sizeFt: 20, rotation: 45 })).toBe('20 ft · 4 sq · 45°')
  })

  it('leaves out the angle for a sphere', () => {
    expect(markerDragLabel('sphere', { sizeFt: 15, rotation: 0 })).toBe('15 ft · 3 sq')
  })
})

describe('rectangleDragLabel', () => {
  const calibration = { pixelsPerSquare: 100, offsetX: 30, offsetY: 10 }

  it('shows Squares across × down between the Grid corners the drag snaps to', () => {
    expect(rectangleDragLabel({ x: 40, y: 20 }, { x: 260, y: 590 }, calibration)).toBe('2 × 6')
  })

  it('does not care which way the drag goes', () => {
    expect(rectangleDragLabel({ x: 530, y: 410 }, { x: 330, y: 10 }, calibration)).toBe('2 × 4')
  })
})

const placed = (kind: 'sphere' | 'cone' | 'line' | 'cube', sizeFt: number, rotation = 0) => ({ kind, origin, sizeFt, rotation, widthFt: 5 })
const degrees = (deg: number, distance: number) => ({
  x: origin.x + distance * Math.cos((deg * Math.PI) / 180),
  y: origin.y + distance * Math.sin((deg * Math.PI) / 180),
})

describe('markerHandles', () => {
  it('puts the size handle at the far end, straight out from the Origin', () => {
    expect(markerHandles(placed('cone', 20), PPS)).toEqual([{ handle: 'size', at: { x: 1400, y: 1000 } }])
    expect(markerHandles(placed('cube', 10, 90), PPS)[0].at).toEqual({ x: 1000, y: 1200 })
    const lineEnd = markerHandles(placed('line', 30, 45), PPS)[0].at
    expect(lineEnd.x).toBeCloseTo(degrees(45, 600).x)
    expect(lineEnd.y).toBeCloseTo(degrees(45, 600).y)
  })

  it('puts a sphere handle on its edge, to the right of the Origin', () => {
    expect(markerHandles(placed('sphere', 15), PPS)).toEqual([{ handle: 'size', at: { x: 1300, y: 1000 } }])
  })

  it('gives a Line a width handle at the middle of one long side', () => {
    const line = { ...placed('line', 30), widthFt: 10 }
    expect(markerHandles(line, PPS)).toEqual([
      { handle: 'size', at: { x: 1600, y: 1000 } },
      { handle: 'width', at: { x: 1300, y: 1100 } },
    ])
    const turned = markerHandles({ ...placed('line', 20, 90), widthFt: 10 }, PPS)[1].at
    expect(turned.x).toBeCloseTo(900)
    expect(turned.y).toBeCloseTo(1200)
  })

  it('gives only a Line a width handle', () => {
    for (const kind of ['sphere', 'cone', 'cube'] as const) expect(markerHandles(placed(kind, 20), PPS).map((h) => h.handle)).toEqual(['size'])
  })
})

describe('dragMarkerHandle', () => {
  it('sets size and direction from the Origin to the handle, as dragging out does', () => {
    const dragged = dragMarkerHandle(placed('cone', 20), 'size', { x: 1000, y: 1300 }, PPS, false)

    expect(dragged.changes).toEqual({ sizeFt: 15, rotation: 90 })
    expect(dragged.label).toBe('15 ft · 3 sq · 90°')
  })

  it('snaps size to 5 ft and rotation to 15°, or rotates freely with Shift', () => {
    expect(dragMarkerHandle(placed('line', 30), 'size', degrees(50, 590), PPS, false).changes).toEqual({ sizeFt: 30, rotation: 45 })
    expect(dragMarkerHandle(placed('line', 30), 'size', degrees(50, 590), PPS, true).changes).toEqual({ sizeFt: 30, rotation: 50 })
  })

  it('never makes a marker smaller than 5 ft, even dragged onto its Origin', () => {
    expect(dragMarkerHandle(placed('cube', 20, 45), 'size', origin, PPS, false).changes.sizeFt).toBe(5)
  })

  it('changes only the radius of a sphere', () => {
    const dragged = dragMarkerHandle(placed('sphere', 20), 'size', { x: 1000, y: 1240 }, PPS, false)

    expect(dragged.changes).toEqual({ sizeFt: 10 })
    expect(dragged.label).toBe('10 ft · 2 sq')
  })

  it('gives back the same size and direction when the handle is dropped where it was', () => {
    for (const marker of [placed('cone', 15, 300), placed('line', 60, 135), placed('cube', 5, 0)]) {
      const [{ handle, at }] = markerHandles(marker, PPS)
      expect(dragMarkerHandle(marker, handle, at, PPS, false).changes).toEqual({ sizeFt: marker.sizeFt, rotation: marker.rotation })
    }
  })
})

describe('dragMarkerHandle on a Line\'s width handle', () => {
  const across = (rotation: number, along: number, side: number) => ({
    x: origin.x + along * Math.cos((rotation * Math.PI) / 180) - side * Math.sin((rotation * Math.PI) / 180),
    y: origin.y + along * Math.sin((rotation * Math.PI) / 180) + side * Math.cos((rotation * Math.PI) / 180),
  })

  it('sets the width to twice the distance from the centre line, changing nothing else', () => {
    const dragged = dragMarkerHandle(placed('line', 30), 'width', { x: 1300, y: 1100 }, PPS, false)

    expect(dragged.changes).toEqual({ widthFt: 10 })
    expect(dragged.label).toBe('10 ft wide')
  })

  it('snaps the width to 5 ft steps', () => {
    // 1.2 Squares out is 2.4 Squares wide, 10 ft; 1.3 Squares out is 2.6 Squares wide, 15 ft.
    expect(dragMarkerHandle(placed('line', 30), 'width', { x: 1300, y: 1120 }, PPS, false).changes).toEqual({ widthFt: 10 })
    expect(dragMarkerHandle(placed('line', 30), 'width', { x: 1300, y: 1130 }, PPS, false).changes).toEqual({ widthFt: 15 })
  })

  it('never makes a Line narrower than 5 ft, even dragged onto its centre line', () => {
    expect(dragMarkerHandle(placed('line', 30), 'width', { x: 1300, y: 1000 }, PPS, false).changes).toEqual({ widthFt: 5 })
  })

  it('gives the same width from either side of the centre line', () => {
    expect(dragMarkerHandle(placed('line', 30), 'width', { x: 1300, y: 800 }, PPS, false).changes).toEqual({ widthFt: 20 })
  })

  it('only counts the distance across the Line, at any rotation', () => {
    for (const rotation of [0, 37, 90, 200, 315]) {
      const line = placed('line', 30, rotation)
      expect(dragMarkerHandle(line, 'width', across(rotation, 450, 150), PPS, false).changes).toEqual({ widthFt: 15 })
      expect(dragMarkerHandle(line, 'width', across(rotation, -200, -250), PPS, true).changes).toEqual({ widthFt: 25 })
    }
  })

  it('gives back the same width when the handle is dropped where it was', () => {
    for (const marker of [{ ...placed('line', 60, 135), widthFt: 15 }, placed('line', 5, 290)]) {
      const width = markerHandles(marker, PPS).find((h) => h.handle === 'width')!
      expect(dragMarkerHandle(marker, 'width', width.at, PPS, false).changes).toEqual({ widthFt: marker.widthFt })
    }
  })
})

describe('draggedMarkerView', () => {
  const cone = { id: 'm1', ...placed('cone', 10), colour: '#ff0000', label: 'Fire', hiddenFromPlayers: false, outline: [] }

  it('redraws a dragged Effect Marker with its new size, direction and Origin', () => {
    const view = draggedMarkerView(cone, { sizeFt: 20, rotation: 90, origin: { x: 500, y: 500 } }, PPS)

    expect(view).toMatchObject({ id: 'm1', label: 'Fire', sizeFt: 20, rotation: 90, origin: { x: 500, y: 500 } })
    expect(view.outline.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }))).toEqual([
      { x: 500, y: 500 },
      { x: 700, y: 900 },
      { x: 300, y: 900 },
    ])
  })

  it('gives a sphere its new radius in Map pixels', () => {
    const sphere = { ...cone, kind: 'sphere' as const, radiusPx: 200 }

    expect(draggedMarkerView(sphere, { sizeFt: 15 }, PPS)).toMatchObject({ radiusPx: 300, outline: [] })
  })
})
