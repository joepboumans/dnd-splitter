import { describe, expect, it } from 'vitest'
import { concentrationSaveDc } from './concentration'

describe('the Concentration save DC', () => {
  it('is half the damage, rounded down, but never below 10', () => {
    expect(concentrationSaveDc(5)).toBe(10)
    expect(concentrationSaveDc(30)).toBe(15)
    expect(concentrationSaveDc(21)).toBe(10)
    expect(concentrationSaveDc(24)).toBe(12)
    expect(concentrationSaveDc(25)).toBe(12)
  })
})
