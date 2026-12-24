// Token health outside Combat (#269): the HP ring, Wounds and Dead cross follow the Token's HP, not Combat. Health
// hidden belongs to the Token. Outside Combat, health reaches players on Send; in Combat it is live (ADR-0013).
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const ogre: StatBlock = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 50, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } }

/** A revealed Map with two Ogres, Sent, in Combat. */
function fight() {
  const session = new Session({ rollD20: () => 10 })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const all = session.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1000, y: 1000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [all], revealed: true })
  const hurt = session.dispatch({ type: 'addToken', statBlock: ogre, at: { x: 150, y: 150 } }).createdId!
  const dead = session.dispatch({ type: 'addToken', statBlock: ogre, at: { x: 450, y: 150 } }).createdId!
  session.dispatch({ type: 'send' })
  session.dispatch({ type: 'startCombat' })
  return { session, hurt, dead }
}

const playerMarks = (session: Session, tokenId: string) => session.playerModel()!.tokens.find((t) => t.id === tokenId)?.marks
const dmMarks = (session: Session, tokenId: string) => session.dmModel().tokens.find((t) => t.id === tokenId)?.marks

describe('End combat keeps the health marks', () => {
  it('on the DM Screen and the Table View window, for a damaged and a Dead Token, with no Unsent Change', () => {
    const { session, hurt, dead } = fight()
    session.dispatch({ type: 'changeHp', tokenId: hurt, delta: -30 })
    session.dispatch({ type: 'changeHp', tokenId: dead, delta: -50 })
    session.dispatch({ type: 'endCombat' })

    expect(dmMarks(session, hurt)).toEqual({ active: false, health: 'Bloodied', hp: { current: 20, max: 50, temp: 0 }, conditions: [] })
    expect(dmMarks(session, dead)).toEqual({ active: false, health: 'Dead', hp: { current: 0, max: 50, temp: 0 }, conditions: [] })
    expect(playerMarks(session, hurt)).toEqual({ active: false, health: 'Bloodied' })
    expect(playerMarks(session, dead)).toEqual({ active: false, health: 'Dead' })
    expect(session.dmModel().unsent.count).toBe(0)
  })

  it('keeps Health hidden on the Token, after End combat and in the next Combat', () => {
    const { session, hurt } = fight()
    session.dispatch({ type: 'setHealthHidden', tokenId: hurt, hidden: true })
    session.dispatch({ type: 'changeHp', tokenId: hurt, delta: -30 })
    session.dispatch({ type: 'endCombat' })

    expect(playerMarks(session, hurt)).toBeUndefined()
    expect(session.dmModel().tokens.find((t) => t.id === hurt)!.healthHidden).toBe(true)
    session.dispatch({ type: 'startCombat' })
    expect(session.dmModel().combat!.combatants.find((c) => c.tokenId === hurt)!.healthHidden).toBe(true)
    expect(playerMarks(session, hurt)?.health).toBeNull()
  })
})

