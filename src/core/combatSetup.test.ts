import { describe, expect, it } from 'vitest'
import { LAIR_ORDER_KEY } from './combat'
import {
  addSetupPc,
  dropSetupRow,
  groupSetupRows,
  leaveSetupBox,
  newCombatSetup,
  placeSetupRow,
  rerollSetup,
  setSetupInitiative,
  setTakesPart,
  setupLairShown,
  startCombatCommand,
  ungroupSetup,
  renameSetupGroup,
  setupLines,
  setupPcsWithoutInitiative,
  setupDragRows,
  type CombatSetup,
  type CombatSetupInput,
} from './combatSetup'
import { dropAt, lineKey, planDrag, type Dragged } from './dragOrder'

/** d20 faces handed out in order. */
function dice(...faces: number[]) {
  return () => {
    const face = faces.shift()
    if (face === undefined) throw new Error('Out of test dice')
    return face
  }
}

/**
 * Drags `dragged` into the gap described as the line it opens above (`row:<id>`, `group:<id>` or `end`), with
 * ` in <Group id>` when inside that Group, and drops it there (ADR-0018).
 */
function drag(setup: CombatSetup, dragged: Dragged, gap: string): CombatSetup {
  const plan = planDrag(setupDragRows(setup), dragged)!
  const found = plan.gaps.find((g) => {
    const line = plan.lines[g.at]
    return `${line ? lineKey(line) : 'end'}${g.groupId ? ` in ${g.groupId}` : ''}` === gap
  })
  if (!found) throw new Error(`No gap ${gap}`)
  const drop = dropAt(plan, found)
  return drop ? dropSetupRow(setup, dragged, drop) : setup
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

const rows = (setup: ReturnType<typeof newCombatSetup>) => setupLines(setup).flatMap((l) => (l.kind === 'row' ? [[l.row.name, l.row.takesPart, l.row.initiative]] : []))

describe('the Start combat screen (ADR-0015)', () => {
  it('has a row per Token and PC, all taking part; monsters pre-rolled with their initiative bonus, else Dex; PCs empty', () => {
    const setup = newCombatSetup(input, dice(10, 3, 7))

    expect(rows(setup)).toEqual([
      ['Captain 1', true, 12],
      ['Goblin 1', true, 12],
      ['Goblin 2', true, 5],
      ['Aria', true, null],
    ])
  })

  it('a Dead Token (0 HP) starts sitting out, and can be switched back on (#269)', () => {
    const withDead = { ...input, tokens: input.tokens.map((t) => (t.id === 't2' ? { ...t, hp: { current: 0 } } : t)) }
    const setup = newCombatSetup(withDead, dice(10, 3, 7))
    expect(rows(setup)).toContainEqual(['Goblin 2', false, 5])
    expect(rows(setTakesPart(setup, 't2', true))).toContainEqual(['Goblin 2', true, 5])
  })

  it('Begin starts Combat with the ticked Tokens and PCs and their initiatives; unticked ones stay out', () => {
    let setup = newCombatSetup(input, dice(10, 3, 7))
    setup = setTakesPart(setup, 't2', false)
    setup = setSetupInitiative(setup, 'p1', 14)
    setup = setSetupInitiative(setup, 't1', 18)

    expect(startCombatCommand(setup)).toEqual({
      type: 'startCombat',
      tokenIds: ['t3', 't1'],
      pcIds: ['p1'],
      groups: [],
      initiatives: { t1: 18, t3: 12, p1: 14 },
      lair: true,
      order: ['t3', 't1', 'p1'],
    })
  })

  it('Reroll rolls a monster again', () => {
    const setup = rerollSetup(newCombatSetup(input, dice(10, 3, 7)), 't3', dice(1))
    expect(setup.rows.find((r) => r.id === 't3')!.initiative).toBe(6)
  })

  it('Begin works with PCs left empty, and counts the ticked ones', () => {
    let setup = addSetupPc(newCombatSetup(input, dice(10, 3, 7)), { id: 'p2', name: 'Bram' })
    expect(setupPcsWithoutInitiative(setup)).toBe(2)
    setup = setTakesPart(setup, 'p2', false)
    expect(setupPcsWithoutInitiative(setup)).toBe(1)
    setup = setSetupInitiative(setup, 'p1', 9)
    expect(setupPcsWithoutInitiative(setup)).toBe(0)
  })

  it('a PC with no initiative typed starts with none', () => {
    const setup = setSetupInitiative(newCombatSetup(input, dice(10, 3, 7)), 'p1', null)
    expect(startCombatCommand(setup).initiatives).not.toHaveProperty('p1')
  })

  it('shows the Lair as a row, ticked, only when a ticked Token or the Project brings lair actions', () => {
    const dragon = { id: 't4', name: 'Dragon 1', statBlock: { name: 'Dragon', lairActions: [{ name: 'Tremor', text: 'Shakes.' }] } }
    const lair = (setup: ReturnType<typeof newCombatSetup>) => setupLines(setup).find((l) => l.kind === 'row' && l.row.kind === 'lair')
    expect(setupLairShown(newCombatSetup(input, dice(1, 1, 1)))).toBe(false)
    expect(lair(newCombatSetup(input, dice(1, 1, 1)))).toBeUndefined()
    expect(setupLairShown(newCombatSetup({ ...input, projectLairActions: 1 }, dice(1, 1, 1)))).toBe(true)

    let setup = newCombatSetup({ ...input, tokens: [...input.tokens, dragon] }, dice(1, 1, 1, 1))
    expect([setupLairShown(setup), lair(setup)]).toEqual([true, { kind: 'row', row: expect.objectContaining({ name: 'Lair', takesPart: true, initiative: 20 }), inGroup: false }])
    setup = setTakesPart(setup, 't4', false)
    expect([setupLairShown(setup), lair(setup)]).toEqual([false, undefined])
  })

  it('unticking the Lair starts Combat without it', () => {
    const setup = setTakesPart(newCombatSetup({ ...input, projectLairActions: 1 }, dice(1, 1, 1)), LAIR_ORDER_KEY, false)
    expect(startCombatCommand(setup)).toMatchObject({ lair: false, tokenIds: ['t3', 't1', 't2'], pcIds: ['p1'] })
    expect(startCombatCommand(setup).initiatives).not.toHaveProperty(LAIR_ORDER_KEY)
  })
})

describe('the order on the Start combat screen (ADR-0016)', () => {
  const names = (setup: ReturnType<typeof newCombatSetup>) => setupLines(setup).map((l) => (l.kind === 'group' ? `[${l.group.name}]` : l.row.name))

  it('opens sorted highest first; ties go to the higher modifier, and PCs win ties with monsters', () => {
    // Goblins +2, Captain +5: Goblin 1 and the Captain both 12, Goblin 2 at 5.
    let setup = newCombatSetup(input, dice(10, 3, 7))
    expect(names(setup)).toEqual(['Captain 1', 'Goblin 1', 'Goblin 2', 'Aria'])
    setup = placeSetupRow(setSetupInitiative(setup, 'p1', 12), 'p1')
    expect(names(setup)).toEqual(['Aria', 'Captain 1', 'Goblin 1', 'Goblin 2'])
  })

  it('a typed initiative moves its row only once the DM leaves the box, and no other row moves', () => {
    let setup = setSetupInitiative(newCombatSetup(input, dice(10, 3, 7)), 't2', 20)
    expect(names(setup)).toEqual(['Captain 1', 'Goblin 1', 'Goblin 2', 'Aria'])
    setup = setSetupInitiative(setup, 'p1', 15)
    setup = placeSetupRow(setup, 'p1')
    // Goblin 2 was typed but not left, so it stays out of order; Aria goes below it, the last row that goes above her.
    expect(names(setup)).toEqual(['Captain 1', 'Goblin 1', 'Goblin 2', 'Aria'])
    setup = placeSetupRow(setup, 't2')
    expect(names(setup)).toEqual(['Goblin 2', 'Captain 1', 'Goblin 1', 'Aria'])
  })

  it('the Lair sorts at 20 and loses every tie', () => {
    const setup = newCombatSetup({ ...input, projectLairActions: 1 }, dice(18, 15, 1))
    // Goblin 1 rolls 18 + 2 = 20 and beats the Lair; a PC at 20 beats both.
    expect(names(setup)).toEqual(['Goblin 1', 'Lair', 'Goblin 2', 'Captain 1', 'Aria'])
    const tied = placeSetupRow(setSetupInitiative(setup, 'p1', 20), 'p1')
    expect(names(tied)).toEqual(['Aria', 'Goblin 1', 'Lair', 'Goblin 2', 'Captain 1'])
  })

  it('a PC added on the screen takes part with no initiative, at the bottom, and moves once one is typed', () => {
    let setup = addSetupPc(newCombatSetup({ ...input, projectLairActions: 1 }, dice(10, 3, 7)), { id: 'p2', name: 'Bram' })
    expect(rows(setup)).toEqual([
      ['Lair', true, 20],
      ['Captain 1', true, 12],
      ['Goblin 1', true, 12],
      ['Goblin 2', true, 5],
      ['Aria', true, null],
      ['Bram', true, null],
    ])
    setup = placeSetupRow(setSetupInitiative(setup, 'p2', 8), 'p2')
    expect(names(setup)).toEqual(['Lair', 'Captain 1', 'Goblin 1', 'Bram', 'Goblin 2', 'Aria'])
    expect(startCombatCommand(setup)).toMatchObject({ pcIds: ['p2', 'p1'], initiatives: { p2: 8 } })
  })

  it('a Group moves as one block', () => {
    let setup = groupSetupRows(newCombatSetup(input, dice(10, 3, 7)), ['t1', 't2'], dice(9))
    expect(names(setup)).toEqual(['Captain 1', '[Goblins]', 'Goblin 1', 'Goblin 2', 'Aria'])
    setup = placeSetupRow(setSetupInitiative(setup, 't2', 30), 't2')
    expect(names(setup)).toEqual(['[Goblins]', 'Goblin 1', 'Goblin 2', 'Captain 1', 'Aria'])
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
    const setup = groupSetupRows(opened(), ['t2', 't3'], dice(9))

    expect(lines(setup)).toEqual(['[Captain & Goblin 13]', '  Captain 1 13', '  Goblin 2 13', 'Goblin 1 12', 'Aria null'])
    expect(startCombatCommand(setup)).toMatchObject({ tokenIds: ['t1'], groups: [{ tokenIds: ['t3', 't2'], initiative: 13 }], initiatives: { t1: 12 } })
  })

  it('takes two or more ticked monsters', () => {
    expect(() => groupSetupRows(opened(), ['t1'], dice(9))).toThrow(/two or more/)
    expect(() => groupSetupRows(opened(), ['t1', 'p1'], dice(9))).toThrow(/monsters/)
    expect(() => groupSetupRows(setTakesPart(opened(), 't2', false), ['t1', 't2'], dice(9))).toThrow(/take part/)
  })

  it('names a Group from its Stat Blocks until the DM renames it', () => {
    let setup = groupSetupRows(opened(), ['t1', 't2'], dice(9))
    const id = firstGroupId(setup)
    expect(lines(setup)[1]).toBe('[Goblins 11]')
    setup = renameSetupGroup(setup, id, 'Ambushers')
    expect(lines(setup)[1]).toBe('[Ambushers 11]')
    expect(startCombatCommand(setup).groups).toEqual([{ tokenIds: ['t1', 't2'], name: 'Ambushers', initiative: 11 }])
  })

  it("typing or rerolling a member's initiative sets the whole Group's", () => {
    let setup = groupSetupRows(opened(), ['t1', 't2'], dice(9))
    setup = setSetupInitiative(setup, 't2', 4)
    expect(lines(setup).slice(1, 4)).toEqual(['[Goblins 4]', '  Goblin 1 4', '  Goblin 2 4'])
    setup = rerollSetup(setup, 't1', dice(15))
    expect(lines(setup).slice(0, 3)).toEqual(['[Goblins 17]', '  Goblin 1 17', '  Goblin 2 17'])
  })

  it('grouping members of a Group takes them out of it, and a Group left with one member ends', () => {
    let setup = groupSetupRows(opened(), ['t1', 't2'], dice(9))
    setup = groupSetupRows(setup, ['t2', 't3'], dice(1))
    expect(lines(setup)).toEqual(['Goblin 1 11', '[Captain & Goblin 5]', '  Captain 1 5', '  Goblin 2 5', 'Aria null'])
  })

  it('unticking a member takes it out of its Group; Ungroup ends one, members keeping its initiative', () => {
    let setup = groupSetupRows(opened(), ['t1', 't2', 't3'], dice(9))
    setup = setTakesPart(setup, 't3', false)
    // Rolled 9 + (2 + 2 + 5) / 3 = 12 as three.
    expect(lines(setup)).toEqual(['Captain 1 12', '[Goblins 12]', '  Goblin 1 12', '  Goblin 2 12', 'Aria null'])
    const id = firstGroupId(setup)
    setup = ungroupSetup(setup, id)
    expect(lines(setup)).toEqual(['Captain 1 12', 'Goblin 1 12', 'Goblin 2 12', 'Aria null'])
    expect(startCombatCommand(setup).groups).toEqual([])
  })
})

describe('dragging rows and Groups on the Start combat screen (ADR-0018)', () => {
  const opened = () => newCombatSetup(input, dice(10, 3, 7))
  const lines = (setup: ReturnType<typeof newCombatSetup>) =>
    setupLines(setup).map((l) => (l.kind === 'group' ? `[${l.group.name} ${l.group.initiative}]` : `${l.inGroup ? '  ' : ''}${l.row.name} ${l.row.initiative}`))

  it('moves a row to where its gap is, keeping its initiative', () => {
    let setup = drag(opened(), { rowId: 't2' }, 'row:t3')
    expect(lines(setup)).toEqual(['Goblin 2 5', 'Captain 1 12', 'Goblin 1 12', 'Aria null'])
    setup = drag(setup, { rowId: 'p1' }, 'row:t3')
    expect(lines(setup)).toEqual(['Goblin 2 5', 'Aria null', 'Captain 1 12', 'Goblin 1 12'])
    setup = drag(setup, { rowId: 't2' }, 'end')
    expect(lines(setup)).toEqual(['Aria null', 'Captain 1 12', 'Goblin 1 12', 'Goblin 2 5'])
  })

  it('a dragged row moves again by initiative only once one is typed for it', () => {
    let setup = drag(opened(), { rowId: 't2' }, 'row:t3')
    setup = placeSetupRow(setSetupInitiative(setup, 'p1', 13), 'p1')
    expect(lines(setup)).toEqual(['Aria 13', 'Goblin 2 5', 'Captain 1 12', 'Goblin 1 12'])
    setup = placeSetupRow(setSetupInitiative(setup, 't2', 5), 't2')
    expect(lines(setup)).toEqual(['Aria 13', 'Captain 1 12', 'Goblin 1 12', 'Goblin 2 5'])
  })

  it('leaving a box whose initiative did not change keeps the dragged order; a changed one moves its row', () => {
    let setup = drag(opened(), { rowId: 't2' }, 'row:t3')
    // Tabbing through Goblin 2's box (5 on entering, 5 on leaving) and Aria's empty one moves nothing.
    setup = leaveSetupBox(setup, 't2', 5)
    setup = leaveSetupBox(setup, 'p1', null)
    expect(lines(setup)).toEqual(['Goblin 2 5', 'Captain 1 12', 'Goblin 1 12', 'Aria null'])
    // Typed and typed back is no change either.
    setup = leaveSetupBox(setSetupInitiative(setSetupInitiative(setup, 't2', 9), 't2', 5), 't2', 5)
    expect(lines(setup)).toEqual(['Goblin 2 5', 'Captain 1 12', 'Goblin 1 12', 'Aria null'])
    setup = leaveSetupBox(setSetupInitiative(setup, 't2', 6), 't2', 5)
    expect(lines(setup)).toEqual(['Captain 1 12', 'Goblin 1 12', 'Goblin 2 6', 'Aria null'])
  })

  it('a monster whose gap is inside a Group joins it there, with its initiative', () => {
    const grouped = groupSetupRows(opened(), ['t1', 't2'], dice(9))
    const g = grouped.groups[0].id
    expect(lines(grouped)).toEqual(['Captain 1 12', '[Goblins 11]', '  Goblin 1 11', '  Goblin 2 11', 'Aria null'])
    expect(lines(drag(grouped, { rowId: 't3' }, `row:p1 in ${g}`))).toEqual(['[Goblins & Captain 11]', '  Goblin 1 11', '  Goblin 2 11', '  Captain 1 11', 'Aria null'])
    expect(lines(drag(grouped, { rowId: 't3' }, `row:t2 in ${g}`))).toEqual(['[Goblins & Captain 11]', '  Goblin 1 11', '  Captain 1 11', '  Goblin 2 11', 'Aria null'])
  })

  it('a gap just above the header is outside the Group; a PC never gets one inside it', () => {
    const grouped = groupSetupRows(opened(), ['t1', 't2'], dice(9))
    const g = grouped.groups[0].id
    expect(lines(drag(grouped, { rowId: 'p1' }, `group:${g}`))).toEqual(['Captain 1 12', 'Aria null', '[Goblins 11]', '  Goblin 1 11', '  Goblin 2 11'])
    expect(() => drag(grouped, { rowId: 'p1' }, `row:t2 in ${g}`)).toThrow(/No gap/)
  })

  it('a member dragged out of its Group leaves it and lands exactly where it was dropped', () => {
    const three = groupSetupRows(opened(), ['t1', 't2', 't3'], dice(9))
    expect(lines(three)).toEqual(['[Captain & Goblins 12]', '  Captain 1 12', '  Goblin 1 12', '  Goblin 2 12', 'Aria null'])
    expect(lines(drag(three, { rowId: 't1' }, 'row:p1'))).toEqual(['[Captain & Goblin 12]', '  Captain 1 12', '  Goblin 2 12', 'Goblin 1 12', 'Aria null'])
    expect(lines(drag(three, { rowId: 't1' }, 'end'))).toEqual(['[Captain & Goblin 12]', '  Captain 1 12', '  Goblin 2 12', 'Aria null', 'Goblin 1 12'])
  })

  it('a whole Group moves as a block, its members keeping their order and initiative', () => {
    const grouped = groupSetupRows(opened(), ['t1', 't2'], dice(9))
    const g = grouped.groups[0].id
    expect(lines(drag(grouped, { groupId: g }, 'end'))).toEqual(['Captain 1 12', 'Aria null', '[Goblins 11]', '  Goblin 1 11', '  Goblin 2 11'])
    expect(lines(drag(grouped, { groupId: g }, 'row:t3'))).toEqual(['[Goblins 11]', '  Goblin 1 11', '  Goblin 2 11', 'Captain 1 12', 'Aria null'])
  })

  it('a hidden Lair right under a Group never ends up inside it', () => {
    let setup = groupSetupRows(opened(), ['t1', 't2'], dice(9))
    setup = placeSetupRow(setSetupInitiative(setup, 't1', 25), 't1')
    expect(setup.rows.map((r) => r.id)).toEqual(['t1', 't2', LAIR_ORDER_KEY, 't3', 'p1'])
    const g = setup.groups[0].id
    expect(lines(drag(setup, { rowId: 't3' }, `row:p1 in ${g}`))).toEqual(['[Goblins & Captain 25]', '  Goblin 1 25', '  Goblin 2 25', '  Captain 1 25', 'Aria null'])
    expect(lines(drag(setup, { rowId: 'p1' }, 'row:t3'))).toEqual(['[Goblins 25]', '  Goblin 1 25', '  Goblin 2 25', 'Aria null', 'Captain 1 12'])
  })

  it('the Lair can be dragged too', () => {
    const setup = newCombatSetup({ ...input, projectLairActions: 1 }, dice(10, 3, 7))
    expect(lines(setup)[0]).toBe('Lair 20')
    expect(lines(drag(setup, { rowId: LAIR_ORDER_KEY }, 'row:p1'))).toEqual(['Captain 1 12', 'Goblin 1 12', 'Goblin 2 5', 'Lair 20', 'Aria null'])
  })
})

describe('Begin keeps the order on the Start combat screen (ADR-0016)', () => {
  it('sends the ticked rows top to bottom, the Lair at its place', () => {
    let setup = newCombatSetup({ ...input, projectLairActions: 1 }, dice(10, 3, 7))
    setup = drag(setup, { rowId: LAIR_ORDER_KEY }, 'row:p1')
    setup = drag(setup, { rowId: 'p1' }, 'row:t3')
    setup = setTakesPart(setup, 't1', false)
    expect(startCombatCommand(setup).order).toEqual(['p1', 't3', 't2', LAIR_ORDER_KEY])
  })

  it('leaves out the Lair when it does not join', () => {
    expect(startCombatCommand(newCombatSetup(input, dice(10, 3, 7))).order).toEqual(['t3', 't1', 't2', 'p1'])
  })
})
