import { strFromU8, strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng, format11Files } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', colour: '#aa3322', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }
const ogre: StatBlock = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 59, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } }

function dice(...faces: number[]) {
  return () => {
    const face = faces.shift()
    if (face === undefined) throw new Error('Out of test dice')
    return face
  }
}

/** A Session with a Map revealed all over, so every Token is one players can see. */
function arena(rolls: number[] = []) {
  const session = new Session({ rollD20: dice(...rolls) })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const all = session.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1000, y: 1000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [all], revealed: true })
  return session
}

const place = (session: Session, statBlock: StatBlock, x: number) => session.dispatch({ type: 'addToken', statBlock, at: { x, y: 150 } }).createdId!
const strip = (session: Session) => session.playerModel()!.combat
const names = (session: Session) => strip(session)!.combatants.map((c) => c.name)

describe('the Turn Order Strip in the Player Screen model', () => {
  it('is there only while Combat is going on, in turn order with the Round, and never shows initiative', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'addPc', name: 'Aria' })
    session.dispatch({ type: 'send' })
    expect(strip(session)).toBeNull()

    session.dispatch({ type: 'startCombat' })

    expect(strip(session)).toEqual({
      round: 1,
      edge: 'left',
      flipped: false,
      size: 1,
      combatants: [
        { id: expect.any(String), kind: 'monster', name: 'G1', health: 'Healthy', active: true, dead: false, conditions: [], groupId: null, friendly: false },
        { id: expect.any(String), kind: 'monster', name: 'O1', health: 'Healthy', active: false, dead: false, conditions: [], groupId: null, friendly: false },
        { id: expect.any(String), kind: 'pc', name: 'Aria', health: null, active: false, dead: false, conditions: [], groupId: null, friendly: false, colour: '#3d8bfd' },
      ],
      groups: [],
    })
    session.dispatch({ type: 'endCombat' })
    expect(strip(session)).toBeNull()
  })

  it('leaves out a Combatant whose Token players have not been Sent, until a Send', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    session.dispatch({ type: 'send' })
    place(session, ogre, 450)
    session.dispatch({ type: 'startCombat' })

    expect(names(session)).toEqual(['G1'])
    session.dispatch({ type: 'send' })
    expect(names(session)).toEqual(['G1', 'O1'])
  })

  it('keeps a card once shown until End combat, even when its Token goes back under Fog or is hidden', () => {
    const session = arena([10, 3, 10, 3])
    const g1 = place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    expect(names(session)).toEqual(['G1', 'O1'])

    const areaId = session.dmModel().areas[0].id
    session.dispatch({ type: 'setRevealed', areaIds: [areaId], revealed: false })
    session.dispatch({ type: 'send' })
    expect(session.playerModel()!.tokens).toEqual([])
    expect(names(session)).toEqual(['G1', 'O1'])
    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -4 })
    expect(strip(session)!.combatants[0]).toMatchObject({ name: 'G1', health: 'Bloodied' })
    session.dispatch({ type: 'setRevealed', areaIds: [areaId], revealed: true })
    session.dispatch({ type: 'updateToken', tokenId: g1, changes: { hiddenFromPlayers: true } })
    session.dispatch({ type: 'send' })
    expect(names(session)).toEqual(['G1', 'O1'])

    session.dispatch({ type: 'endCombat' })
    session.dispatch({ type: 'startCombat', tokenIds: session.dmModel().tokens.map((t) => t.id) })
    // A new Combat starts afresh: only the Tokens players see now.
    expect(names(session)).toEqual(['O1'])
  })

  it('shows a card only once its Token is Sent, revealed and not hidden from players', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    const o1 = place(session, ogre, 450)
    session.dispatch({ type: 'updateToken', tokenId: o1, changes: { hiddenFromPlayers: true } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat', tokenIds: session.dmModel().tokens.map((t) => t.id) })
    expect(names(session)).toEqual(['G1'])

    session.dispatch({ type: 'updateToken', tokenId: o1, changes: { hiddenFromPlayers: false } })
    expect(names(session)).toEqual(['G1'])
    session.dispatch({ type: 'send' })
    expect(names(session)).toEqual(['G1', 'O1'])
  })

  it('shows a card for a Token whose centre is under Fog but whose edge lies in a revealed Area', () => {
    const session = new Session({ rollD20: dice(10, 3) })
    session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 500, y: 1000 } }] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    const o1 = place(session, ogre, 600)
    session.dispatch({ type: 'moveToken', tokenId: o1, to: { x: 560, y: 150 }, offGrid: true })
    place(session, goblin, 850)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat', tokenIds: session.dmModel().tokens.map((t) => t.id) })

    expect(names(session)).toEqual(['O1'])
  })

  it('keeps cards shown through Undo of an earlier step and brings them back with Undo of End combat', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'nextTurn' })
    const areaId = session.dmModel().areas[0].id
    session.dispatch({ type: 'setRevealed', areaIds: [areaId], revealed: false })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'undo' })
    expect(names(session)).toEqual(['G1', 'O1'])
    session.dispatch({ type: 'endCombat' })
    session.dispatch({ type: 'undo' })
    expect(names(session)).toEqual(['G1', 'O1'])
  })

  it('keeps the shown cards in the saved Project', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'setRevealed', areaIds: [session.dmModel().areas[0].id], revealed: false })
    session.dispatch({ type: 'send' })

    expect(names(Session.load(session.save()))).toEqual(['G1', 'O1'])
  })

  it('tells which Group each card belongs to, named from the members players have seen unless the DM renamed it', () => {
    const session = arena([10, 3, 12, 15])
    place(session, goblin, 150)
    place(session, goblin, 250)
    const o1 = place(session, ogre, 450)
    session.dispatch({ type: 'updateToken', tokenId: o1, changes: { hiddenFromPlayers: true } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat', tokenIds: session.dmModel().tokens.map((t) => t.id) })
    const ids = session.dmModel().combat!.combatants.map((c) => c.id)
    const groupId = session.dispatch({ type: 'groupCombatants', combatantIds: ids }).createdId!

    expect(strip(session)!.groups).toEqual([{ id: groupId, name: 'Goblins', friendly: false }])
    expect(strip(session)!.combatants.map((c) => [c.name, c.groupId])).toEqual([
      ['G1', groupId],
      ['G2', groupId],
    ])
    session.dispatch({ type: 'renameGroup', groupId, name: 'Ambush' })
    expect(strip(session)!.groups).toEqual([{ id: groupId, name: 'Ambush', friendly: false }])
  })

  it('leaves out a Group none of whose members players have seen', () => {
    const session = arena([10, 3, 5, 8])
    place(session, goblin, 150)
    session.dispatch({ type: 'send' })
    place(session, ogre, 450)
    place(session, ogre, 550)
    session.dispatch({ type: 'startCombat', tokenIds: session.dmModel().tokens.map((t) => t.id) })
    const ogres = session.dmModel().combat!.combatants.filter((c) => c.name.startsWith('Ogre')).map((c) => c.id)
    session.dispatch({ type: 'groupCombatants', combatantIds: ogres })

    expect(strip(session)!.groups).toEqual([])
    expect(strip(session)!.combatants.map((c) => [c.name, c.groupId])).toEqual([['G1', null]])
  })

  it('shows Health Descriptions live unless hidden, and greys a Dead monster until it is removed', () => {
    const session = arena([10, 3])
    const g1 = place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    const [goblinCombatant, ogreCombatant] = strip(session)!.combatants

    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -4 })
    expect(strip(session)!.combatants[0]).toMatchObject({ health: 'Bloodied', dead: false })
    session.dispatch({ type: 'setHealthHidden', combatantId: ogreCombatant.id, hidden: true })
    expect(strip(session)!.combatants[1].health).toBeNull()

    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -10 })
    expect(strip(session)!.combatants[0]).toMatchObject({ health: 'Dead', dead: true })
    session.dispatch({ type: 'removeCombatant', combatantId: goblinCombatant.id })
    expect(names(session)).toEqual(['O1'])
  })

  it('moves the active turn at once on Next turn, and back at once on Undo', () => {
    const session = arena([10, 3])
    place(session, goblin, 150)
    place(session, ogre, 450)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    const activeName = () => strip(session)!.combatants.find((c) => c.active)?.name

    session.dispatch({ type: 'nextTurn' })
    expect(activeName()).toBe('O1')
    session.dispatch({ type: 'nextTurn' })
    expect([activeName(), strip(session)!.round]).toEqual(['G1', 2])
    session.dispatch({ type: 'undo' })
    expect([activeName(), strip(session)!.round]).toEqual(['O1', 1])
  })

  it('sits on the edge picked in the Player Screen settings, by default a short edge of the Player Display', () => {
    const session = arena([5])
    place(session, goblin, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    expect(strip(session)!.edge).toBe('left')

    session.dispatch({ type: 'setDisplay', widthPx: 1080, heightPx: 1920 })
    expect(strip(session)!.edge).toBe('top')
    session.dispatch({ type: 'setDisplay', stripEdge: 'right' })
    expect(strip(session)!.edge).toBe('right')
    expect(session.dmModel().display.stripEdge).toBe('right')
    // Rotating the Player Viewport leaves it where it is.
    session.dispatch({ type: 'rotatePlayerViewport', rotation: 90 })
    session.dispatch({ type: 'send' })
    expect(strip(session)!.edge).toBe('right')
    expect(() => session.dispatch({ type: 'setDisplay', stripEdge: 'middle' as never })).toThrow()
  })

  it('keeps the picked edge when the Project is saved and reopened', () => {
    const session = arena()
    session.dispatch({ type: 'setDisplay', stripEdge: 'bottom' })
    const reopened = Session.load(session.save())
    expect(reopened.dmModel().display.stripEdge).toBe('bottom')
  })

  it('flips its text to face the far side of the table, live, and keeps the flip in the Project', () => {
    const session = arena([5])
    place(session, goblin, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    expect(strip(session)!.flipped).toBe(false)

    session.dispatch({ type: 'setDisplay', stripFlipped: true })

    expect(strip(session)!.flipped).toBe(true)
    expect(session.dmModel().display.stripFlipped).toBe(true)
    expect(Session.load(session.save()).dmModel().display.stripFlipped).toBe(true)
  })

  it('opens a format 9 Project unflipped', () => {
    const session = arena()
    const files = format11Files(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    expect(json.formatVersion).toBe(11)
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 9 }))

    expect(Session.load(zipSync(files)).dmModel().display.stripFlipped ?? false).toBe(false)
  })

  it('grows the Strip to the picked size, live, keeps it in the Project and rejects other sizes', () => {
    const session = arena([5])
    place(session, goblin, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    expect(strip(session)!.size).toBe(1)

    session.dispatch({ type: 'setDisplay', stripSize: 2.5 })

    expect(strip(session)!.size).toBe(2.5)
    expect(session.dmModel().display.stripSize).toBe(2.5)
    expect(Session.load(session.save()).dmModel().display.stripSize).toBe(2.5)
    for (const bad of [0, 0.5, 1.25, 4, Number.NaN]) {
      expect(() => session.dispatch({ type: 'setDisplay', stripSize: bad as never })).toThrow()
    }
    expect(strip(session)!.size).toBe(2.5)
  })

  it('opens an older Project at Strip size 1', () => {
    const session = arena([5])
    place(session, goblin, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    const files = format11Files(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    expect(json.display?.stripSize).toBeUndefined()

    expect(strip(Session.load(zipSync(files)))!.size).toBe(1)
  })

  it('swaps to the opposite edge, keeping the flip', () => {
    const session = arena([5])
    place(session, goblin, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'setDisplay', stripFlipped: true })

    session.dispatch({ type: 'swapStripSide' })
    expect(strip(session)).toMatchObject({ edge: 'right', flipped: true })
    session.dispatch({ type: 'setDisplay', stripEdge: 'top' })
    session.dispatch({ type: 'swapStripSide' })
    expect(strip(session)!.edge).toBe('bottom')
    session.dispatch({ type: 'swapStripSide' })
    expect(strip(session)!.edge).toBe('top')
  })

  it('shows the 5e conditions on a Combatant, never free-text tags', () => {
    const session = arena([10])
    place(session, goblin, 150)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    const [g1] = strip(session)!.combatants

    session.dispatch({ type: 'addCondition', combatantId: g1.id, condition: 'poisoned' })
    session.dispatch({ type: 'addCondition', combatantId: g1.id, tag: 'Hexed' })
    session.dispatch({ type: 'addCondition', combatantId: g1.id, condition: 'prone' })

    expect(strip(session)!.combatants[0].conditions).toEqual([
      { kind: '5e', condition: 'poisoned', turnsLeft: null, ends: null },
      { kind: '5e', condition: 'prone', turnsLeft: null, ends: null },
    ])
  })

  it('tells for each Condition its turns left, start or end, and whose turn, left out when it is the card’s own (ADR-0027)', () => {
    const session = arena([10, 3, 12, 15])
    place(session, goblin, 150)
    place(session, ogre, 450)
    const hidden = place(session, ogre, 650)
    session.dispatch({ type: 'updateToken', tokenId: hidden, changes: { hiddenFromPlayers: true } })
    session.dispatch({ type: 'addPc', name: 'Aria' })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    const id = (name: string) => session.dmModel().combat!.combatants.find((c) => c.name === name)!.id
    const conditionsOf = (name: string) => strip(session)!.combatants.find((c) => c.name === name)!.conditions

    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), condition: 'poisoned', ends: { combatantId: id('Goblin 1'), at: 'end', rounds: 2 } })
    session.dispatch({ type: 'addCondition', combatantId: id('Goblin 1'), custom: { name: 'Hexed' }, ends: { combatantId: id('Aria'), at: 'start', rounds: 3 } })
    // Ending on the turn of a Combatant players have not seen: they are not told whose, only that it is someone's.
    session.dispatch({ type: 'addCondition', combatantId: id('Aria'), condition: 'frightened', ends: { combatantId: id('Ogre 2'), at: 'end', rounds: 1 } })

    // Set on G1's own turn: it reads the Rounds chosen.
    expect(conditionsOf('G1')).toEqual([
      { kind: '5e', condition: 'poisoned', turnsLeft: 2, ends: { at: 'end', whose: null } },
      { kind: 'custom', name: 'Hexed', turnsLeft: 3, ends: { at: 'start', whose: 'Aria' } },
    ])
    // Not whose, but not the card's own turn either.
    expect(conditionsOf('Aria')).toEqual([{ kind: '5e', condition: 'frightened', turnsLeft: 1, ends: { at: 'end', whose: '?' } }])
  })

  it('leaves out whose turn a Group member’s Condition ends on when it is a member of the same Group, whose turn is the card’s own', () => {
    const session = arena([10, 3, 12])
    place(session, goblin, 150)
    place(session, goblin, 250)
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })
    const [g1, g2] = session.dmModel().combat!.combatants.map((c) => c.id)
    session.dispatch({ type: 'groupCombatants', combatantIds: [g1, g2] })

    session.dispatch({ type: 'addCondition', combatantId: g1, condition: 'prone', ends: { combatantId: g2, at: 'start', rounds: 1 } })
    expect(strip(session)!.combatants.find((c) => c.id === g1)!.conditions).toEqual([{ kind: '5e', condition: 'prone', turnsLeft: 1, ends: { at: 'start', whose: null } }])
  })

  it('shows the Lair as "Lair", in its place in the order', () => {
    const session = arena([10])
    place(session, goblin, 150)
    session.dispatch({ type: 'addLairAction', name: 'Falling Rocks', text: 'Rocks fall from the ceiling.' })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })

    expect(strip(session)!.combatants.map((c) => [c.kind, c.name, c.health])).toEqual([
      ['lair', 'Lair', null],
      ['monster', 'G1', 'Healthy'],
    ])
  })
})
