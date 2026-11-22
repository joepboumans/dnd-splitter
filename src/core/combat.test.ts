import { describe, expect, it } from 'vitest'
import {
  applyHpChange,
  healthDescription,
  nextTurn,
  parseHpChange,
  placeByInitiative,
  previousTurn,
  sixSaves,
  sortByInitiative,
  type Combat,
  type Combatant,
} from './combat'

const monster = (id: string, initiative: number, dexMod: number, statBlockId = 'goblin'): Combatant => ({ id, kind: 'monster', tokenId: `t-${id}`, statBlockId, initiative, dexMod })
const pc = (id: string, initiative: number | null): Combatant => ({ id, kind: 'pc', pcId: `p-${id}`, initiative })
const ids = (combatants: Combatant[]) => combatants.map((c) => c.id)

describe('Health Descriptions', () => {
  it.each([
    [100, 'Healthy'],
    [90, 'Healthy'],
    [89, 'Hurt'],
    [51, 'Hurt'],
    [50, 'Bloodied'],
    [21, 'Bloodied'],
    [20, 'Looking Rough'],
    [1, 'Looking Rough'],
    [0, 'Dead'],
  ] as const)('a monster on %i of 100 HP is %s', (current, word) => {
    expect(healthDescription({ current, max: 100, temp: 0 })).toBe(word)
  })

  it('ignores temp HP', () => {
    expect(healthDescription({ current: 5, max: 10, temp: 20 })).toBe('Bloodied')
  })

  it('uses the exact fraction, not a rounded percentage', () => {
    // 6 of 7 is 85.7%: Hurt. 2 of 7 is 28.6%: Bloodied. 1 of 7 is 14.3%: Looking Rough.
    expect(healthDescription({ current: 6, max: 7, temp: 0 })).toBe('Hurt')
    expect(healthDescription({ current: 2, max: 7, temp: 0 })).toBe('Bloodied')
    expect(healthDescription({ current: 1, max: 7, temp: 0 })).toBe('Looking Rough')
  })
})

describe('damage, healing and temp HP', () => {
  it('damage takes current HP down, never below 0', () => {
    expect(applyHpChange({ current: 7, max: 7, temp: 0 }, -5)).toEqual({ current: 2, max: 7, temp: 0 })
    expect(applyHpChange({ current: 7, max: 7, temp: 0 }, -20)).toEqual({ current: 0, max: 7, temp: 0 })
  })

  it('temp HP soaks damage first', () => {
    expect(applyHpChange({ current: 10, max: 10, temp: 4 }, -3)).toEqual({ current: 10, max: 10, temp: 1 })
    expect(applyHpChange({ current: 10, max: 10, temp: 4 }, -7)).toEqual({ current: 7, max: 10, temp: 0 })
  })

  it('healing raises current HP up to the max and leaves temp HP alone', () => {
    expect(applyHpChange({ current: 2, max: 10, temp: 3 }, 5)).toEqual({ current: 7, max: 10, temp: 3 })
    expect(applyHpChange({ current: 8, max: 10, temp: 0 }, 5)).toEqual({ current: 10, max: 10, temp: 0 })
  })

  it('healing brings a Dead monster back up', () => {
    expect(applyHpChange({ current: 0, max: 10, temp: 0 }, 4)).toEqual({ current: 4, max: 10, temp: 0 })
  })
})

describe('the HP box', () => {
  it.each([
    ['5', -5],
    ['-5', -5],
    ['+5', 5],
    [' - 12 ', -12],
    [' 12 ', -12],
  ])('reads %j as %i: a plain number or -N damages, +N heals', (text, delta) => {
    expect(parseHpChange(text)).toBe(delta)
  })

  it.each(['', '0', '+0', '-0', 'abc', '-', '+', '5.5', '--5', '+-5', '-2.5'])('refuses %j, so a stray Enter changes nothing', (text) => {
    expect(parseHpChange(text)).toBeNull()
  })
})

describe('initiative order', () => {
  it('puts higher initiative first', () => {
    expect(ids(sortByInitiative([monster('a', 8, 0), pc('b', 17), monster('c', 12, 0)]))).toEqual(['b', 'c', 'a'])
  })

  it('breaks a tie between monsters on the higher Dex modifier', () => {
    expect(ids(sortByInitiative([monster('slow', 14, -1), monster('quick', 14, 3)]))).toEqual(['quick', 'slow'])
  })

  it("puts PCs before monsters on a tie, whatever the monster's Dex modifier", () => {
    expect(ids(sortByInitiative([monster('m', 14, 5), pc('p', 14)]))).toEqual(['p', 'm'])
  })

  it('puts the Lair, at initiative 20, after PCs and monsters it ties with', () => {
    const lair: Combatant = { id: 'lair', kind: 'lair', initiative: 20 }
    expect(ids(sortByInitiative([lair, monster('m', 20, -2), pc('p', 20), monster('fast', 21, 0), monster('slow', 19, 5)]))).toEqual(['fast', 'p', 'm', 'lair', 'slow'])
  })

  it('keeps the given order for a full tie', () => {
    expect(ids(sortByInitiative([monster('a', 10, 1), monster('b', 10, 1), pc('c', 10), pc('d', 10)]))).toEqual(['c', 'd', 'a', 'b'])
  })

  it('puts PCs without an initiative yet last', () => {
    expect(ids(sortByInitiative([pc('later', null), monster('m', 1, 0), pc('p', 3)]))).toEqual(['p', 'm', 'later'])
  })

  it('places a new or edited Combatant by its initiative and leaves an order the DM dragged alone', () => {
    // The DM dragged b above a although a rolled higher.
    const dragged = [monster('b', 5, 0), monster('a', 15, 0), monster('c', 2, 0)]

    expect(ids(placeByInitiative(dragged, pc('p', 10)))).toEqual(['b', 'a', 'p', 'c'])
    expect(ids(placeByInitiative(dragged, pc('p', 1)))).toEqual(['b', 'a', 'c', 'p'])
    expect(ids(placeByInitiative(dragged, pc('p', 20)))).toEqual(['p', 'b', 'a', 'c'])
  })

  it('adds a Combatant after those it ties with', () => {
    expect(ids(placeByInitiative([pc('a', 10), pc('b', 10)], pc('c', 10)))).toEqual(['a', 'b', 'c'])
  })

  it('places an edited Combatant again after taking it out of its old place', () => {
    const order = [monster('a', 15, 0), pc('p', 10), monster('c', 2, 0)]

    expect(ids(placeByInitiative(order, pc('p', 1)))).toEqual(['a', 'c', 'p'])
  })
})

