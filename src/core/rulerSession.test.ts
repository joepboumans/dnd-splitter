// The Ruler: a distance the DM measures on the Map, live on both screens and never saved.
import { describe, expect, it } from 'vitest'
import { rulerBars } from './ruler'
import { Session } from './session'
import { fakePng } from './testing'
import type { RulerInput } from './types'

/** A Session with 100 px Squares, Sent, all of it under Fog. */
function arena() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  session.dispatch({ type: 'send' })
  return session
}

const measure = (session: Session, a: RulerInput['a'], b: RulerInput['b'], mapId = session.dmModel().openMapId!) =>
  session.dispatch({ type: 'setRuler', mapId, ruler: { a, b } })
const playerRuler = (session: Session) => session.playerModel()!.ruler

describe('Ruler', () => {
  it('snaps both ends to the nearest Square centre, corner or edge midpoint and shows on both screens at once, over Fog, without Send', () => {
    const session = arena()
    expect(session.dmModel().ruler).toBeNull()
    expect(playerRuler(session)).toBeNull()

    measure(session, { x: 130, y: 170 }, { x: 430, y: 130 })

    const ruler = { a: { x: 150, y: 150 }, b: { x: 450, y: 150 }, feet: 15 }
    expect(session.dmModel().ruler).toEqual(ruler)
    expect(playerRuler(session)).toEqual(ruler)

    for (const [p, x, y] of [[{ x: 110, y: 190 }, 100, 200], [{ x: 160, y: 80 }, 150, 100], [{ x: 220, y: 140 }, 200, 150]] as const) {
      measure(session, p, { x: 850, y: 850 })
      expect(session.dmModel().ruler!.a).toEqual({ x, y })
    }
  })

  it('counts a started Square as a whole one, the same in both directions, on any Grid', () => {
    for (const [pixelsPerSquare, offset] of [[100, 0], [70.1, 13.37], [33.333333, -7.7]]) {
      const session = arena()
      session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare, offsetX: offset, offsetY: offset } })
      const at = (col: number, row: number) => ({ x: offset + col * pixelsPerSquare, y: offset + row * pixelsPerSquare })
      for (const [a, b, feet] of [
        [[2, 2], [5.5, 2.5], 20], // a corner to the centre of the 4th Square
        [[2, 2], [5.5, 5.5], 30], // the same diagonally
        [[2, 2.5], [5.5, 2.5], 20], // an edge midpoint
        [[2, 2], [2.5, 2], 5],
        [[2, 2], [2.5, 2.5], 5],
        [[2, 2], [6, 2], 20], // corner to corner
        [[2, 2], [4, 5], 20],
        [[2.5, 2.5], [5.5, 2.5], 15], // centre to centre
      ] as [number[], number[], number][]) {
        measure(session, at(a[0], a[1]), at(b[0], b[1]))
        expect(session.dmModel().ruler!.feet, `${a} to ${b}`).toBe(feet)
        measure(session, at(b[0], b[1]), at(a[0], a[1]))
        expect(session.dmModel().ruler!.feet, `${b} to ${a}`).toBe(feet)
      }
    }
  })

  it('counts every second diagonal Square as 10 ft', () => {
    const session = arena()
    const feet = [1, 2, 3, 4].map((n) => {
      measure(session, { x: 50, y: 50 }, { x: 50 + n * 100, y: 50 + n * 100 })
      return session.dmModel().ruler!.feet
    })
    expect(feet).toEqual([5, 15, 20, 30])
    // 2 across and 5 down: 2 diagonals (15 ft) and 3 straight on (15 ft).
    measure(session, { x: 50, y: 50 }, { x: 250, y: 550 })
    expect(session.dmModel().ruler!.feet).toBe(30)
  })

  it('leaves an Off-Grid end where it is and then measures the straight line, rounded to 5 ft', () => {
    const session = arena()
    // 2.6 Squares.
    measure(session, { x: 130, y: 130 }, { x: 410, y: 150, offGrid: true })
    expect(session.dmModel().ruler).toEqual({ a: { x: 150, y: 150 }, b: { x: 410, y: 150, offGrid: true }, feet: 15 })
    measure(session, { x: 50, y: 50, offGrid: true }, { x: 350, y: 350 })
    expect(session.dmModel().ruler!.feet).toBe(20)
    measure(session, { x: 50, y: 50, offGrid: true }, { x: 250, y: 250 })
    expect(session.dmModel().ruler!.feet).toBe(15)
    measure(session, { x: 50, y: 50, offGrid: true }, { x: 850, y: 850 })
    expect(session.dmModel().ruler!.feet).toBe(55) // 11.3 Squares; along the Squares it is 60
  })

  it('is one at a time, and goes when taken off', () => {
    const session = arena()
    measure(session, { x: 50, y: 50 }, { x: 250, y: 50 })
    measure(session, { x: 50, y: 50 }, { x: 550, y: 50 })
    expect(session.dmModel().ruler!.feet).toBe(25)
    session.dispatch({ type: 'clearRuler' })
    expect(session.dmModel().ruler).toBeNull()
    expect(playerRuler(session)).toBeNull()
  })

  it('goes for good when another Map opens, and a late update for the Map left is ignored', () => {
    const session = arena()
    const first = session.dmModel().openMapId!
    measure(session, { x: 50, y: 50 }, { x: 250, y: 50 })
    session.dispatch({ type: 'addMap', bytes: fakePng(500, 500), name: 'Cellar' })
    expect(session.dmModel().ruler).toBeNull()
    measure(session, { x: 50, y: 50 }, { x: 250, y: 50 }, first)
    expect(session.dmModel().ruler).toBeNull()
    session.dispatch({ type: 'openMap', mapId: first })
    expect(session.dmModel().ruler).toBeNull()
  })

  it('stays off the Player Screen while players see another Map, until that Map is Sent', () => {
    const session = arena()
    session.dispatch({ type: 'addMap', bytes: fakePng(500, 500), name: 'Cellar' })
    measure(session, { x: 35, y: 35 }, { x: 175, y: 35 })
    expect(session.dmModel().ruler!.feet).toBe(10)
    expect(playerRuler(session)).toBeNull()
    session.dispatch({ type: 'send' })
    expect(playerRuler(session)!.feet).toBe(10)
  })

  it('lies on the Squares each screen shows while a new Calibration waits for Send, as Effect Markers do', () => {
    const session = arena()
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
    measure(session, { x: 20, y: 20 }, { x: 320, y: 20 })
    const live = { a: { x: 25, y: 25 }, b: { x: 325, y: 25 }, feet: 30 }
    expect(session.dmModel().ruler).toEqual(live)
    expect(playerRuler(session)).toEqual({ a: { x: 50, y: 50 }, b: { x: 350, y: 50 }, feet: 15 })
    session.dispatch({ type: 'send' })
    expect(playerRuler(session)).toEqual(live)
  })

  it('goes when a new Calibration snaps both ends to one point', () => {
    const session = arena()
    measure(session, { x: 50, y: 50 }, { x: 150, y: 50 })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 800, offsetX: 0, offsetY: 0 } })
    expect(session.dmModel().ruler).toBeNull()
    expect(playerRuler(session)).toBeNull()
  })

  it("is not on the Player Screen while both ends snap to one point of the players' Grid", () => {
    const session = arena()
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 25, offsetX: 0, offsetY: 0 } })
    measure(session, { x: 0, y: 0 }, { x: 12, y: 0 })
    expect(session.dmModel().ruler!.feet).toBe(5)
    expect(playerRuler(session)).toBeNull()
  })

  it('is not saved, not an Undo step and not an Unsent Change, and Undo and Revert leave it', () => {
    const session = arena()
    const saved = session.save()
    const { canUndo, unsent } = session.dmModel()
    measure(session, { x: 50, y: 50 }, { x: 250, y: 50 })
    expect(session.save()).toEqual(saved)
    expect(session.dmModel()).toMatchObject({ canUndo, unsent })
    session.dispatch({ type: 'addArea', name: 'Room', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 500, y: 500 } }] })
    session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'redo' })
    session.dispatch({ type: 'revert' })
    expect(session.dmModel().ruler!.feet).toBe(10)
    expect(Session.load(session.save()).dmModel().ruler).toBeNull()
  })

  it('refuses points that are not on a Map', () => {
    const session = arena()
    expect(() => measure(session, { x: Number.NaN, y: 0 }, { x: 50, y: 50 })).toThrow()
    expect(session.dmModel().ruler).toBeNull()
  })
})

describe('where the bars go along a Ruler', () => {
  it('at both ends and every 15 ft below the total', () => {
    expect(rulerBars(40)).toEqual([0, 15 / 40, 30 / 40, 1])
    expect(rulerBars(20)).toEqual([0, 0.75, 1])
  })

  it('never twice at the end', () => {
    expect(rulerBars(15)).toEqual([0, 1])
    expect(rulerBars(30)).toEqual([0, 0.5, 1])
    expect(rulerBars(5)).toEqual([0, 1])
    expect(rulerBars(0)).toEqual([0, 1])
  })
})
