import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'
import { featureOneLiner, turnBox, type TurnBox } from './turnBox'

describe("a feature's one-liner in the Turn box", () => {
  it('reads a melee attack as to-hit, reach and damage', () => {
    expect(featureOneLiner('Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 11 (2d8 + 2) piercing damage.')).toBe(
      '+4 to hit · reach 5 ft. · 11 (2d8 + 2) piercing',
    )
  })

  it('reads a ranged attack with its range', () => {
    expect(featureOneLiner('Ranged Weapon Attack: +4 to hit, range 80/320 ft., one target. Hit: 5 (1d6 + 2) piercing damage.')).toBe(
      '+4 to hit · range 80/320 ft. · 5 (1d6 + 2) piercing',
    )
  })

  it('keeps both reach and range of a melee-or-ranged attack, and every damage it deals', () => {
    expect(featureOneLiner('Melee or Ranged Weapon Attack: +5 to hit, reach 5 ft. or range 30/120 ft., one target. Hit: 6 (1d6 + 3) piercing damage.')).toBe(
      '+5 to hit · reach 5 ft. or range 30/120 ft. · 6 (1d6 + 3) piercing',
    )
    expect(featureOneLiner('Melee Weapon Attack: +17 to hit, reach 15 ft., one target. Hit: 21 (2d10 + 10) piercing damage plus 14 (4d6) fire damage.')).toBe(
      '+17 to hit · reach 15 ft. · 21 (2d10 + 10) piercing + 14 (4d6) fire',
    )
  })

  it('reads a flat damage without dice', () => {
    expect(featureOneLiner('Melee Weapon Attack: +0 to hit, reach 5 ft., one target. Hit: 1 slashing damage.')).toBe('+0 to hit · reach 5 ft. · 1 slashing')
  })

  it('adds the save DC an attack or area calls for', () => {
    expect(
      featureOneLiner('Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 7 (2d4 + 2) piercing damage. If the target is a creature, it must succeed on a DC 11 Strength saving throw or be knocked prone.'),
    ).toBe('+4 to hit · reach 5 ft. · 7 (2d4 + 2) piercing · DC 11 Strength')
    expect(
      featureOneLiner('The dragon exhales fire in a 60-foot cone. Each creature in that area must make a DC 21 Dexterity saving throw, taking 63 (18d6) fire damage on a failed save.'),
    ).toBe('63 (18d6) fire · DC 21 Dexterity')
  })

  it('reads 2024 stat blocks the same way', () => {
    expect(featureOneLiner('Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage.')).toBe('+4 to hit · reach 5 ft. · 5 (1d6 + 2) Slashing')
    expect(featureOneLiner('Dexterity Saving Throw: DC 21, each creature in a 60-foot Cone. Failure: 63 (18d6) Fire damage. Success: Half damage.')).toBe(
      '63 (18d6) Fire · DC 21 Dexterity',
    )
  })

  it('falls back to the first sentence, cut short at a word when long', () => {
    expect(featureOneLiner('The giant makes two greatclub attacks.')).toBe('The giant makes two greatclub attacks.')
    expect(featureOneLiner('The goblin can take the Disengage or Hide action as a bonus action on each of its turns. It is sneaky.')).toBe(
      'The goblin can take the Disengage or Hide action as a bonus action on each of…',
    )
    expect(featureOneLiner('Tail attack.')).toBe('Tail attack.')
  })
})

