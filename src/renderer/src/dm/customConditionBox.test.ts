import { describe, expect, it } from 'vitest'
import { matchingCustomConditions, moveHighlight } from './customConditionBox'

const saved = [{ name: 'Hexed', description: 'Cursed by the warlock' }, { name: 'Marked' }, { name: 'Hex-bound' }]

describe('the Custom Condition box', () => {
  it('suggests the saved Custom Conditions whose name contains what is typed, ignoring case', () => {
    expect(matchingCustomConditions('HE', saved).map((s) => s.name)).toEqual(['Hexed', 'Hex-bound'])
    expect(matchingCustomConditions('', saved)).toEqual(saved)
  })

  it('Up and Down move the highlight through the suggestions, wrapping round', () => {
    expect(moveHighlight(null, 1, 2)).toBe(0)
    expect(moveHighlight(0, 1, 2)).toBe(1)
    expect(moveHighlight(1, 1, 2)).toBe(0)
    expect(moveHighlight(null, -1, 2)).toBe(1)
    expect(moveHighlight(0, -1, 2)).toBe(1)
    expect(moveHighlight(null, 1, 0)).toBeNull()
  })
})
