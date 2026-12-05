import { describe, expect, it } from 'vitest'
import { mapBoxDocks } from './mapBoxRules'

describe("the Map box beside the Map's right-hand column", () => {
  it('floats when the Map has room for it between the column and the left edge', () => {
    expect(mapBoxDocks(1200, 280)).toBe(false)
  })

  it('docks under the Map when centred it would reach the column', () => {
    expect(mapBoxDocks(900, 280)).toBe(true)
  })

  it('floats in a narrower Map beside a column that holds only the pill', () => {
    expect(mapBoxDocks(900, 200)).toBe(false)
  })

  it('floats wherever it fits when the column is empty', () => {
    expect(mapBoxDocks(460, 0)).toBe(false)
  })
})
