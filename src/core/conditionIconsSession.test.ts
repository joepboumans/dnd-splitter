// Condition Icons (#193, ADR-0032): uploaded images for Custom Conditions and replaced 5e icons, on the Tokens of both
// screens, carried in the Project (format 19) and dropped on save once no Combatant uses them.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { conditionIconId } from './conditions'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng, fakeWebp } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }
const HEX = fakeWebp(128, 128, 1)
const PRONE = fakeWebp(128, 128, 2)
const UNUSED = fakeWebp(128, 128, 3)

/** A Session in Combat with one Sent, seen Goblin. */
function fight() {
  const session = new Session({ rollD20: () => 10 })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const all = session.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1000, y: 1000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [all], revealed: true })
  const tokenId = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
  session.dispatch({ type: 'send' })
  session.dispatch({ type: 'startCombat' })
  const combatantId = session.dmModel().tokens[0].combatantId!
  return { session, tokenId, combatantId }
}

const dmIcons = (session: Session) => session.dmModel().tokens[0].marks!.conditions
const playerIcons = (session: Session) => session.playerModel()!.tokens[0].marks!.conditions

/** The names in a saved Project's zip. */
const filesOf = (bytes: Uint8Array) => Object.keys(unzipSync(bytes)).sort()

describe('Condition Icons on Tokens', () => {
  it("draws a Custom Condition's image and a replaced 5e icon on both screens; the others use the built-in icon", () => {
    const { session, combatantId } = fight()
    session.setConditionIcon({ kind: 'custom', name: 'Hexed' }, HEX)
    session.setConditionIcon({ kind: '5e', condition: 'prone' }, PRONE)
    session.dispatch({ type: 'addCondition', combatantId, condition: 'prone' })
    session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'hexed' } })
    session.dispatch({ type: 'addCondition', combatantId, condition: 'poisoned' })

    const expected = [
      { kind: '5e', condition: 'prone', turnsLeft: null, icon: conditionIconId(PRONE) },
      { kind: 'custom', name: 'hexed', turnsLeft: null, icon: conditionIconId(HEX) },
      { kind: '5e', condition: 'poisoned', turnsLeft: null },
    ]
    expect(dmIcons(session)).toEqual(expected)
    expect(playerIcons(session)).toEqual(expected)
    expect(session.conditionIconBytes(conditionIconId(HEX))).toEqual(HEX)
  })

  it('goes back to the built-in icon, or to two letters, when the image is taken off', () => {
    const { session, combatantId } = fight()
    session.setConditionIcon({ kind: '5e', condition: 'prone' }, PRONE)
    session.setConditionIcon({ kind: 'custom', name: 'Hexed' }, HEX)
    session.dispatch({ type: 'addCondition', combatantId, condition: 'prone' })
    session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })

    session.setConditionIcon({ kind: '5e', condition: 'prone' }, null)
    session.setConditionIcon({ kind: 'custom', name: 'HEXED' }, null)

    expect(dmIcons(session).map((c) => c.icon)).toEqual([undefined, undefined])
  })

  it('refuses an icon that is not WebP', () => {
    const { session } = fight()
    expect(() => session.setConditionIcon({ kind: 'custom', name: 'Hexed' }, fakePng(128, 128))).toThrow(/WebP/)
  })
})

