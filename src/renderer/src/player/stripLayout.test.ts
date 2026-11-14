import { describe, expect, it } from 'vitest'
import { stripLayout } from './stripLayout'

const starts = (cards: { start: number }[]) => cards.map((c) => c.start)
const fullSize = (cards: { full: boolean }[]) => cards.flatMap((c, i) => (c.full ? [i] : []))

describe('laying out the Turn Order Strip', () => {
  it('puts every card full-size one after another when they all fit', () => {
    const cards = stripLayout({ count: 3, activeIndex: 1, lengthPx: 400, cardPx: 100 })
    expect(starts(cards)).toEqual([0, 100, 200])
    expect(fullSize(cards)).toEqual([0, 1, 2])
  })

  it('when full, shows the active card a quarter of the way in, with the one before and the next two full-size', () => {
    const cards = stripLayout({ count: 12, activeIndex: 5, lengthPx: 800, cardPx: 100 })

    expect(fullSize(cards)).toEqual([4, 5, 6, 7])
    expect(starts(cards).slice(4, 8)).toEqual([100, 200, 300, 400])
  })

  it('stacks the rest like cards: each overlaps the next, all on the strip, the full-size ones on top', () => {
    const cards = stripLayout({ count: 12, activeIndex: 5, lengthPx: 800, cardPx: 100 })

    // Cards 0-3 share the 100 px before the full-size ones, 25 px of each showing; cards 8-11 share the last 300 px.
    expect(starts(cards).slice(0, 4)).toEqual([0, 25, 50, 75])
    expect(starts(cards).slice(8)).toEqual([475, 550, 625, 700])
    for (const c of cards) {
      expect(c.start).toBeGreaterThanOrEqual(0)
      expect(c.start + 100).toBeLessThanOrEqual(800)
    }
    const z = cards.map((c) => c.z)
    // Each stacked card lies under its neighbour nearer the active one; the active card is topmost.
    expect(z[0]).toBeLessThan(z[3])
    expect(z[3]).toBeLessThan(z[4])
    expect(z[11]).toBeLessThan(z[8])
    expect(z[8]).toBeLessThan(z[7])
    expect(Math.max(...z)).toBe(z[5])
  })

  it('starts the full-size cards at the strip start when nothing is before them', () => {
    const cards = stripLayout({ count: 10, activeIndex: 0, lengthPx: 600, cardPx: 100 })

    expect(fullSize(cards)).toEqual([0, 1, 2])
    expect(starts(cards).slice(0, 3)).toEqual([0, 100, 200])
    expect(cards.at(-1)!.start).toBeCloseTo(500)
  })

  it('ends the full-size cards at the strip end on the last turns', () => {
    const cards = stripLayout({ count: 10, activeIndex: 9, lengthPx: 600, cardPx: 100 })

    expect(fullSize(cards)).toEqual([8, 9])
    expect(starts(cards).slice(8)).toEqual([400, 500])
    expect(cards[0].start).toBe(0)
  })
})
