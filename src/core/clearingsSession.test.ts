import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'
import type { ClearingStroke } from './types'

/** A 2000 x 2000 Map with 100 px Squares and no Areas. */
function areaLessMap() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Ruins' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  session.dispatch({ type: 'send' })
  return session
}

const gap: ClearingStroke = { op: 'clear', kind: 'rectangle', x: 200, y: 200, width: 300, height: 200 }

describe('Clearings (ADR-0030)', () => {
  it('waits for Send: the DM Screen has the Clearing at once, players only after Send', () => {
    const session = areaLessMap()
    session.dispatch({ type: 'addClearingStroke', stroke: gap })

    expect(session.dmModel().clearings).toEqual([gap])
    expect(session.playerModel()!.clearings).toEqual([])
    expect(session.dmModel().unsent).toMatchObject({ count: 1, clearings: true })

    session.dispatch({ type: 'send' })
    expect(session.playerModel()!.clearings).toEqual([gap])
    expect(session.dmModel().unsent).toMatchObject({ count: 0, clearings: false })
  })

  it('makes each stroke and Fog everything one undo step', () => {
    const session = areaLessMap()
    const brush: ClearingStroke = { op: 'clear', kind: 'brush', points: [{ x: 900, y: 900 }, { x: 1100, y: 900 }], radius: 50 }
    session.dispatch({ type: 'addClearingStroke', stroke: gap })
    session.dispatch({ type: 'addClearingStroke', stroke: brush })
    session.dispatch({ type: 'fogEverything' })
    expect(session.dmModel().clearings).toEqual([])

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().clearings).toEqual([gap, brush])
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().clearings).toEqual([gap])
    session.dispatch({ type: 'redo' })
    expect(session.dmModel().clearings).toEqual([gap, brush])
  })

  it('refuses Fog everything with no Clearings, so it makes no undo step', () => {
    const session = areaLessMap()
    session.dispatch({ type: 'addClearingStroke', stroke: gap })
    session.dispatch({ type: 'fogEverything' })
    expect(() => session.dispatch({ type: 'fogEverything' })).toThrow()

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().clearings).toEqual([gap])
  })

  it('refuses a stroke without a size', () => {
    const session = areaLessMap()
    expect(() => session.dispatch({ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'circle', centre: { x: 1, y: 1 }, radius: 0 } })).toThrow()
    expect(() => session.dispatch({ type: 'addClearingStroke', stroke: { ...gap, width: Number.NaN } })).toThrow()
    expect(session.dmModel().clearings).toEqual([])
  })

  it('Revert restores the Clearings players see, and undoing the Revert brings the unsent ones back', () => {
    const session = areaLessMap()
    session.dispatch({ type: 'addClearingStroke', stroke: gap })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'fogEverything' })
    session.dispatch({ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'circle', centre: { x: 1500, y: 1500 }, radius: 100 } })

    session.dispatch({ type: 'revert' })
    expect(session.dmModel().clearings).toEqual([gap])
    expect(session.dmModel().unsent.count).toBe(0)

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().clearings).toEqual([{ op: 'clear', kind: 'circle', centre: { x: 1500, y: 1500 }, radius: 100 }])
  })

  it('keeps Clearings per Map', () => {
    const session = areaLessMap()
    session.dispatch({ type: 'addClearingStroke', stroke: gap })
    session.dispatch({ type: 'addMap', bytes: fakePng(1000, 1000), name: 'Cellar' })
    expect(session.dmModel().clearings).toEqual([])
  })

  it('saves Clearings in the Project file, and an older Project without them opens with none', () => {
    const session = areaLessMap()
    session.dispatch({ type: 'addClearingStroke', stroke: gap })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addClearingStroke', stroke: { ...gap, op: 'fog' } })

    const reopened = Session.load(session.save())
    expect(reopened.dmModel().clearings).toEqual([gap, { ...gap, op: 'fog' }])
    expect(reopened.playerModel()!.clearings).toEqual([gap])

    const older = new Session()
    older.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Old' })
    older.dispatch({ type: 'send' })
    const old = Session.load(older.save())
    expect(old.dmModel().clearings).toEqual([])
    expect(old.playerModel()!.clearings).toEqual([])
  })
})

describe('Tokens and Clearings (ADR-0016, ADR-0030)', () => {
  const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }

  it('shows players a Token half inside a Clearing, and its card on the Turn Order Strip', () => {
    const session = areaLessMap()
    // The gap's right edge is x = 500; the Token's circle spans 450..550.
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 500, y: 300 }, offGrid: true })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 1500, y: 1500 } })
    session.dispatch({ type: 'addClearingStroke', stroke: gap })
    expect(session.dmModel().tokens.map((t) => t.visibleToPlayers)).toEqual([true, false])

    session.dispatch({ type: 'send' })
    const [a, b] = session.dmModel().tokens.map((t) => t.id)
    session.dispatch({ type: 'startCombat', initiatives: { [a]: 12, [b]: 10 } })
    expect(session.playerModel()!.tokens.map((t) => t.label)).toEqual(['G1'])
    expect(session.playerModel()!.combat!.combatants.map((c) => c.name)).toEqual(['G1'])
  })

  it('hides a Token whose Clearing was fogged back, but never one in a revealed Area', () => {
    const session = areaLessMap()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 1000, y: 1000 }, to: { x: 1400, y: 1400 } }] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 350, y: 300 } })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 1150, y: 1150 } })
    session.dispatch({ type: 'addClearingStroke', stroke: gap })
    session.dispatch({ type: 'addClearingStroke', stroke: { op: 'fog', kind: 'rectangle', x: 0, y: 0, width: 2000, height: 2000 } })

    expect(session.dmModel().tokens.map((t) => t.visibleToPlayers)).toEqual([false, true])
  })

  it('finds a Token that only a brush path reaches', () => {
    const session = areaLessMap()
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 1550, y: 1550 } })
    session.dispatch({ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'brush', points: [{ x: 1000, y: 1460 }, { x: 1800, y: 1460 }], radius: 60 } })
    expect(session.dmModel().tokens[0].visibleToPlayers).toBe(true)
  })

  it('keeps a Token hidden from players hidden in a Clearing', () => {
    const session = areaLessMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 350, y: 300 } }).createdId!
    session.dispatch({ type: 'updateToken', tokenId: id, changes: { hiddenFromPlayers: true } })
    session.dispatch({ type: 'addClearingStroke', stroke: gap })
    expect(session.dmModel().tokens[0].visibleToPlayers).toBe(false)
  })
})
