// Ping: gold ripples the DM sets off on a Token or a Map point, live on both screens and never saved.
import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }

/** A Session on a clock the test moves, whose Map is revealed on its left half (x below 500). */
function arena() {
  const clock = { now: 1_000_000 }
  const session = new Session({ now: () => clock.now })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const left = session.dispatch({ type: 'addArea', name: 'Left', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 500, y: 1000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [left], revealed: true })
  return { session, clock }
}

const place = (session: Session, x: number) => session.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 150 } }).createdId!
const playerPings = (session: Session) => session.playerModel()!.pings

describe('Ping', () => {
  it('a Ping on a Token players see shows on both screens at once, without Send', () => {
    const { session, clock } = arena()
    const g1 = place(session, 150)
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'ping', target: { tokenId: g1 } })

    expect(session.dmModel().pings).toEqual([{ id: expect.any(String), target: { tokenId: g1 }, startedAt: clock.now, seenByPlayers: true }])
    expect(playerPings(session)).toEqual([{ id: session.dmModel().pings[0].id, target: { tokenId: g1 }, startedAt: clock.now }])
  })

  it('players see a Ping only where they could see a Token there; the DM sees every one', () => {
    const { session } = arena()
    const seen = place(session, 150)
    const fogged = place(session, 750)
    const hidden = place(session, 350)
    session.dispatch({ type: 'updateToken', tokenId: hidden, changes: { hiddenFromPlayers: true } })
    session.dispatch({ type: 'send' })
    const unsent = place(session, 250)

    session.dispatch({ type: 'ping', target: { tokenId: seen } })
    session.dispatch({ type: 'ping', target: { tokenId: fogged } })
    session.dispatch({ type: 'ping', target: { tokenId: hidden } })
    session.dispatch({ type: 'ping', target: { tokenId: unsent } })
    session.dispatch({ type: 'ping', target: { point: { x: 420.5, y: 600 } } })
    session.dispatch({ type: 'ping', target: { point: { x: 800, y: 600 } } })

    const dm = session.dmModel().pings.map((p) => [p.target, p.seenByPlayers])
    expect(dm).toEqual([
      [{ tokenId: seen }, true],
      [{ tokenId: fogged }, false],
      [{ tokenId: hidden }, false],
      [{ tokenId: unsent }, false],
      [{ point: { x: 420.5, y: 600 } }, true],
      [{ point: { x: 800, y: 600 } }, false],
    ])
    expect(playerPings(session).map((p) => p.target)).toEqual([{ tokenId: seen }, { point: { x: 420.5, y: 600 } }])
  })

  it('a point in a Clearing is seen, and nothing is seen while the open Map is not the shown one', () => {
    const { session } = arena()
    session.dispatch({ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'circle', centre: { x: 800, y: 800 }, radius: 100 } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'ping', target: { point: { x: 820, y: 790 } } })
    expect(playerPings(session)).toHaveLength(1)

    session.dispatch({ type: 'addMap', bytes: fakePng(500, 500), format: 'image', name: 'Cellar' })
    session.dispatch({ type: 'ping', target: { point: { x: 100, y: 100 } } })
    expect(session.dmModel().pings.map((p) => p.seenByPlayers)).toEqual([false])
    expect(playerPings(session)).toEqual([]) // none, not even the one still running on the shown Map
  })

  it('is gone 2.5 s after it started', () => {
    const { session, clock } = arena()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'ping', target: { point: { x: 100, y: 100 } } })
    clock.now += 2499
    expect(session.dmModel().pings).toHaveLength(1)
    expect(playerPings(session)).toHaveLength(1)
    clock.now += 1
    expect(session.dmModel().pings).toEqual([])
    expect(playerPings(session)).toEqual([])
  })

  it('a second Ping on the same Token replaces the first; Pings on points overlap', () => {
    const { session, clock } = arena()
    const g1 = place(session, 150)
    session.dispatch({ type: 'ping', target: { tokenId: g1 } })
    clock.now += 1000
    session.dispatch({ type: 'ping', target: { tokenId: g1 } })
    session.dispatch({ type: 'ping', target: { point: { x: 100, y: 100 } } })
    session.dispatch({ type: 'ping', target: { point: { x: 100, y: 100 } } })

    const pings = session.dmModel().pings
    expect(pings.map((p) => p.target)).toEqual([{ tokenId: g1 }, { point: { x: 100, y: 100 } }, { point: { x: 100, y: 100 } }])
    expect(pings[0].startedAt).toBe(clock.now)
    expect(new Set(pings.map((p) => p.id)).size).toBe(3)
  })

  it('is not saved, not an Undo step and not an Unsent Change, and Revert leaves it running', () => {
    const { session } = arena()
    const g1 = place(session, 150)
    session.dispatch({ type: 'send' })
    const saved = session.save()
    const before = session.dmModel()

    session.dispatch({ type: 'ping', target: { tokenId: g1 } })
    expect(session.save()).toEqual(saved)
    expect(session.dmModel().canUndo).toBe(before.canUndo)
    expect(session.dmModel().unsent).toEqual(before.unsent)
    session.dispatch({ type: 'moveToken', tokenId: g1, to: { x: 250, y: 150 } })
    session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'moveToken', tokenId: g1, to: { x: 250, y: 150 } })
    session.dispatch({ type: 'revert' })
    expect(session.dmModel().pings.map((p) => p.target)).toEqual([{ tokenId: g1 }])
    expect(Session.load(session.save()).dmModel().pings).toEqual([])
  })

  it('pings only Tokens on the open Map and real points', () => {
    const { session } = arena()
    expect(() => session.dispatch({ type: 'ping', target: { tokenId: 'nope' } })).toThrow()
    expect(() => session.dispatch({ type: 'ping', target: { point: { x: Number.NaN, y: 0 } } })).toThrow()
    expect(session.dmModel().pings).toEqual([])
  })
})
