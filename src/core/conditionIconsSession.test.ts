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
