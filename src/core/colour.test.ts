import { describe, expect, it } from 'vitest'
import { isHexColour } from './colour'

describe('isHexColour', () => {
  it('accepts #rrggbb only', () => {
    expect(isHexColour('#a0B1c2')).toBe(true)
    expect(isHexColour('#abc')).toBe(false)
    expect(isHexColour('red')).toBe(false)
    expect(isHexColour(null)).toBe(false)
  })
})