describe('health outside Combat', () => {
  it('a Healthy Token has its HP ring on the DM Screen and no marks for players', () => {
    const { session, hurt } = fight()
    session.dispatch({ type: 'endCombat' })
    expect(dmMarks(session, hurt)).toEqual({ active: false, health: null, hp: { current: 50, max: 50, temp: 0 }, conditions: [] })
    expect(playerMarks(session, hurt)).toBeUndefined()
  })

  it('changeHp is an Unsent Change: players see the new Wounds only after Send', () => {
    const { session, hurt } = fight()
    session.dispatch({ type: 'endCombat' })
    session.dispatch({ type: 'changeHp', tokenId: hurt, delta: -30 })

    expect(dmMarks(session, hurt)?.health).toBe('Bloodied')
    expect(session.dmModel().unsent.tokenIds).toEqual([hurt])
    expect(playerMarks(session, hurt)).toBeUndefined()

    session.dispatch({ type: 'send' })
    expect(playerMarks(session, hurt)).toEqual({ active: false, health: 'Bloodied' })
    expect(session.dmModel().unsent.count).toBe(0)
  })

  it('Revert brings back the Sent HP outside Combat', () => {
    const { session, hurt } = fight()
    session.dispatch({ type: 'endCombat' })
    session.dispatch({ type: 'changeHp', tokenId: hurt, delta: -30 })
    session.dispatch({ type: 'revert' })
    expect(session.dmModel().tokens.find((t) => t.id === hurt)!.hp.current).toBe(50)
    expect(session.dmModel().unsent.count).toBe(0)
  })

  it('hiding Health outside Combat reaches players on Send', () => {
    const { session, hurt } = fight()
    session.dispatch({ type: 'changeHp', tokenId: hurt, delta: -30 })
    session.dispatch({ type: 'endCombat' })
    session.dispatch({ type: 'setHealthHidden', tokenId: hurt, hidden: true })

    expect(playerMarks(session, hurt)?.health).toBe('Bloodied')
    expect(session.dmModel().unsent.tokenIds).toEqual([hurt])
    session.dispatch({ type: 'send' })
    expect(playerMarks(session, hurt)).toBeUndefined()
  })

  it('in Combat, health changes stay live and never make an Unsent Change', () => {
    const { session, hurt } = fight()
    session.dispatch({ type: 'changeHp', tokenId: hurt, delta: -30 })
    session.dispatch({ type: 'setHealthHidden', tokenId: hurt, hidden: true })
    session.dispatch({ type: 'setHealthHidden', tokenId: hurt, hidden: false })
    expect(playerMarks(session, hurt)?.health).toBe('Bloodied')
    expect(session.dmModel().unsent.count).toBe(0)
  })
})

describe('Health hidden in the Project file', () => {
  it('survives save and load', () => {
    const { session, hurt } = fight()
    session.dispatch({ type: 'setHealthHidden', tokenId: hurt, hidden: true })
    session.dispatch({ type: 'endCombat' })
    const loaded = Session.load(session.save())
    expect(loaded.dmModel().tokens.find((t) => t.id === hurt)!.healthHidden).toBe(true)
  })

  it('an older file with healthHidden on a Combatant loads with the Token hidden, and its Sent HP as the live HP', () => {
    const { session, hurt } = fight()
    session.dispatch({ type: 'changeHp', tokenId: hurt, delta: -30 })
    const files = unzipSync(session.save())
    const { state } = JSON.parse(strFromU8(files['project.json']))
    for (const m of state.prep.maps) for (const t of m.tokens) delete t.healthHidden
    for (const live of Object.values(state.mapLive) as { sent: { tokenHp?: unknown } | null }[]) delete live.sent?.tokenHp
    state.prep.combat.combatants.find((c: { tokenId?: string }) => c.tokenId === hurt).healthHidden = true
    files['project.json'] = strToU8(JSON.stringify({ formatVersion: 19, state }))

    const loaded = Session.load(zipSync(files))
    expect(loaded.dmModel().tokens.find((t) => t.id === hurt)!.healthHidden).toBe(true)
    loaded.dispatch({ type: 'endCombat' })
    expect(loaded.dmModel().unsent.count).toBe(0)
  })

  it('an older file with damage done outside Combat after the last Send shows players no Wound until the next Send', () => {
    const { session, hurt } = fight()
    session.dispatch({ type: 'endCombat' })
    session.dispatch({ type: 'changeHp', tokenId: hurt, delta: -30 })
    const files = unzipSync(session.save())
    const { state } = JSON.parse(strFromU8(files['project.json']))
    for (const live of Object.values(state.mapLive) as { sent: { tokenHp?: unknown } | null }[]) delete live.sent?.tokenHp
    files['project.json'] = strToU8(JSON.stringify({ formatVersion: 19, state }))

    const loaded = Session.load(zipSync(files))
    expect(playerMarks(loaded, hurt)?.health).toBeUndefined()
    expect(loaded.dmModel().unsent.count).toBe(1)
    loaded.dispatch({ type: 'send' })
    expect(playerMarks(loaded, hurt)?.health).toBe('Bloodied')
  })
})