describe('Condition Icons in the Project (format 19)', () => {
  it('keeps the icons its Combatants use, and drops the others on save', () => {
    const { session, combatantId } = fight()
    session.setConditionIcon({ kind: 'custom', name: 'Hexed' }, HEX)
    session.setConditionIcon({ kind: '5e', condition: 'prone' }, PRONE)
    session.setConditionIcon({ kind: 'custom', name: 'Marked' }, UNUSED)
    session.setConditionIcon({ kind: '5e', condition: 'blinded' }, UNUSED)
    session.dispatch({ type: 'addCondition', combatantId, condition: 'prone' })
    session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })

    const saved = session.save()
    expect(filesOf(saved).filter((f) => f.startsWith('condition-icons/'))).toEqual(
      [`condition-icons/${conditionIconId(HEX)}.webp`, `condition-icons/${conditionIconId(PRONE)}.webp`].sort(),
    )
    const state = JSON.parse(strFromU8(unzipSync(saved)['project.json'])).state
    expect(state.customConditions).toEqual([{ name: 'Hexed', icon: conditionIconId(HEX) }])
    expect(state.fiveEIcons).toEqual({ prone: conditionIconId(PRONE) })

    const opened = Session.load(saved)
    expect(opened.dmModel().tokens[0].marks!.conditions.map((c) => c.icon)).toEqual([conditionIconId(PRONE), conditionIconId(HEX)])
    expect(opened.conditionIconBytes(conditionIconId(HEX))).toEqual(HEX)
    expect(opened.conditionIconBytes(conditionIconId(UNUSED))).toBeNull()
    // For the Library's merge on open: each Custom Condition with the icon it carries.
    expect(opened.customConditions()).toEqual([{ name: 'Hexed', icon: conditionIconId(HEX) }])
  })

  it('opens a format 18 Project with no uploaded icons', () => {
    const { session, combatantId } = fight()
    session.dispatch({ type: 'addCondition', combatantId, condition: 'prone' })
    session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    const { fiveEIcons: _none, ...state18 } = json.state
    files['project.json'] = strToU8(JSON.stringify({ formatVersion: 18, state: state18 }))

    const opened = Session.load(zipSync(files))
    expect(opened.dmModel().tokens[0].marks!.conditions).toEqual([
      { kind: '5e', condition: 'prone', turnsLeft: null },
      { kind: 'custom', name: 'Hexed', turnsLeft: null },
    ])
    expect(opened.customConditions()).toEqual([{ name: 'Hexed' }])
  })

  it("lets the Library's images win on this computer, keeping the Project's where the Library has none (ADR-0025)", () => {
    const { session, combatantId } = fight()
    session.setConditionIcon({ kind: 'custom', name: 'Hexed' }, HEX)
    session.setConditionIcon({ kind: '5e', condition: 'prone' }, PRONE)
    session.dispatch({ type: 'addCondition', combatantId, condition: 'prone' })
    session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
    const opened = Session.load(session.save())

    const mine = fakeWebp(128, 128, 9)
    opened.useLibraryConditionIcons([{ target: { kind: 'custom', name: 'hexed' }, image: mine }])

    expect(opened.dmModel().tokens[0].marks!.conditions.map((c) => c.icon)).toEqual([conditionIconId(PRONE), conditionIconId(mine)])
  })
})

