import { describe, expect, it } from 'vitest'
import type { Combat, Combatant } from './combat'
import { hasExpired } from './turnExpiry'

const pc = (id: string): Combatant => ({ id, kind: 'pc', pcId: id, initiative: null })
const combat = (round: number, activeId: string, ids = ['a', 'b', 'c']): Combat => ({ round, activeId, grouped: false, combatants: ids.map(pc) })

describe('hasExpired', () => {
  it("the start of another Combatant's turn passes when that turn begins", () => {
    const expiry = { combatantId: 'b', at: 'start' as const, round: 1 }
    expect(hasExpired(expiry, combat(1, 'a'))).toBe(false)
    expect(hasExpired(expiry, combat(1, 'b'))).toBe(true)
  })

  it("the end of another Combatant's turn passes once the next turn begins", () => {
    const expiry = { combatantId: 'b', at: 'end' as const, round: 1 }
    expect(hasExpired(expiry, combat(1, 'b'))).toBe(false)
    expect(hasExpired(expiry, combat(1, 'c'))).toBe(true)
  })

  it('counts across Rounds', () => {
    const expiry = { combatantId: 'a', at: 'end' as const, round: 2 }
    expect(hasExpired(expiry, combat(2, 'a'))).toBe(false)
    expect(hasExpired(expiry, combat(1, 'c'))).toBe(false)
    expect(hasExpired(expiry, combat(2, 'b'))).toBe(true)
    expect(hasExpired(expiry, combat(3, 'a'))).toBe(true)
  })

  it('follows its Combatant through a reorder, and never passes once it has left the turn order', () => {
    const expiry = { combatantId: 'c', at: 'start' as const, round: 1 }
    expect(hasExpired(expiry, combat(1, 'b', ['a', 'b', 'c']))).toBe(false)
    expect(hasExpired(expiry, combat(1, 'b', ['c', 'a', 'b']))).toBe(true)
    expect(hasExpired(expiry, combat(5, 'b', ['a', 'b']))).toBe(false)
  })
})
