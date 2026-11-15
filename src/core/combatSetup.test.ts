import { describe, expect, it } from 'vitest'
import {
  groupSetupRows,
  newCombatSetup,
  rerollSetup,
  setSetupInitiative,
  setSetupLair,
  setTakesPart,
  setupLairShown,
  startCombatCommand,
  ungroupSetup,
  renameSetupGroup,
  setupLines,
  type CombatSetupInput,
} from './combatSetup'

/** d20 faces handed out in order. */
function dice(...faces: number[]) {
  return () => {
    const face = faces.shift()
    if (face === undefined) throw new Error('Out of test dice')
    return face
  }
}

const dex = (score: number) => ({ str: 10, dex: score, con: 10, int: 10, wis: 10, cha: 10 })

const input: CombatSetupInput = {
  tokens: [
    { id: 't1', name: 'Goblin 1', statBlock: { name: 'Goblin', abilities: dex(14) } },
    { id: 't2', name: 'Goblin 2', statBlock: { name: 'Goblin', abilities: dex(14) } },
    { id: 't3', name: 'Captain 1', statBlock: { name: 'Captain', abilities: dex(10), initiativeBonus: 5 } },
  ],
  pcs: [{ id: 'p1', name: 'Aria' }],
  projectLairActions: 0,
}

const rows = (setup: ReturnType<typeof newCombatSetup>) => setup.rows.map((r) => [r.name, r.takesPart, r.initiative])

describe('the Start combat screen (ADR-0015)', () => {
  it('has a row per Token, then per PC, all taking part; monsters pre-rolled with their initiative bonus, else Dex; PCs empty', () => {
    const setup = newCombatSetup(input, dice(10, 3, 7))

    expect(rows(setup)).toEqual([
      ['Goblin 1', true, 12],
      ['Goblin 2', true, 5],
      ['Captain 1', true, 12],
      ['Aria', true, null],
    ])
  })

  it('Begin starts Combat with the ticked Tokens and PCs and their initiatives; unticked ones stay out', () => {
    let setup = newCombatSetup(input, dice(10, 3, 7))
    setup = setTakesPart(setup, 't2', false)
    setup = setSetupInitiative(setup, 'p1', 14)
    setup = setSetupInitiative(setup, 't1', 18)

    expect(startCombatCommand(setup)).toEqual({
      type: 'startCombat',
      tokenIds: ['t1', 't3'],
      pcIds: ['p1'],
      groups: [],
      initiatives: { t1: 18, t3: 12, p1: 14 },
      lair: true,
    })
  })

  it('Reroll rolls a monster again', () => {
    const setup = rerollSetup(newCombatSetup(input, dice(10, 3, 7)), 't3', dice(1))
    expect(setup.rows.find((r) => r.id === 't3')!.initiative).toBe(6)
  })

  it('a PC with no initiative typed starts with none', () => {
    const setup = setSetupInitiative(newCombatSetup(input, dice(10, 3, 7)), 'p1', null)
    expect(startCombatCommand(setup).initiatives).not.toHaveProperty('p1')
  })

  it('shows the Lair checkbox, ticked, only when a ticked Token or the Project brings lair actions', () => {
    const dragon = { id: 't4', name: 'Dragon 1', statBlock: { name: 'Dragon', lairActions: [{ name: 'Tremor', text: 'Shakes.' }] } }
    expect(setupLairShown(newCombatSetup(input, dice(1, 1, 1)))).toBe(false)
    expect(setupLairShown(newCombatSetup({ ...input, projectLairActions: 1 }, dice(1, 1, 1)))).toBe(true)

    let setup = newCombatSetup({ ...input, tokens: [...input.tokens, dragon] }, dice(1, 1, 1, 1))
    expect([setupLairShown(setup), setup.lair]).toEqual([true, true])
    setup = setTakesPart(setup, 't4', false)
    expect(setupLairShown(setup)).toBe(false)
  })

  it('unticking the Lair starts Combat without it', () => {
    const setup = setSetupLair(newCombatSetup({ ...input, projectLairActions: 1 }, dice(1, 1, 1)), false)
    expect(startCombatCommand(setup).lair).toBe(false)
  })
})

