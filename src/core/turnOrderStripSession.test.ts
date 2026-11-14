import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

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
      combatants: [
        { id: expect.any(String), kind: 'monster', name: 'G1', colour: '#aa3322', imageId: null, health: 'Healthy', active: true, dead: false, conditions: [] },
        { id: expect.any(String), kind: 'monster', name: 'O1', colour: expect.any(String), imageId: null, health: 'Healthy', active: false, dead: false, conditions: [] },
        { id: expect.any(String), kind: 'pc', name: 'Aria', colour: null, imageId: null, health: null, active: false, dead: false, conditions: [] },
      ],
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

  it('writes format 10 and opens a format 9 Project unflipped', () => {
    const session = arena()
    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    expect(json.formatVersion).toBe(10)
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 9 }))

    expect(Session.load(zipSync(files)).dmModel().display.stripFlipped ?? false).toBe(false)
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

    expect(strip(session)!.combatants[0].conditions).toEqual(['poisoned', 'prone'])
  })

  it('shows the Lair as "Lair", in its place in the order', () => {
    const session = arena([10])
    place(session, goblin, 150)
    session.dispatch({ type: 'addLairAction', name: 'Falling Rocks', text: 'Rocks fall from the ceiling.' })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'startCombat' })

    expect(strip(session)!.combatants.map((c) => [c.kind, c.name, c.health, c.colour])).toEqual([
      ['lair', 'Lair', null, null],
      ['monster', 'G1', 'Healthy', '#aa3322'],
    ])
  })
})
