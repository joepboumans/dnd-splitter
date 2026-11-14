import { describe, expect, it } from 'vitest'
import { handLayout } from './stripLayout'

const starts = (hand: { cards: { start: number }[] }) => hand.cards.map((c) => c.start)

// At 100 px per inch a card is 125 px wide and 150 px deep, 75 px of it on the screen; the Round card is 75 px wide.
describe('laying out the Turn Order Strip as a hand of cards', () => {
  it('sizes every card from Table Scale: 1.25 in wide, 1.5 in deep, half of it showing', () => {
    expect(handLayout({ count: 3, activeIndex: 0, lengthPx: 2000, inchPx: 100, flipped: false }).card).toEqual({ width: 125, depth: 150, shown: 75 })
    expect(handLayout({ count: 3, activeIndex: 0, lengthPx: 2000, inchPx: 40, flipped: false }).card).toEqual({ width: 50, depth: 60, shown: 30 })
  })

  it('when the hand fits, starts with the Round card and overlaps each card on the one before by 10%', () => {
    const hand = handLayout({ count: 3, activeIndex: 1, lengthPx: 2000, inchPx: 100, flipped: false })

    expect(hand.round).toEqual({ start: 0, width: 75 })
    // The Round card is overlapped by 10% of a card too: the first card starts 75 - 12.5 in.
    expect(starts(hand)).toEqual([62.5, 175, 287.5])
    // Each card lies over the one before it.
    expect(hand.cards[0].z).toBeLessThan(hand.cards[2].z)
  })

  it('when the hand would overflow the edge, overlaps the cards more so the last one ends at the edge', () => {
    // 10 cards at the 10% overlap need 62.5 + 9 * 112.5 + 125 = 1200 px; the edge is 800.
    const hand = handLayout({ count: 10, activeIndex: 0, lengthPx: 800, inchPx: 100, flipped: false })

    expect(hand.cards[0].start).toBe(62.5)
    expect(hand.cards[1].start - hand.cards[0].start).toBeCloseTo(612.5 / 9)
    expect(hand.cards[9].start + 125).toBeCloseTo(800)
  })

  it('slides only the active card out, and draws it over its neighbours', () => {
    const hand = handLayout({ count: 6, activeIndex: 2, lengthPx: 500, inchPx: 100, flipped: false })

    expect(hand.cards.map((c) => c.raised)).toEqual([false, false, true, false, false, false])
    expect(Math.max(...hand.cards.map((c) => c.z))).toBe(hand.cards[2].z)
    expect(hand.cards[2].z).toBeGreaterThan(hand.cards[3].z)
  })

  it('flipped, runs from the other end, so it still reads left to right for the far side of the table', () => {
    const hand = handLayout({ count: 3, activeIndex: 0, lengthPx: 2000, inchPx: 100, flipped: true })

    // Mirrored along the 2000 px edge: the Round card at the right end, then the cards leftwards.
    expect(hand.round).toEqual({ start: 1925, width: 75 })
    expect(starts(hand)).toEqual([1812.5, 1700, 1587.5])
  })
})
