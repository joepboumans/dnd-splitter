import { describe, expect, it } from 'vitest'
import { hotbarPlace, optionsPlace, paddingAround } from './hotbarPlace'

describe('where the Hotbar stands', () => {
  it('is the middle of the window, whatever the room beside a panel', () => {
    expect(hotbarPlace(1400, { left: 0, width: 1400 })).toEqual({ beside: true, middle: 700 })
    expect(hotbarPlace(1920, { left: 489, width: 1431 })).toEqual({ beside: true, middle: 471 })
  })

  it('moves aside for the Send box, and for a wide panel on the left', () => {
    expect(hotbarPlace(1280, { left: 0, width: 1280 })).toEqual({ beside: true, middle: 609.5 })
    expect(hotbarPlace(1280, { left: 340, width: 940 })).toEqual({ beside: true, middle: 269.5 })
  })

  it('has the Dock’s column, with the Send box, above it where they do not fit side by side', () => {
    expect(hotbarPlace(1280, { left: 440, width: 840 })).toEqual({ beside: false, middle: 254.5 })
    expect(hotbarPlace(1280, { left: 49, width: 901 })).toEqual({ beside: false, middle: 591 })
  })

  it('takes all of a room too narrow for one row', () => {
    expect(hotbarPlace(1280, { left: 489, width: 461 })).toEqual({ beside: false, middle: 230.5 })
  })
})

describe('where what sits above the Hotbar stands', () => {
  it('is over the middle of the Hotbar, as wide', () => {
    expect(optionsPlace(640, 1500, 0)).toEqual({ beside: true, left: 395.5, width: 489 })
  })

  it('moves left of what is open under the Dock, and is narrower where that leaves less', () => {
    expect(optionsPlace(254.5, 812, 452)).toEqual({ beside: true, left: 10, width: 340 })
    expect(optionsPlace(640, 1500, 700)).toEqual({ beside: true, left: 301, width: 489 })
  })

  it('is narrower beside the Send box, which goes above it only where it cannot be', () => {
    const { beside, left, width } = optionsPlace(254.5, 740, 0)
    expect({ beside, left }).toEqual({ beside: true, left: 10 })
    expect(width).toBeLessThan(489)
    expect(optionsPlace(254.5, 552, 0)).toEqual({ beside: false, left: 10, width: 489 })
  })

  it('keeps room for its controls, reaching out to the left', () => {
    expect(optionsPlace(254.5, 812, 652)).toEqual({ beside: true, left: -130, width: 280 })
  })
})

describe('the padding that puts it there', () => {
  it('is wider on the side it moves away from', () => {
    expect(paddingAround(600, 1000)).toEqual({ paddingLeft: 210, paddingRight: 10 })
    expect(paddingAround(400, 1000)).toEqual({ paddingLeft: 10, paddingRight: 210 })
  })
})
