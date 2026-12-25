import { describe, expect, it } from 'vitest'
import { hotbarPlace, paddingAround } from './hotbarPlace'

describe('where the Hotbar stands', () => {
  it('is the middle of the window, whatever the room beside a panel', () => {
    expect(hotbarPlace(1280, { left: 0, width: 1280 })).toEqual({ beside: true, middle: 640 })
    expect(hotbarPlace(1920, { left: 489, width: 1431 })).toEqual({ beside: true, middle: 471 })
  })

  it('moves aside for the right-hand column, and for a wide panel on the left', () => {
    expect(hotbarPlace(1280, { left: 49, width: 901 })).toEqual({ beside: true, middle: 346.5 })
    expect(hotbarPlace(1280, { left: 440, width: 840 })).toEqual({ beside: true, middle: 254.5 })
  })

  it('moves aside for the docked detail window', () => {
    expect(hotbarPlace(1920, { left: 489, width: 1431 }, 401)).toEqual({ beside: true, middle: 655.5 })
  })

  it('has the right-hand column above it where they do not fit side by side', () => {
    expect(hotbarPlace(1280, { left: 489, width: 791 })).toEqual({ beside: false, middle: 254.5 })
    expect(hotbarPlace(1280, { left: 49, width: 901 }, 401)).toEqual({ beside: false, middle: 591 })
  })

  it('takes all of a room too narrow for one row', () => {
    expect(hotbarPlace(1280, { left: 489, width: 461 })).toEqual({ beside: false, middle: 230.5 })
  })
})

describe('the padding that puts it there', () => {
  it('is wider on the side it moves away from', () => {
    expect(paddingAround(600, 1000)).toEqual({ paddingLeft: 210, paddingRight: 10 })
    expect(paddingAround(400, 1000)).toEqual({ paddingLeft: 10, paddingRight: 210 })
  })
})
