import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }

/** Goblin 1, 2 and 3 and the PC Aria, in Combat, on a Map revealed all over and Sent, so players see every Token. */
function fight() {
  const rolls = [15, 12, 9, 6, 3]
  const session = new Session({ rollD20: () => rolls.shift() ?? 1 })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const all = session.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1000, y: 1000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [all], revealed: true })
  for (const x of [150, 350, 550]) session.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 150 } })
  const pcId = session.dispatch({ type: 'addPc', name: 'Aria' }).createdId!
  session.dispatch({ type: 'startCombat' })
  session.dispatch({ type: 'send' })
  const id = (name: string) => session.dmModel().combat!.combatants.find((c) => c.name === name)!.id
  return { session, id, pcId }
}

const dmFriendly = (session: Session) => Object.fromEntries(session.dmModel().combat!.combatants.filter((c) => c.kind === 'monster').map((c) => [c.name, c.friendly]))
const stripFriendly = (session: Session) => Object.fromEntries(session.playerModel()!.combat!.combatants.map((c) => [c.name, c.friendly]))

describe('a Friendly monster', () => {
  it('is set per Combatant, and players see it on the Strip live, without Send', () => {
    const { session, id } = fight()
    expect(dmFriendly(session)).toEqual({ 'Goblin 1': false, 'Goblin 2': false, 'Goblin 3': false })

    session.dispatch({ type: 'setFriendly', combatantId: id('Goblin 2'), friendly: true })

    expect(dmFriendly(session)).toEqual({ 'Goblin 1': false, 'Goblin 2': true, 'Goblin 3': false })
    expect(stripFriendly(session)).toEqual({ G1: false, G2: true, G3: false, Aria: false })
    session.dispatch({ type: 'undo' })
    expect(dmFriendly(session)['Goblin 2']).toBe(false)
  })

  it('is set on a Group as a whole: its members follow, and one that joins follows too', () => {
    const { session, id } = fight()
    const groupId = session.dispatch({ type: 'groupCombatants', combatantIds: [id('Goblin 1'), id('Goblin 2')] }).createdId!
    expect(session.dmModel().combat!.groups[0].friendly).toBe(false)

    session.dispatch({ type: 'setGroupFriendly', groupId, friendly: true })
    expect(session.dmModel().combat!.groups[0].friendly).toBe(true)
    expect(dmFriendly(session)).toEqual({ 'Goblin 1': true, 'Goblin 2': true, 'Goblin 3': false })
    expect(session.playerModel()!.combat!.groups).toEqual([{ id: groupId, name: 'Goblins', friendly: true }])

    session.dispatch({ type: 'joinGroup', groupId, combatantId: id('Goblin 3') })
    expect(dmFriendly(session)['Goblin 3']).toBe(true)

    // Setting one member sets the whole Group.
    session.dispatch({ type: 'setFriendly', combatantId: id('Goblin 3'), friendly: false })
    expect(dmFriendly(session)).toEqual({ 'Goblin 1': false, 'Goblin 2': false, 'Goblin 3': false })
    expect(session.dmModel().combat!.groups[0].friendly).toBe(false)
  })

  it('is a monster’s only', () => {
    const { session, id } = fight()
    expect(() => session.dispatch({ type: 'setFriendly', combatantId: id('Aria'), friendly: true })).toThrow()
  })

  it('is saved in the Project with the Combat', () => {
    const { session, id } = fight()
    const groupId = session.dispatch({ type: 'groupCombatants', combatantIds: [id('Goblin 1'), id('Goblin 2')] }).createdId!
    session.dispatch({ type: 'setGroupFriendly', groupId, friendly: true })
    session.dispatch({ type: 'leaveGroup', combatantId: id('Goblin 2') })
    session.dispatch({ type: 'setFriendly', combatantId: id('Goblin 3'), friendly: true })

    const reopened = Session.load(session.save())
    expect(dmFriendly(reopened)).toEqual({ 'Goblin 1': true, 'Goblin 2': true, 'Goblin 3': true })
  })
})

describe('a PC’s colour', () => {
  const pcColour = (session: Session) => session.dmModel().pcs[0].colour
  const stripColour = (session: Session) => session.playerModel()!.combat!.combatants.find((c) => c.kind === 'pc')!.colour

  it('is unset by default, so the Strip shows the default PC colour', () => {
    const { session } = fight()
    expect(pcColour(session)).toBeNull()
    expect(stripColour(session)).toBe('#3d8bfd')
    expect(session.playerModel()!.combat!.combatants.find((c) => c.kind === 'monster')!.colour).toBeUndefined()
  })

  it('is set by the DM, reaches the Strip live, and can be unset again', () => {
    const { session, pcId } = fight()
    session.dispatch({ type: 'setPcColour', pcId, colour: '#b06bff' })
    expect(pcColour(session)).toBe('#b06bff')
    expect(stripColour(session)).toBe('#b06bff')

    session.dispatch({ type: 'setPcColour', pcId, colour: null })
    expect(pcColour(session)).toBeNull()
    expect(stripColour(session)).toBe('#3d8bfd')
    expect(() => session.dispatch({ type: 'setPcColour', pcId, colour: 'purple' })).toThrow()
  })

  it('is kept with the PC in the Project', () => {
    const { session, pcId } = fight()
    session.dispatch({ type: 'setPcColour', pcId, colour: '#b06bff' })
    session.dispatch({ type: 'endCombat' })
    expect(pcColour(Session.load(session.save()))).toBe('#b06bff')
  })
})
