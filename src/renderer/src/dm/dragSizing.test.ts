import { describe, expect, it } from 'vitest'
import { markerDragLabel, markerFromDrag, rectangleDragLabel } from './dragSizing'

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