describe('the six saves', () => {
  it('lists the Stat Block save where it has one, proficient, else the ability modifier', () => {
    const abilities = { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 }
    expect(sixSaves({ abilities, savingThrows: { dex: 4, wis: 1 } })).toEqual([
      { ability: 'str', bonus: -1, proficient: false },
      { ability: 'dex', bonus: 4, proficient: true },
      { ability: 'con', bonus: 0, proficient: false },
      { ability: 'int', bonus: 0, proficient: false },
      { ability: 'wis', bonus: 1, proficient: true },
      { ability: 'cha', bonus: -1, proficient: false },
    ])
  })

  it('counts a missing ability score as 10', () => {
    expect(sixSaves({}).map((s) => s.bonus)).toEqual([0, 0, 0, 0, 0, 0])
  })
})

describe('turns and Rounds', () => {
  const combat = (combatants: Combatant[], activeId: string, round = 1): Combat => ({ round, activeId, combatants })
  const alive = () => false
  const three = [pc('a', 20), monster('b', 15, 0), pc('c', 10)]

  it('Next turn moves to the next Combatant in order', () => {
    expect(nextTurn(combat(three, 'a'), alive)).toEqual({ round: 1, activeId: 'b' })
  })

  it('Next turn after the last Combatant starts the next Round at the top', () => {
    expect(nextTurn(combat(three, 'c', 2), alive)).toEqual({ round: 3, activeId: 'a' })
  })

  it('Previous turn steps back, into the Round before from the top', () => {
    expect(previousTurn(combat(three, 'b', 2), alive)).toEqual({ round: 2, activeId: 'a' })
    expect(previousTurn(combat(three, 'a', 2), alive)).toEqual({ round: 1, activeId: 'c' })
  })

  it('Previous turn on the first turn of Round 1 stays put', () => {
    expect(previousTurn(combat(three, 'a', 1), alive)).toEqual({ round: 1, activeId: 'a' })
  })

  it('skips Dead monsters both ways', () => {
    const dead = (c: Combatant) => c.id === 'b'
    expect(nextTurn(combat(three, 'a'), dead)).toEqual({ round: 1, activeId: 'c' })
    expect(previousTurn(combat(three, 'c'), dead)).toEqual({ round: 1, activeId: 'a' })
  })

  it('skips a Dead monster at the top of the order into the next Round', () => {
    const order = [monster('m', 20, 0), pc('a', 10)]
    expect(nextTurn(combat(order, 'a'), (c) => c.id === 'm')).toEqual({ round: 2, activeId: 'a' })
  })

  it('stays put when every Combatant is Dead', () => {
    const order = [monster('m', 20, 0), monster('n', 10, 0)]
    expect(nextTurn(combat(order, 'm', 3), () => true)).toEqual({ round: 3, activeId: 'm' })
  })

  describe('a Group (ADR-0015)', () => {
    const order = [pc('a', 20), { ...monster('g1', 12, 2), groupId: 'G' }, { ...monster('g2', 12, 2), groupId: 'G' }, { ...monster('w1', 12, 2, 'wolf'), groupId: 'G' }, pc('b', 5)]

    it('gives each member its own turn: Next walks through the members, then on to the next Combatant', () => {
      expect(nextTurn(combat(order, 'a'), alive)).toEqual({ round: 1, activeId: 'g1' })
      expect(nextTurn(combat(order, 'g1'), alive)).toEqual({ round: 1, activeId: 'g2' })
      expect(nextTurn(combat(order, 'w1'), alive)).toEqual({ round: 1, activeId: 'b' })
    })

    it('Previous walks back the same way', () => {
      expect(previousTurn(combat(order, 'b'), alive)).toEqual({ round: 1, activeId: 'w1' })
      expect(previousTurn(combat(order, 'g2'), alive)).toEqual({ round: 1, activeId: 'g1' })
    })

    it('skips Dead members: the first living member is active when the Group’s turn comes', () => {
      const g1Dead = (c: Combatant) => c.id === 'g1'
      expect(nextTurn(combat(order, 'a'), g1Dead)).toEqual({ round: 1, activeId: 'g2' })
      expect(previousTurn(combat(order, 'g2'), g1Dead)).toEqual({ round: 1, activeId: 'a' })
    })
  })
})
