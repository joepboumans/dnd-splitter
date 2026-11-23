import { describe, expect, it } from 'vitest'
import { customConditionOnEnter, matchingCustomConditions, moveHighlight } from './customConditionBox'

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

  it('Enter adds the highlighted suggestion', () => {
    const matching = matchingCustomConditions('he', saved)
    expect(customConditionOnEnter('he', matching, 1)).toEqual({ saved: { name: 'Hex-bound' } })
  })

  it('Enter with nothing highlighted adds the saved one of exactly that name, else the typed name as new', () => {
    expect(customConditionOnEnter(' hexed ', matchingCustomConditions(' hexed ', saved), null)).toEqual({ saved: saved[0] })
    expect(customConditionOnEnter(' he ', matchingCustomConditions(' he ', saved), null)).toEqual({ typed: 'he' })
    expect(customConditionOnEnter('  ', saved, null)).toBeNull()
  })
})
