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

    expect(hand.card).toMatchObject({ width: 250, depth: 300 })
    expect(hand.card.shown).toBeCloseTo(230)
    expect(hand.round).toEqual({ start: 0, width: 150, shown: 150, covered: 0 })
    // 12 cards at 2x need far more than the 1000 px of the edge, so the hand turns and piles to fit it.
    for (const c of hand.cards) {
      expect(c.start).toBeGreaterThanOrEqual(0)
      expect(c.start + c.width).toBeLessThanOrEqual(1000 + 1e-9)
    }
    expect(hand.cards[5].raised).toBe(true)
  })

  it('when the hand fits, overlaps waiting cards by 10%, but gives the card taking its turn its full width to itself', () => {
    const hand = handLayout({ count: 5, activeIndex: 2, lengthPx: 2000, inchPx: 100, flipped: false })

    expect(hand.round).toEqual({ start: 0, width: 75, shown: 75, covered: 12.5 })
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

  it('overlaps the waiting cards more on a fuller edge, as long as three quarters of each still show, and the last ends at the edge', () => {
    const hand = handLayout({ count: 10, activeIndex: 4, lengthPx: 1105, inchPx: 100, flipped: false })

    // Of 1105 px, 62.5 are the Round card's and 3 x 125 the raised card's and those at its sides: 667.5 for 7 steps.
    const step = 667.5 / 7
    expect(hand.turned).toBe(false)
    for (const i of [1, 2, 3, 6, 7, 8, 9]) expect(hand.cards[i].start - hand.cards[i - 1].start).toBeCloseTo(step)
    expect(hand.cards[4].start - hand.cards[3].start).toBeCloseTo(125)
    expect(hand.cards[5].start - hand.cards[4].start).toBeCloseTo(125)
    expect(hand.cards[9].start + 125).toBeCloseTo(1105)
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
    expect(hand.round).toEqual({ start: 1925, width: 75, shown: 75, covered: 0 })
    expect(starts(hand)).toEqual([1800, 1675, 1562.5])
  })
})

