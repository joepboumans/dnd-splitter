import { describe, expect, it } from 'vitest'
import { handLayout } from './stripLayout'

const starts = (hand: { cards: { start: number }[] }) => hand.cards.map((c) => c.start)

// At 100 px per inch a card is 125 px wide and 150 px deep, 75 px of it on the screen; the Round card is 75 px wide.
describe('laying out the Turn Order Strip as a hand of cards', () => {
  it('sizes every card from Table Scale: 1.25 in wide, 1.5 in deep, half of it showing', () => {
    expect(handLayout({ count: 3, activeIndex: 0, lengthPx: 2000, inchPx: 100, flipped: false }).card).toEqual({ width: 125, depth: 150, shown: 75 })
    expect(handLayout({ count: 3, activeIndex: 0, lengthPx: 2000, inchPx: 40, flipped: false }).card).toEqual({ width: 50, depth: 60, shown: 30 })
  })

  it('at Strip size 2, draws every card and the Round card twice as large, and the hand still fits its edge', () => {
    const hand = handLayout({ count: 12, activeIndex: 5, lengthPx: 1000, inchPx: 100, flipped: false, size: 2 })

    expect(hand.card).toEqual({ width: 250, depth: 300, shown: 150 })
    expect(hand.round).toEqual({ start: 0, width: 150 })
    // 12 cards at 2x need 125 + 11 * 225 + 250 px; the edge is only 1000, so the hand squeezes and piles to fit it.
    for (const c of hand.cards) {
      expect(c.start).toBeGreaterThanOrEqual(0)
      expect(c.start + 250).toBeLessThanOrEqual(1000 + 1e-9)
    }
    expect(hand.cards[5].raised).toBe(true)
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

  it('never overlaps two cards so far that less than a quarter inch of one shows', () => {
    // 25 cards squeezed onto 800 px would step 612.5 / 24 = 25.5 px; 26 would step 24.5, under the 25 px floor.
    for (const count of [25, 26, 40]) {
      const hand = handLayout({ count, activeIndex: 0, lengthPx: 800, inchPx: 100, flipped: false })
      const distinct = [...new Set(starts(hand))].sort((a, b) => a - b)
      for (let i = 1; i < distinct.length; i++) expect(distinct[i] - distinct[i - 1]).toBeGreaterThanOrEqual(25 - 1e-9)
    }
  })

  it('with more Combatants than fit, keeps the active card and its neighbours in full view on the edge', () => {
    // 40 cards on a 400 px edge: room for only 213.5 / 25 = 8 quarter-inch steps after the first card.
    for (const activeIndex of [0, 1, 20, 38, 39]) {
      const hand = handLayout({ count: 40, activeIndex, lengthPx: 400, inchPx: 100, flipped: false })
      const active = hand.cards[activeIndex]
      expect(active.start).toBeGreaterThanOrEqual(0)
      expect(active.start + 125).toBeLessThanOrEqual(400)
      expect(Math.max(...hand.cards.map((c) => c.z))).toBe(active.z)
      // Its neighbours each show at least a quarter-inch sliver of their own, a step away.
      for (const n of [activeIndex - 1, activeIndex + 1].filter((i) => i >= 0 && i < 40)) {
        expect(Math.abs(hand.cards[n].start - active.start)).toBeGreaterThanOrEqual(25 - 1e-9)
        const covering = hand.cards.filter((c) => c !== hand.cards[n] && c.start === hand.cards[n].start && c.z > hand.cards[n].z)
        expect(covering).toEqual([])
      }
      for (const c of hand.cards) expect(c.start + 125).toBeLessThanOrEqual(400)
    }
  })
})
