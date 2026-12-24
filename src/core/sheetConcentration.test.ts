import { describe, expect, it } from 'vitest'
import { sheetConcentration } from './sheetConcentration'

describe('the concentration a sheet’s duration gives (#442)', () => {
  it.each([
    ['Conc, 1 rnd', 1],
    ['Conc, 1 min', 10],
    ['Conc, 10 min', 100],
    ['conc., 1 minute', 10],
    ['Conc, up to 1 min', 10],
    ['Concentration, up to 1 minute', 10],
    ['Concentration, up to 3 rounds', 3],
  ])('%s ends by itself after %i Rounds', (duration, rounds) => {
    expect(sheetConcentration(duration)).toEqual({ rounds })
  })

  it.each(['Conc, 1 h', 'Conc, 8 h', 'Concentration, up to 1 hour', 'Conc, 1 day', 'Conc', 'Concentration', 'Conc, special', 'Conc, 0 min', 'Conc, 1 min/SL', 'Conc, 1-10 min', 'Conc, 99999999999999999999 min'])(
    '%s has no end of its own',
    (duration) => {
      expect(sheetConcentration(duration)).toEqual({})
    },
  )

  it.each([null, '', 'Instantaneous', '1 min', 'Up to 1 minute', '8 h', 'Concealed, 1 min'])('%s is no concentration', (duration) => {
    expect(sheetConcentration(duration)).toBeNull()
  })
})