// Turned, at 100 px per inch: 115 px of a waiting card shows, and it is as wide as its share of the edge.
describe('turning the waiting cards when the Strip is full', () => {
  const fight = { inchPx: 100, flipped: false }

  it('turns all of them at once when less than three quarters of each would show, and shows 1.15 in of each', () => {
    // Upright, 10 cards need 62.5 for the Round card, 3 x 125 whole ones and 7 x 93.75: 1093.75 px.
    const upright = handLayout({ ...fight, count: 10, activeIndex: 4, lengthPx: 1094 })
    expect(upright.turned).toBe(false)
    expect(upright.card.shown).toBe(75)

    const turned = handLayout({ ...fight, count: 10, activeIndex: 4, lengthPx: 1093 })
    expect(turned.turned).toBe(true)
    expect(turned.card).toMatchObject({ width: 125, depth: 150 })
    expect(turned.card.shown).toBeCloseTo(115)
    // The Round card stays as it is; the raised card has its whole width; the other nine share the rest, 893 px.
    expect(turned.round).toEqual({ start: 0, width: 75, shown: 75, covered: 0 })
    expect(turned.cards[4].width).toBe(125)
    for (const c of turned.cards.filter((c) => !c.raised)) {
      expect(c.width).toBeCloseTo(893 / 9)
      expect(c.covered).toBe(0)
    }
    expect(turned.cards[0].start).toBe(75)
    expect(turned.cards[9].start + turned.cards[9].width).toBeCloseTo(1093)
  })

  it('stays upright in a small fight, and turns by the number of cards, not by whose turn it is', () => {
    for (const activeIndex of [-1, 0, 1, 2, 3]) expect(handLayout({ ...fight, count: 4, activeIndex, lengthPx: 600 }).turned).toBe(false)
    for (const lengthPx of [600, 1000, 1500])
      for (const count of [2, 5, 6, 9, 10, 14, 15, 30]) {
        const turned = Array.from({ length: count + 1 }, (_, i) => handLayout({ ...fight, count, activeIndex: i - 1, lengthPx }).turned)
        expect(new Set(turned).size, `${count} on ${lengthPx}`).toBe(1)
      }
  })

  it('scales with Strip size: as many cards turn on an edge twice as long at size 2', () => {
    for (const size of STRIP_SIZES) {
      expect(handLayout({ ...fight, count: 10, activeIndex: 4, lengthPx: 1094 * size, size }).turned, `${size}`).toBe(false)
      const hand = handLayout({ ...fight, count: 10, activeIndex: 4, lengthPx: 1093 * size, size })
      expect(hand.turned, `${size}`).toBe(true)
      expect(hand.card.shown).toBeCloseTo(115 * size)
      expect(hand.cards[0].width).toBeCloseTo((893 / 9) * size)
    }
  })

  it('no waiting card covers another before the pile-up, at every Strip size, flipped or not, and they run in turn order', () => {
    for (const size of STRIP_SIZES)
      for (const flipped of [false, true])
        for (const count of [8, 12, 16, 20])
          for (const activeIndex of [-1, 0, 5, count - 1]) {
            const at = JSON.stringify({ size, flipped, count, activeIndex })
            // Round card and raised card 200, and 40 px for each of the others.
            const lengthPx = (200 + 40 * count) * size
            const { cards, turned } = handLayout({ count, activeIndex, lengthPx, inchPx: 100, flipped, size })
            expect(turned, at).toBe(true)
            const inOrder = flipped ? [...cards].reverse() : cards
            for (let i = 1; i < count; i++) expect(inOrder[i].start, at).toBeCloseTo(inOrder[i - 1].start + inOrder[i - 1].width)
            for (const c of cards) {
              expect(c.covered, at).toBe(0)
              expect(c.width, at).toBeGreaterThanOrEqual(40 * size - 1e-6)
            }
          }
  })

  it('flipped, mirrors the hand along the edge', () => {
    const [hand, flipped] = [false, true].map((flipped) => handLayout({ count: 14, activeIndex: 3, lengthPx: 1000, inchPx: 100, flipped }))
    expect(flipped.turned).toBe(true)
    flipped.cards.forEach((c, i) => expect(c.start + c.width).toBeCloseTo(1000 - hand.cards[i].start))
  })

  it('leaves out the health words when a card is too narrow for a name, a health word and icons side by side', () => {
    const words = (each: number) => handLayout({ ...fight, count: 13, activeIndex: 0, lengthPx: 200 + 12 * each }).healthWords
    expect(words(90)).toBe(true)
    expect(words(68)).toBe(true)
    expect(words(60)).toBe(false)
    expect(words(40)).toBe(false)
    expect(handLayout({ ...fight, count: 3, activeIndex: 0, lengthPx: 2000 }).healthWords).toBe(true)
  })

  it('keeps or leaves out the health words for a whole Round, also while an unseen monster takes its turn and no card is raised', () => {
    // Fourteen at Strip size 2 on a 20 in edge: 0.615 in each with a raised card, 0.661 without.
    const words = (count: number, lengthPx: number) =>
      new Set(Array.from({ length: count + 1 }, (_, i) => handLayout({ ...fight, count, activeIndex: i - 1, lengthPx, size: 2 }).healthWords))
    expect([...words(14, 2000)]).toEqual([false])
    for (const count of [2, 3, 9, 12, 13, 14, 15, 20]) for (const lengthPx of [1000, 1500, 2000]) expect(words(count, lengthPx).size, `${count} on ${lengthPx}`).toBe(1)
  })

  /** The cards of a hand that share a place, as `first-last`, and which of them lies on top. */
  const piles = (cards: ReturnType<typeof handLayout>['cards']) => {
    const at = new Map<number, number[]>()
    cards.forEach((c, i) => at.set(Math.round(c.start), [...(at.get(Math.round(c.start)) ?? []), i]))
    return [...at.values()].filter((p) => p.length > 1).map((p) => ({ from: p[0], to: p[p.length - 1], top: p.reduce((a, b) => (cards[b].z > cards[a].z ? b : a)) }))
  }

  it('piles up the cards furthest from the turn when each would get less than 0.4 in', () => {
    // 200 px for the Round card and the raised one leave 400 for 19: ten places, five on each side of the raised card.
    const { cards } = handLayout({ ...fight, count: 20, activeIndex: 9, lengthPx: 600 })
    expect(starts({ cards }).map(Math.round)).toEqual([75, 75, 75, 75, 75, 115, 155, 195, 235, 275, 400, 440, 480, 520, 560, 560, 560, 560, 560, 560])
    for (const c of cards) if (!c.raised) expect(c.width).toBeCloseTo(40)
    // In each pile the card nearest the turn lies on top, whole.
    expect(piles(cards)).toEqual([{ from: 0, to: 4, top: 4 }, { from: 14, to: 19, top: 14 }])
    expect(cards.map((c) => (c.covered ? 1 : 0)).join('')).toBe('11110000000000011111')
  })

  it('counts how far a card is from the turn round the whole order: at an end of it the pile is in the middle, not on who is next', () => {
    // The last card's turn: the first five are next, the four before it just had theirs, and the rest lie between them.
    const last = handLayout({ ...fight, count: 20, activeIndex: 19, lengthPx: 600 }).cards
    expect(starts({ cards: last }).map(Math.round)).toEqual([75, 115, 155, 195, 235, ...Array.from({ length: 10 }, () => 275), 315, 355, 395, 435, 475])
    expect(piles(last)).toEqual([{ from: 5, to: 14, top: 14 }])
    // The first card's: the same, and the last one, which had its turn before it, keeps its place too.
    expect(piles(handLayout({ ...fight, count: 20, activeIndex: 0, lengthPx: 600 }).cards)).toEqual([{ from: 6, to: 15, top: 15 }])
  })

  it('turned, always shows the next card whole, wrapping round, with the cards in order and none over another outside a pile', () => {
    for (const flipped of [false, true])
      for (const count of [2, 3, 8, 14, 20, 40])
        for (const lengthPx of [250, 290, 400, 600, 900].filter((lengthPx) => handLayout({ ...fight, count, activeIndex: 0, lengthPx }).turned))
          for (let activeIndex = 0; activeIndex < count; activeIndex++) {
            const at = JSON.stringify({ flipped, count, lengthPx, activeIndex })
            const { cards } = handLayout({ count, activeIndex, lengthPx, inchPx: 100, flipped })
            const next = cards[(activeIndex + 1) % count]
            expect(next.covered, at).toBe(0)
            expect(cards.filter((c) => c !== next && c.z > next.z && c.start < next.start + next.width - 1e-6 && c.start + c.width > next.start + 1e-6), at).toEqual([])
            const inOrder = flipped ? [...cards].reverse() : cards
            for (let i = 1; i < count; i++) {
              const [a, b] = [inOrder[i - 1], inOrder[i]]
              const piled = Math.abs(a.start - b.start) < 1e-6
              expect(piled || b.start >= a.start + a.width - a.covered - 1e-6, at).toBe(true)
            }
            for (const c of cards) expect(c.start + c.width, at).toBeLessThanOrEqual(lengthPx + 1e-6)
          }
  })

  it('with more Combatants than fit, keeps the active card and its neighbours in full view on the edge', () => {
    for (const flipped of [false, true])
      for (const activeIndex of [0, 1, 20, 38, 39]) {
        const hand = handLayout({ count: 40, activeIndex, lengthPx: 400, inchPx: 100, flipped })
        expect(Math.max(...hand.cards.map((c) => c.z))).toBe(hand.cards[activeIndex].z)
        for (const n of [activeIndex - 1, activeIndex + 1].filter((i) => i >= 0 && i < 40)) {
          expect(hand.cards[n].width).toBeGreaterThanOrEqual(40)
          expect(hand.cards[n].covered).toBe(0)
        }
        for (const c of hand.cards) {
          expect(c.start).toBeGreaterThanOrEqual(-1e-6)
          expect(c.start + c.width).toBeLessThanOrEqual(400 + 1e-6)
        }
      }
  })
})
