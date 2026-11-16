import { describe, expect, it } from 'vitest'
import type { AreaView, Point } from '../../../core/types'
import { areaAt, areaCovers } from './areaHit'

const map = { x: 0, y: 0, width: 1000, height: 1000 }
const square = (x: number, y: number, size: number): Point[] => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
]
const area = (id: string, points: Point[], inverse = false): AreaView => ({
  id,
  name: id,
  revealed: false,
  inverse,
  shapes: [{ id: `${id}-shape`, kind: 'rectangle', points }],
})

const tavern = area('tavern', square(200, 200, 400))
const outside = area('outside', square(200, 200, 400), true)

describe('areaCovers', () => {
  it('covers the inside of a normal Area', () => {
    expect(areaCovers(tavern, { x: 300, y: 300 }, map)).toBe(true)
    expect(areaCovers(tavern, { x: 100, y: 100 }, map)).toBe(false)
  })

  it('covers the Map outside the Shapes of an Inverse Area, but not beyond the Map edge', () => {
    expect(areaCovers(outside, { x: 100, y: 100 }, map)).toBe(true)
    expect(areaCovers(outside, { x: 300, y: 300 }, map)).toBe(false)
    expect(areaCovers(outside, { x: -10, y: 100 }, map)).toBe(false)
    expect(areaCovers(outside, { x: 100, y: 1010 }, map)).toBe(false)
  })

  it('leaves out every Shape of an Inverse Area', () => {
    const twoBuildings: AreaView = { ...outside, shapes: [...outside.shapes, { id: 's2', kind: 'rectangle', points: square(700, 700, 100) }] }
    expect(areaCovers(twoBuildings, { x: 750, y: 750 }, map)).toBe(false)
    expect(areaCovers(twoBuildings, { x: 650, y: 650 }, map)).toBe(true)
  })
})

describe('areaAt', () => {
  it('picks a normal Area over an Inverse Area, whatever the list order', () => {
    const shed = area('shed', square(700, 700, 100))
    expect(areaAt([shed, outside], { x: 750, y: 750 }, [], map)).toBe('shed')
    expect(areaAt([outside, shed], { x: 750, y: 750 }, [], map)).toBe('shed')
  })

  it('picks a normal Area over a selected Inverse Area', () => {
    const shed = area('shed', square(700, 700, 100))
    expect(areaAt([shed, outside], { x: 750, y: 750 }, ['outside'], map)).toBe('shed')
  })

  it('picks the Inverse Area outside its Shapes', () => {
    expect(areaAt([tavern, outside], { x: 100, y: 100 }, [], map)).toBe('outside')
    expect(areaAt([tavern, outside], { x: 300, y: 300 }, [], map)).toBe('tavern')
  })

  it('among Inverse Areas, prefers a selected one, then the topmost', () => {
    const wider = area('wider', square(100, 100, 600), true)
    expect(areaAt([outside, wider], { x: 50, y: 50 }, [], map)).toBe('wider')
    expect(areaAt([outside, wider], { x: 50, y: 50 }, ['outside'], map)).toBe('outside')
  })

  it('finds nothing beyond the Map edge or where no Area is', () => {
    expect(areaAt([outside], { x: -50, y: 50 }, [], map)).toBeNull()
    expect(areaAt([tavern], { x: 50, y: 50 }, [], map)).toBeNull()
  })
})
