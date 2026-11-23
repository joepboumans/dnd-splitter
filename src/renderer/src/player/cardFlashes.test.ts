import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StripCombatantView, TurnOrderStripView } from '../../../core/types'
import { CardFlashes, FLASH_MS, type FlashableCard } from './cardFlashes'

const combatant = (id: string, health: StripCombatantView['health']): StripCombatantView => ({ id, kind: 'monster', name: id.toUpperCase(), health, active: false, dead: false, conditions: [], groupId: null, friendly: false })
const view = (...combatants: StripCombatantView[]): TurnOrderStripView => ({ round: 1, edge: 'bottom', flipped: false, size: 1, combatants, groups: [] })

/** A card element as the Strip keeps it: its classes, which each redraw writes afresh. */
class FakeCard implements FlashableCard {
  classes = new Set<string>(['card', 'monster'])
  readonly offsetWidth = 100
  classList = {
    add: (...names: string[]) => names.forEach((n) => this.classes.add(n)),
    remove: (...names: string[]) => names.forEach((n) => this.classes.delete(n)),
  }
  /** What `fill` does on every draw. */
  redraw() {
    this.classes = new Set(['card', 'monster'])
  }
  flash() {
    return [...this.classes].filter((c) => c.startsWith('flash-'))
  }
}

describe('the health flash on a Strip card', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  /** Draws `strip` as the Strip does: each card redrawn, then its flash applied. */
  function draw(flashes: CardFlashes, cards: Map<string, FakeCard>, strip: TurnOrderStripView | null) {
    for (const c of cards.values()) c.redraw()
    flashes.draw(strip, (id) => cards.get(id)!)
  }

  it('puts no flash on the first draw', () => {
    const flashes = new CardFlashes()
    const cards = new Map([['g1', new FakeCard()]])
    draw(flashes, cards, view(combatant('g1', 'Hurt')))
    expect(cards.get('g1')!.flash()).toEqual([])
  })

  it('flashes the card red when worse and green when better, until about 1.4 s have passed, through redraws', () => {
    const flashes = new CardFlashes()
    const cards = new Map([['g1', new FakeCard()], ['o1', new FakeCard()]])
    draw(flashes, cards, view(combatant('g1', 'Healthy'), combatant('o1', 'Bloodied')))
    draw(flashes, cards, view(combatant('g1', 'Hurt'), combatant('o1', 'Hurt')))
    expect(cards.get('g1')!.flash()).toEqual(['flash-worse'])
    expect(cards.get('o1')!.flash()).toEqual(['flash-better'])

    vi.advanceTimersByTime(FLASH_MS - 100)
    draw(flashes, cards, view(combatant('g1', 'Hurt'), combatant('o1', 'Hurt')))
    expect(cards.get('g1')!.flash()).toEqual(['flash-worse'])
    vi.advanceTimersByTime(100)
    expect(cards.get('g1')!.flash()).toEqual([])
    expect(cards.get('o1')!.flash()).toEqual([])
    expect(FLASH_MS).toBe(1400)
  })

  it('stops every flash when the Combat ends', () => {
    const flashes = new CardFlashes()
    const cards = new Map([['g1', new FakeCard()]])
    draw(flashes, cards, view(combatant('g1', 'Healthy')))
    draw(flashes, cards, view(combatant('g1', 'Hurt')))
    draw(flashes, cards, null)
    draw(flashes, cards, view(combatant('g1', 'Hurt')))
    expect(cards.get('g1')!.flash()).toEqual([])
  })
})
