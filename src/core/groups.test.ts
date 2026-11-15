import { describe, expect, it } from 'vitest'
import type { Combatant } from './combat'
import { defaultGroupName, groupInitiativeModifier, keepGroupsTogether, pluralName } from './groups'

const monster = (id: string, initiative: number, groupId?: string): Combatant => ({
  id,
  kind: 'monster',
  tokenId: `t-${id}`,
  statBlockId: 'goblin',
  initiative,
  dexMod: 0,
  ...(groupId ? { groupId } : {}),
})
const pc = (id: string, initiative: number): Combatant => ({ id, kind: 'pc', pcId: `p-${id}`, initiative })
const ids = (combatants: Combatant[]) => combatants.map((c) => c.id)

describe("a Group's initiative modifier (ADR-0015)", () => {
  it('is the average of its members’ modifiers', () => {
    expect(groupInitiativeModifier([2, 2, 5])).toBe(3)
  })

  it('rounds a half or more up, also below zero (-0.5 is 0)', () => {
    expect(groupInitiativeModifier([2, 3])).toBe(3)
    expect(groupInitiativeModifier([1, 1, 2])).toBe(2)
    expect(groupInitiativeModifier([-1, 0])).toBe(0)
    expect(Object.is(groupInitiativeModifier([-1, 0]), 0)).toBe(true)
    expect(groupInitiativeModifier([-3, -2])).toBe(-2)
  })
})

describe("a Group's default name (ADR-0015)", () => {
  it.each([
    ['Goblin', 'Goblins'],
    ['Wolf', 'Wolves'],
    ['Harpy', 'Harpies'],
    ['Lich', 'Liches'],
    ['Cyclops', 'Cyclopses'],
    ['Lizardfolk', 'Lizardfolk'],
    ['Merfolk', 'Merfolk'],
    ['Wererat Man', 'Wererat Men'],
    ['Mummy Lord', 'Mummy Lords'],
    ['Specter', 'Specters'],
    ['Day', 'Days'],
  ])('%s becomes %s', (name, plural) => {
    expect(pluralName(name)).toBe(plural)
  })

  it('names each Stat Block once, in the order its members come, plural when it has more than one member', () => {
    expect(defaultGroupName(['Goblin', 'Goblin', 'Goblin'])).toBe('Goblins')
    expect(defaultGroupName(['Goblin', 'Wolf', 'Goblin', 'Wolf'])).toBe('Goblins & Wolves')
    expect(defaultGroupName(['Goblin', 'Goblin', 'Hobgoblin Captain'])).toBe('Goblins & Hobgoblin Captain')
    expect(defaultGroupName(['Goblin', 'Wolf', 'Wolf', 'Orc'])).toBe('Goblin, Wolves & Orc')
  })
})

describe('keeping each Group together in the turn order', () => {
  it('leaves an order whose Groups are together as it is', () => {
    const order = [pc('a', 20), monster('g1', 12, 'G'), monster('g2', 12, 'G'), pc('b', 5)]
    expect(ids(keepGroupsTogether(order))).toEqual(['a', 'g1', 'g2', 'b'])
  })

  it('gathers a split Group at its first member; whatever came between goes right after it', () => {
    const order = [monster('g1', 12, 'G'), pc('a', 12), monster('g2', 12, 'G'), monster('w1', 9, 'W'), pc('b', 5), monster('w2', 9, 'W')]
    expect(ids(keepGroupsTogether(order))).toEqual(['g1', 'g2', 'a', 'w1', 'w2', 'b'])
  })
})
