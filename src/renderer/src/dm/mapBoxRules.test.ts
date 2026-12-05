import { describe, expect, it } from 'vitest'
import { mapBoxDocks } from './mapBoxRules'

describe('the Map box beside the Send box', () => {
  it('floats when the Map column has room for it between the Send box and the left edge', () => {
    expect(mapBoxDocks(1200, 280)).toBe(false)
  })

  it('docks under the Map when centred it would reach the Send box', () => {
    expect(mapBoxDocks(900, 280)).toBe(true)
  })

  it('floats in a narrower Map column beside the pill', () => {
    expect(mapBoxDocks(900, 200)).toBe(false)
  })

  it('floats wherever it fits when there is no Send box', () => {
    expect(mapBoxDocks(460, 0)).toBe(false)
  })
})