describe('Library and Project icons stay apart', () => {
  const MINE = fakeWebp(128, 128, 9)
  const OTHER_LIBRARY = fakeWebp(128, 128, 10)
  const hexed = { kind: 'custom', name: 'Hexed' } as const
  const prone = { kind: '5e', condition: 'prone' } as const

  /** A Project opened with its own Hexed and Prone icons, both on its Goblin, after Poisoned. */
  function opened() {
    const { session, combatantId } = fight()
    session.setConditionIcon(hexed, HEX)
    session.setConditionIcon(prone, PRONE)
    session.dispatch({ type: 'addCondition', combatantId, condition: 'poisoned' })
    session.dispatch({ type: 'addCondition', combatantId, condition: 'prone' })
    session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
    return { session: Session.load(session.save()), combatantId }
  }
  const icons = (session: Session) => dmIcons(session).map((c) => c.icon)

  it("another Library's icons replace the old Library's, and the Project's own come back where it has none", () => {
    const { session } = opened()
    session.useLibraryConditionIcons([{ target: hexed, image: MINE }, { target: { kind: '5e', condition: 'poisoned' }, image: MINE }])
    expect(icons(session)).toEqual([conditionIconId(MINE), conditionIconId(PRONE), conditionIconId(MINE)])

    session.useLibraryConditionIcons([{ target: prone, image: OTHER_LIBRARY }])
    expect(icons(session)).toEqual([undefined, conditionIconId(OTHER_LIBRARY), conditionIconId(HEX)])
    const files = filesOf(session.save()).filter((f) => f.startsWith('condition-icons/'))
    expect(files).toEqual([`condition-icons/${conditionIconId(HEX)}.webp`, `condition-icons/${conditionIconId(OTHER_LIBRARY)}.webp`].sort())
  })

  it("an icon set this session is the Library's, so it goes with it; one taken off takes the Project's too", () => {
    const { session } = opened()
    session.setConditionIcon(hexed, MINE)
    session.setConditionIcon(prone, null)
    expect(icons(session)).toEqual([undefined, undefined, conditionIconId(MINE)])
    session.useLibraryConditionIcons([])
    expect(icons(session)).toEqual([undefined, undefined, conditionIconId(HEX)])
  })

  it('tells the DM Screen which 5e icons are replaced now, by the Library or the Project', () => {
    const { session } = opened()
    expect(session.dmModel().fiveEIcons).toEqual({ prone: conditionIconId(PRONE) })
    session.useLibraryConditionIcons([{ target: { kind: '5e', condition: 'blinded' }, image: MINE }])
    expect(session.dmModel().fiveEIcons).toEqual({ blinded: conditionIconId(MINE), prone: conditionIconId(PRONE) })
    session.setConditionIcon(prone, null)
    expect(session.dmModel().fiveEIcons).toEqual({ blinded: conditionIconId(MINE) })
  })

  it('forgets a removed Custom Condition no Combatant uses, so its name starts again with two letters', () => {
    const { session, combatantId } = fight()
    session.setConditionIcon(hexed, HEX)
    session.forgetCustomCondition('HEXED')
    session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
    expect(icons(session)).toEqual([undefined])
    expect(session.customConditions()).toEqual([{ name: 'Hexed' }])
  })

  it("keeps a removed Custom Condition's image while a chip uses it, and forgets it after", () => {
    const { session, combatantId } = fight()
    session.setConditionIcon(hexed, HEX)
    const conditionId = session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } }).createdId!
    session.forgetCustomCondition('Hexed')
    session.useLibraryConditionIcons([])
    expect(icons(session)).toEqual([conditionIconId(HEX)])
    expect(icons(Session.load(session.save()))).toEqual([conditionIconId(HEX)])

    session.dispatch({ type: 'removeCondition', conditionId })
    session.dispatch({ type: 'undo' })
    expect(icons(session)).toEqual([conditionIconId(HEX)]) // the same chip is back, with its image
    session.dispatch({ type: 'removeCondition', conditionId })
    session.dispatch({ type: 'addCondition', combatantId, custom: { name: 'hexed' } })
    expect(icons(session)).toEqual([undefined])
  })
})

describe('Condition Icon size (#206)', () => {
  it('is 0.40 of a Square until set; set at once on both screens, kept to 0.25–0.6 in steps of 0.05, and saved', () => {
    const { session } = fight()
    expect(session.dmModel().display.conditionIconSize).toBeUndefined()

    session.dispatch({ type: 'setDisplay', conditionIconSize: 0.55 })
    expect(session.dmModel().display.conditionIconSize).toBe(0.55)
    expect(session.playerModel()!.display.conditionIconSize).toBe(0.55)
    expect(Session.load(session.save()).dmModel().display.conditionIconSize).toBe(0.55)

    session.dispatch({ type: 'setDisplay', conditionIconSize: 0.9 })
    expect(session.dmModel().display.conditionIconSize).toBe(0.6)
    session.dispatch({ type: 'setDisplay', conditionIconSize: 0.1 })
    expect(session.dmModel().display.conditionIconSize).toBe(0.25)
    session.dispatch({ type: 'setDisplay', conditionIconSize: 0.33 })
    expect(session.dmModel().display.conditionIconSize).toBe(0.35)
    expect(() => session.dispatch({ type: 'setDisplay', conditionIconSize: Number.NaN })).toThrow()
    expect(session.dmModel().display.conditionIconSize).toBe(0.35)
  })

  it('is kept to 0.25–0.6 when a Project file holds a size out of range, or no number', () => {
    const { session } = fight()
    const withSize = (size: unknown) => {
      const files = unzipSync(session.save())
      const json = JSON.parse(strFromU8(files['project.json']))
      json.state.display.conditionIconSize = size
      files['project.json'] = strToU8(JSON.stringify(json))
      return Session.load(zipSync(files)).dmModel().display.conditionIconSize
    }
    expect(withSize(9)).toBe(0.6)
    expect(withSize(0.33)).toBe(0.35)
    expect(withSize('big')).toBeUndefined()
    expect(withSize(null)).toBeUndefined()
  })
})
