import { describe, expect, it } from 'vitest'
import { anyRotation, grownExtent, sameRect } from './extent'

const map = { width: 1000, height: 600 }

describe('grownExtent', () => {
  it('starts half the longer side past every edge', () => {
    expect(grownExtent(null, map, null)).toEqual({ x: -500, y: -500, width: 2000, height: 1600 })
  })

  it('grows in whole steps to take in what can be seen, and never shrinks', () => {
    const grown = grownExtent(null, map, { x: -700, y: 0, width: 100, height: 100 })
    expect(grown).toEqual({ x: -1000, y: -500, width: 2500, height: 1600 })
    expect(grownExtent(grown, map, { x: 0, y: 0, width: 10, height: 10 })).toEqual(grown)
    expect(grownExtent(grown, map, { x: 0, y: 0, width: 1700, height: 10 })).toEqual({ x: -1000, y: -500, width: 3000, height: 1600 })
  })

  it('stops four steps past the Map edge', () => {
    expect(grownExtent(null, map, { x: -1e6, y: -1e6, width: 3e6, height: 3e6 })).toEqual({ x: -2000, y: -2000, width: 5000, height: 4600 })
  })
})

describe('anyRotation', () => {
  it('is the square around the centre whose side is the diagonal', () => {
    expect(anyRotation({ x: 0, y: 0, width: 60, height: 80 })).toEqual({ x: -20, y: -10, width: 100, height: 100 })
  })
})

describe('sameRect', () => {
  it('compares by value', () => {
    expect(sameRect({ x: 1, y: 2, width: 3, height: 4 }, { x: 1, y: 2, width: 3, height: 4 })).toBe(true)
    expect(sameRect({ x: 1, y: 2, width: 3, height: 4 }, null)).toBe(false)
  })
})