describe('grouping on the Start combat screen (ADR-0015)', () => {
  const opened = () => newCombatSetup(input, dice(10, 3, 7))
  const lines = (setup: ReturnType<typeof newCombatSetup>) =>
    setupLines(setup).map((l) => (l.kind === 'group' ? `[${l.group.name} ${l.group.initiative}]` : `${l.inGroup ? '  ' : ''}${l.row.name} ${l.row.initiative}`))
  const firstGroupId = (setup: ReturnType<typeof newCombatSetup>) => {
    const line = setupLines(setup).find((l) => l.kind === 'group')
    if (line?.kind !== 'group') throw new Error('No Group')
    return line.group.id
  }

  it('rolls once for a Group, d20 + the average of its members’ modifiers rounded up, and starts Combat with it', () => {
    // Goblin +2, Captain +5: (2 + 5) / 2 = 3.5, so 4.
    const setup = groupSetupRows(opened(), ['t3', 't1'], dice(9))

    expect(lines(setup)).toEqual(['[Goblin & Captain 13]', '  Goblin 1 13', '  Captain 1 13', 'Goblin 2 5', 'Aria null'])
    expect(startCombatCommand(setup)).toMatchObject({ tokenIds: ['t2'], groups: [{ tokenIds: ['t1', 't3'], initiative: 13 }], initiatives: { t2: 5 } })
  })

  it('takes two or more ticked monsters', () => {
    expect(() => groupSetupRows(opened(), ['t1'], dice(9))).toThrow(/two or more/)
    expect(() => groupSetupRows(opened(), ['t1', 'p1'], dice(9))).toThrow(/monsters/)
    expect(() => groupSetupRows(setTakesPart(opened(), 't2', false), ['t1', 't2'], dice(9))).toThrow(/take part/)
  })

  it('names a Group from its Stat Blocks until the DM renames it', () => {
    let setup = groupSetupRows(opened(), ['t1', 't2'], dice(9))
    const id = firstGroupId(setup)
    expect(lines(setup)[0]).toBe('[Goblins 11]')
    setup = renameSetupGroup(setup, id, 'Ambushers')
    expect(lines(setup)[0]).toBe('[Ambushers 11]')
    expect(startCombatCommand(setup).groups).toEqual([{ tokenIds: ['t1', 't2'], name: 'Ambushers', initiative: 11 }])
  })

  it("typing or rerolling a member's initiative sets the whole Group's", () => {
    let setup = groupSetupRows(opened(), ['t1', 't2'], dice(9))
    setup = setSetupInitiative(setup, 't2', 4)
    expect(lines(setup).slice(0, 3)).toEqual(['[Goblins 4]', '  Goblin 1 4', '  Goblin 2 4'])
    setup = rerollSetup(setup, 't1', dice(15))
    expect(lines(setup).slice(0, 3)).toEqual(['[Goblins 17]', '  Goblin 1 17', '  Goblin 2 17'])
  })

  it('grouping members of a Group takes them out of it, and a Group left with one member ends', () => {
    let setup = groupSetupRows(opened(), ['t1', 't2'], dice(9))
    setup = groupSetupRows(setup, ['t2', 't3'], dice(1))
    expect(lines(setup)).toEqual(['Goblin 1 11', '[Goblin & Captain 5]', '  Goblin 2 5', '  Captain 1 5', 'Aria null'])
  })

  it('unticking a member takes it out of its Group; Ungroup ends one, members keeping its initiative', () => {
    let setup = groupSetupRows(opened(), ['t1', 't2', 't3'], dice(9))
    setup = setTakesPart(setup, 't3', false)
    // Rolled 9 + (2 + 2 + 5) / 3 = 12 as three.
    expect(lines(setup)).toEqual(['[Goblins 12]', '  Goblin 1 12', '  Goblin 2 12', 'Captain 1 12', 'Aria null'])
    const id = firstGroupId(setup)
    setup = ungroupSetup(setup, id)
    expect(lines(setup)).toEqual(['Goblin 1 12', 'Goblin 2 12', 'Captain 1 12', 'Aria null'])
    expect(startCombatCommand(setup).groups).toEqual([])
  })
})