const goblin: StatBlock = {
  id: 'goblin',
  name: 'Goblin',
  size: 'small',
  ac: 15,
  hp: 7,
  speed: '30 ft.',
  traits: [{ name: 'Nimble Escape', text: 'The goblin can take the Disengage or Hide action as a bonus action on each of its turns.' }],
  actions: [
    { name: 'Scimitar', text: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.' },
    { name: 'Shortbow', text: 'Ranged Weapon Attack: +4 to hit, range 80/320 ft., one target. Hit: 5 (1d6 + 2) piercing damage.' },
  ],
  bonusActions: [{ name: 'Dash', text: 'The goblin dashes.' }],
  reactions: [{ name: 'Duck', text: 'The goblin ducks.' }],
}
const dragon: StatBlock = {
  id: 'dragon',
  name: 'Dragon',
  size: 'huge',
  ac: 19,
  hp: 256,
  speed: '40 ft., fly 80 ft.',
  actions: [{ name: 'Bite', text: 'Melee Weapon Attack: +14 to hit, reach 10 ft., one target. Hit: 19 (2d10 + 8) piercing damage.' }],
  legendaryActions: [
    { name: 'Detect', text: 'The dragon makes a Wisdom (Perception) check.' },
    { name: 'Tail Attack', text: 'The dragon makes a tail attack.' },
  ],
  lairActions: [{ name: 'Magma Eruption', text: 'Magma erupts from a point on the ground.' }],
}
const lich: StatBlock = { id: 'lich', name: 'Lich', size: 'medium', ac: 17, hp: 135, speed: '30 ft.', lairActions: [{ name: 'Tether', text: 'The lich tethers a creature.' }] }

/** A Map with the given Stat Blocks placed left to right, in Combat, rolling the given d20s in turn. */
function fight(statBlocks: StatBlock[], rolls: number[], options: { pc?: string } = {}) {
  const session = new Session({ rollD20: () => rolls.shift() ?? 1 })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  statBlocks.forEach((statBlock, i) => session.dispatch({ type: 'addToken', statBlock, at: { x: 150 + 100 * i, y: 150 } }))
  if (options.pc) session.dispatch({ type: 'addPc', name: options.pc })
  session.dispatch({ type: 'startCombat' })
  return session
}

/** Moves the turn on until `name` takes it, and returns its Turn box then. */
function turnOf(session: Session, name: string): TurnBox {
  for (let i = 0; i < 20 && !session.dmModel().combat!.combatants.find((c) => c.name === name)?.active; i++) session.dispatch({ type: 'nextTurn' })
  expect(session.dmModel().combat!.combatants.find((c) => c.active)?.name).toBe(name)
  return turnBox(session.dmModel())!
}

/** The Turn box's sections as titles and rows: a feature by its name, a sub-heading as `# label`, a dimmed row with `~`. */
function outline(turn: TurnBox) {
  return turn.sections.map((s) => ({
    title: s.title,
    rows: s.rows.map((r) => {
      const dim = r.kind !== 'heading' && r.dimmed ? '~' : ''
      if (r.kind === 'feature') return `${dim}${r.feature.name}`
      if (r.kind === 'legendary') return `${dim}# ${r.combatant.name}`
      return `# ${r.label}`
    }),
  }))
}

describe('what the Turn box shows', () => {
  it('shows nothing outside Combat', () => {
    expect(turnBox(new Session().dmModel())).toBeNull()
  })

  it("on a monster's turn: its Actions, with Bonus actions and Reactions under their own sub-headings, then its Traits", () => {
    const turn = turnOf(fight([goblin], [10]), 'Goblin 1')
    expect(turn.round).toBe(1)
    expect(turn.active.name).toBe('Goblin 1')
    expect(turn.statBlock?.ac).toBe(15)
    expect(outline(turn)).toEqual([
      { title: 'Actions', rows: ['Scimitar', 'Shortbow', '# Bonus actions', 'Dash', '# Reactions', 'Duck'] },
      { title: 'Traits', rows: ['Nimble Escape'] },
    ])
  })

  it("gives each feature its one-liner and casts it from the active monster's own Token", () => {
    const session = fight([goblin], [10])
    const turn = turnOf(session, 'Goblin 1')
    expect(turn.sections[0].rows[0]).toMatchObject({
      kind: 'feature',
      summary: '+4 to hit · reach 5 ft. · 5 (1d6 + 2) slashing',
      casterTokenId: session.dmModel().tokens[0].id,
      dimmed: false,
    })
  })

  it("on a PC's turn: only Legendary and Lair, and nothing without them", () => {
    expect(outline(turnOf(fight([goblin], [10], { pc: 'Aria' }), 'Aria'))).toEqual([])

    const session = fight([dragon, goblin], [15, 10], { pc: 'Aria' })
    const turn = turnOf(session, 'Aria')
    expect(turn.active.kind).toBe('pc')
    expect(turn.statBlock).toBeNull()
    expect(outline(turn)).toEqual([
      { title: 'Legendary', rows: ['# Dragon 1', 'Detect', 'Tail Attack'] },
      { title: 'Lair', rows: ['Magma Eruption'] },
    ])
  })

  it("carries the active PC, for its Combat options, and none on a monster's or the Lair's turn", () => {
    const session = fight([dragon], [15], { pc: 'Aria' })
    session.dispatch({ type: 'addPc', name: 'Bran' })
    for (const name of ['Aria', 'Bran']) expect(turnOf(session, name).pc).toEqual(session.dmModel().pcs.find((p) => p.name === name))
    expect(turnOf(session, 'Dragon 1').pc).toBeNull()
    expect(turnOf(session, 'Lair').pc).toBeNull()
  })

  it("dims a monster's legendary actions on its own turn, and casts them from its own Token", () => {
    const session = fight([dragon], [15])
    const turn = turnOf(session, 'Dragon 1')
    expect(outline(turn)).toEqual([
      { title: 'Actions', rows: ['Bite'] },
      { title: 'Legendary', rows: ['~# Dragon 1', '~Detect', '~Tail Attack'] },
      { title: 'Lair', rows: ['Magma Eruption'] },
    ])
    expect(turn.sections[1].rows[1]).toMatchObject({ casterTokenId: session.dmModel().tokens[0].id })
  })

  it('lists every living monster with legendary actions, and leaves out a dead one', () => {
    const session = fight([dragon, dragon, goblin], [15, 14, 10])
    expect(outline(turnOf(session, 'Goblin 1')).find((s) => s.title === 'Legendary')?.rows).toEqual(['# Dragon 1', 'Detect', 'Tail Attack', '# Dragon 2', 'Detect', 'Tail Attack'])

    session.dispatch({ type: 'setHp', tokenId: session.dmModel().tokens[1].id, hp: { current: 0 } })
    expect(outline(turnBox(session.dmModel())!).find((s) => s.title === 'Legendary')?.rows).toEqual(['# Dragon 1', 'Detect', 'Tail Attack'])
  })

  it("on the Lair's turn: its lair actions per Stat Block, each headed by its name when there is more than one source", () => {
    const session = fight([dragon, lich], [15, 10])
    const turn = turnOf(session, 'Lair')
    expect(turn.statBlock).toBeNull()
    expect(outline(turn)).toEqual([
      { title: 'Legendary', rows: ['# Dragon 1', 'Detect', 'Tail Attack'] },
      { title: 'Lair', rows: ['# Dragon', 'Magma Eruption', '# Lich', 'Tether'] },
    ])
    const [dragonToken, lichToken] = session.dmModel().tokens
    expect(turn.sections[1].rows[1]).toMatchObject({ casterTokenId: dragonToken.id })
    expect(turn.sections[1].rows[3]).toMatchObject({ casterTokenId: lichToken.id })
  })

  it("heads the place's own lair actions as \"This place\" next to a Stat Block's", () => {
    const session = fight([lich], [10])
    session.dispatch({ type: 'addLairAction', name: 'Falling Rocks', text: 'Rocks fall.' })
    const lair = outline(turnOf(session, 'Lich 1')).find((s) => s.title === 'Lair')
    expect(lair?.rows).toEqual(['# Lich', 'Tether', '# This place', 'Falling Rocks'])
  })

  it('finds the Stat Blocks of monsters whose Tokens are on another Map', () => {
    const session = fight([dragon, goblin], [15, 10])
    session.dispatch({ type: 'addMap', bytes: fakePng(600, 400), name: 'Cave' })

    const turn = turnOf(session, 'Goblin 1')
    expect(turn.statBlock?.ac).toBe(15)
    expect(outline(turn)).toEqual([
      { title: 'Actions', rows: ['Scimitar', 'Shortbow', '# Bonus actions', 'Dash', '# Reactions', 'Duck'] },
      { title: 'Traits', rows: ['Nimble Escape'] },
      { title: 'Legendary', rows: ['# Dragon 1', 'Detect', 'Tail Attack'] },
      { title: 'Lair', rows: ['Magma Eruption'] },
    ])
    const goblinToken = turn.active.tokenId
    expect(turn.sections[0].rows[0]).toMatchObject({ casterTokenId: goblinToken })
  })

  it('carries the Lair Combatant for its Used this round tick, on every turn', () => {
    const session = fight([lich, goblin], [15, 10])
    expect(turnOf(session, 'Goblin 1').lair?.name).toBe('Lair')
    expect(turnOf(fight([goblin], [10]), 'Goblin 1').lair).toBeNull()
  })
})

describe("the Turn box's Conditions", () => {
  it('lists the active Combatant\'s Conditions, marking the ones that end on this turn, and others\' that end on it', () => {
    const session = fight([goblin, goblin], [15, 10])
    const id = (name: string) => session.dmModel().combat!.combatants.find((c) => c.name === name)!.id
    turnOf(session, 'Goblin 1')
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), tag: 'Hexed' })
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'poisoned', ends: { combatantId: id('Goblin 1'), at: 'end', rounds: 1 } })
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 2'), condition: 'frightened', ends: { combatantId: id('Goblin 1'), at: 'end', rounds: 1 } })
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 2'), condition: 'prone' })
    const chips = (turn: TurnBox) => turn.conditions.map((c) => `${c.bearer.name}: ${c.condition.label}${c.endsThisTurn ? ' (ends this turn)' : ''}`)

    // Round 1: "until the end of its next turn" is in Round 2.
    expect(chips(turnBox(session.dmModel())!)).toEqual(['Goblin 1: Hexed', 'Goblin 1: Poisoned'])

    session.dispatch({ type: 'nextTurn' })
    session.dispatch({ type: 'nextTurn' })
    expect(chips(turnOf(session, 'Goblin 1'))).toEqual(['Goblin 1: Hexed', 'Goblin 1: Poisoned (ends this turn)', 'Goblin 2: Frightened (ends this turn)'])
  })
})
