import { describe, expect, it } from 'vitest'
import { STRIP_SIZES } from '../../../core/stripSize'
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

  it('when the hand fits, overlaps waiting cards by 10%, but gives the card taking its turn its full width to itself', () => {
    const hand = handLayout({ count: 5, activeIndex: 2, lengthPx: 2000, inchPx: 100, flipped: false })

    expect(hand.round).toEqual({ start: 0, width: 75 })
    // The Round card is overlapped by 10% of a card too: the first card starts 75 - 12.5 in. The second ends at 300, where
    // the raised card starts; the next starts at 425, where the raised card ends.
    expect(starts(hand)).toEqual([62.5, 175, 300, 425, 537.5])
    // Each waiting card lies over the one before it, and says how much of it the next one covers.
    expect(hand.cards[0].z).toBeLessThan(hand.cards[1].z)
    expect(hand.cards[3].z).toBeLessThan(hand.cards[4].z)
    expect(hand.cards.map((c) => c.covered)).toEqual([12.5, 0, 0, 12.5, 0])
  })

  it('while the first Combatant takes its turn, its card starts where the Round card ends', () => {
    const hand = handLayout({ count: 3, activeIndex: 0, lengthPx: 2000, inchPx: 100, flipped: false })
    expect(starts(hand)).toEqual([75, 200, 312.5])
  })

  it('without a card taking its turn, as when players do not see whose it is, overlaps every card by 10%', () => {
    const hand = handLayout({ count: 3, activeIndex: -1, lengthPx: 2000, inchPx: 100, flipped: false })
    expect(starts(hand)).toEqual([62.5, 175, 287.5])
    expect(hand.cards.map((c) => c.raised)).toEqual([false, false, false])
  })

  it('when the hand would overflow the edge, the waiting cards share what the raised one leaves, and the last ends at the edge', () => {
    const hand = handLayout({ count: 10, activeIndex: 4, lengthPx: 900, inchPx: 100, flipped: false })

    // Of 900 px, 62.5 are the Round card's and 3 x 125 the raised card's and those at its sides: 462.5 for 7 steps.
    const step = 462.5 / 7
    for (const i of [1, 2, 3, 6, 7, 8, 9]) expect(hand.cards[i].start - hand.cards[i - 1].start).toBeCloseTo(step)
    expect(hand.cards[4].start - hand.cards[3].start).toBeCloseTo(125)
    expect(hand.cards[5].start - hand.cards[4].start).toBeCloseTo(125)
    expect(hand.cards[9].start + 125).toBeCloseTo(900)
    expect(hand.cards[0].covered).toBeCloseTo(125 - step)
  })

  it('never lets the raised card cover another, at every Strip size, flipped or not, with any number of Combatants and on a very short edge', () => {
    for (const size of STRIP_SIZES)
      for (const flipped of [false, true])
        for (const lengthPx of [900, 1500, 4000])
          for (const count of [1, 2, 3, 8, 20, 40])
            for (const activeIndex of new Set([0, 1, count >> 1, count - 2, count - 1].filter((i) => i >= 0 && i < count))) {
              const at = JSON.stringify({ size, flipped, lengthPx, count, activeIndex })
              const { cards, round } = handLayout({ count, activeIndex, lengthPx, inchPx: 100, flipped, size })
              const raised = cards[activeIndex]
              expect(raised.width, at).toBe(125 * size)
              for (const c of [round, ...cards.filter((c) => c !== raised)]) {
                const apart = Math.max(c.start - (raised.start + raised.width), raised.start - (c.start + c.width))
                expect(apart, at).toBeGreaterThanOrEqual(-1e-6)
              }
              // The next one starts where it ends, read the way the text faces.
              const next = cards[activeIndex + 1]
              if (next) expect(flipped ? next.start + next.width : next.start, at).toBeCloseTo(flipped ? raised.start : raised.start + raised.width)
              for (const c of cards) {
                expect(c.start, at).toBeGreaterThanOrEqual(-1e-6)
                expect(c.start + c.width, at).toBeLessThanOrEqual(lengthPx + 1e-6)
              }
            }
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
    expect(starts(hand)).toEqual([1800, 1675, 1562.5])
  })

  it('never overlaps two cards so far that less than a quarter inch of one shows', () => {
    // With the first card raised, 475 px are left for the steps after the next one: 19 of a quarter inch.
    for (const count of [20, 21, 22, 40]) {
      const hand = handLayout({ count, activeIndex: 0, lengthPx: 800, inchPx: 100, flipped: false })
      const distinct = [...new Set(starts(hand))].sort((a, b) => a - b)
      for (let i = 1; i < distinct.length; i++) expect(distinct[i] - distinct[i - 1]).toBeGreaterThanOrEqual(25 - 1e-9)
    }
  })

  it('with more Combatants than fit, keeps the active card and its neighbours in full view on the edge', () => {
    // 40 cards on a 400 px edge: next to the raised card there is hardly room for one card on each side.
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
