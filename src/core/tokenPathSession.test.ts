import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }

/** A 2000 x 2000 Map with 100 px Squares, all of it revealed. */
function revealedMap() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const all = session.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 2000, y: 2000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [all], revealed: true })
  return session
}

const tokenOf = (session: Session, id: string) => session.dmModel().tokens.find((t) => t.id === id)!
const playersToken = (session: Session, id: string) => session.playerModel()!.tokens.find((t) => t.id === id)

describe('Token Paths', () => {
  it('moves the Token to the last waypoint and keeps the Path, waypoints snapped to Square centres', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!

    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 340, y: 160 }, { x: 420, y: 470 }] })

    expect(tokenOf(session, id).centre).toEqual({ x: 450, y: 450 })
    expect(tokenOf(session, id).path).toEqual([
      { x: 150, y: 150 },
      { x: 350, y: 150 },
      { x: 450, y: 450 },
    ])
  })

  it('keeps an Off-Grid Token\'s waypoints where they are', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 133, y: 177 }, offGrid: true }).createdId!

    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 340, y: 160 }] })

    expect(tokenOf(session, id).path).toEqual([
      { x: 133, y: 177 },
      { x: 340, y: 160 },
    ])
  })

  it('refuses a Path that goes nowhere', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    expect(() => session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 160, y: 140 }] })).toThrow()
    expect(tokenOf(session, id).path).toBeUndefined()
  })

  it('undo takes back the whole Path and the move', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }, { x: 450, y: 450 }] })

    session.dispatch({ type: 'undo' })

    expect(tokenOf(session, id).centre).toEqual({ x: 150, y: 150 })
    expect(tokenOf(session, id).path).toBeUndefined()
  })

  it('is an Unsent Change, even a Path back to where the Token was', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }, { x: 150, y: 150 }] })

    expect(session.dmModel().unsent.tokenIds).toEqual([id])
  })

  it('lets several Tokens each hold a Path until Send', () => {
    const session = revealedMap()
    const a = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    const b = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 950, y: 950 } }).createdId!
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'moveTokenAlongPath', tokenId: a, waypoints: [{ x: 350, y: 150 }] })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: b, waypoints: [{ x: 950, y: 750 }] })
    expect([tokenOf(session, a).path, tokenOf(session, b).path].map((p) => p?.length)).toEqual([2, 2])

    session.dispatch({ type: 'send' })
    expect([tokenOf(session, a).path, tokenOf(session, b).path]).toEqual([undefined, undefined])
    expect(session.dmModel().unsent.count).toBe(0)
  })

  it('a later drag of the Token drops its Path', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }] })

    session.dispatch({ type: 'moveToken', tokenId: id, to: { x: 550, y: 550 } })

    expect(tokenOf(session, id).path).toBeUndefined()
  })

  it('Revert drops the Path and the move', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }] })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 350 }] })

    session.dispatch({ type: 'revert' })

    expect(tokenOf(session, id).centre).toEqual({ x: 350, y: 150 })
    expect(tokenOf(session, id).path).toBeUndefined()
    expect(session.dmModel().unsent.count).toBe(0)
  })
})

describe('the player model and Paths', () => {
  it('carries the waypoints of a Sent Path, and nothing before Send', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }, { x: 450, y: 450 }] })

    expect(playersToken(session, id)).not.toHaveProperty('path')

    session.dispatch({ type: 'send' })
    expect(playersToken(session, id)?.path).toEqual([
      { x: 150, y: 150 },
      { x: 350, y: 150 },
      { x: 450, y: 450 },
    ])
  })

  it('carries no Path for a Token moved by a drag', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'moveToken', tokenId: id, to: { x: 450, y: 450 } })
    session.dispatch({ type: 'send' })

    expect(playersToken(session, id)).not.toHaveProperty('path')
  })

  it('drops the Path at the next Send, so it is never played twice', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }] })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'send' })

    expect(playersToken(session, id)).not.toHaveProperty('path')
  })

  it('reveals nothing of a Token that stays hidden from players', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'updateToken', tokenId: id, changes: { hiddenFromPlayers: true } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }] })
    session.dispatch({ type: 'send' })

    expect(playersToken(session, id)).toBeUndefined()
    expect(JSON.stringify(session.playerModel())).not.toContain('"path"')
  })

  it('keeps an unsent Path through saving and opening the Project', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }] })

    const reopened = Session.load(session.save())

    expect(tokenOf(reopened, id).path).toEqual([
      { x: 150, y: 150 },
      { x: 350, y: 150 },
    ])
  })
})

describe('Paths and Fog (#245)', () => {
  const ogre: StatBlock = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 59, speed: '40 ft.' }
  /** The Hall, clear of Fog from x 500 to 1000 down the whole Map: under Fog at 150, clear at 750, under Fog at 1350. */
  const hall = { x: 500, y: 0, width: 500, height: 2000 }
  const [west, inHall, east] = [{ x: 150, y: 150 }, { x: 750, y: 150 }, { x: 1350, y: 150 }]

  function map(rollD20?: () => number) {
    const session = new Session({ rollD20 })
    session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
    return session
  }
  const area = (session: Session, left: number, right: number) =>
    session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: left, y: 0 }, to: { x: right, y: 2000 } }] }).createdId!
  const reveal = (session: Session, id: string, revealed = true) => session.dispatch({ type: 'setRevealed', areaIds: [id], revealed })
  const place = (session: Session, at: { x: number; y: number }, statBlock = goblin) => session.dispatch({ type: 'addToken', statBlock, at }).createdId!
  const go = (session: Session, tokenId: string, ...waypoints: { x: number; y: number }[]) => session.dispatch({ type: 'moveTokenAlongPath', tokenId, waypoints })
  const hide = (session: Session, tokenId: string, hiddenFromPlayers: boolean) => session.dispatch({ type: 'updateToken', tokenId, changes: { hiddenFromPlayers } })
  const send = (session: Session) => session.dispatch({ type: 'send' })
  const passing = (session: Session) => session.playerModel()!.passingTokens

  /** The three ways the Hall can be clear of Fog. */
  const clearHall: Record<string, (session: Session) => void> = {
    'a revealed Area': (session) => reveal(session, area(session, 500, 1000)),
    'a Clearing': (session) => session.dispatch({ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'rectangle', ...hall } }),
    'an Inverse Area': (session) => {
      const rest = session.dispatch({
        type: 'addArea',
        name: 'Rest',
        inverse: true,
        shapes: [
          { kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 500, y: 2000 } },
          { kind: 'rectangle', from: { x: 1000, y: 0 }, to: { x: 2000, y: 2000 } },
        ],
      }).createdId!
      reveal(session, rest)
    },
  }

  describe.each(Object.entries(clearHall))('through %s', (_name, clear) => {
    function sentAt(at: { x: number; y: number }) {
      const session = map()
      clear(session)
      const id = place(session, at)
      send(session)
      return { session, id }
    }

    it('carries a Token going into Fog as passing, not as one players see', () => {
      const { session, id } = sentAt(inHall)
      go(session, id, east)
      send(session)

      expect(session.playerModel()!.tokens).toEqual([])
      expect(passing(session)).toMatchObject([{ id, label: 'G1', path: [inHall, east] }])
    })

    it('carries the whole Path of a Token coming out of Fog', () => {
      const { session, id } = sentAt(west)
      expect(session.playerModel()!.tokens).toEqual([])
      go(session, id, inHall)
      send(session)

      expect(playersToken(session, id)?.path).toEqual([west, inHall])
      expect(passing(session)).toEqual([])
    })

    it('carries a Token crossing from Fog to Fog as passing', () => {
      const { session, id } = sentAt(west)
      go(session, id, inHall, east)
      send(session)

      expect(session.playerModel()!.tokens).toEqual([])
      expect(passing(session)).toMatchObject([{ id, path: [west, inHall, east] }])
    })

    it('carries nothing of a Token whose Path stays under Fog', () => {
      const { session, id } = sentAt(west)
      go(session, id, { x: 350, y: 150 }, { x: 350, y: 950 })
      send(session)

      expect(JSON.stringify(session.playerModel())).not.toContain(id)
      expect(JSON.stringify(session.playerModel())).not.toContain('"path"')
    })
  })

  it('finds a glimpse of only the edge of the circle, between waypoints', () => {
    const session = map()
    session.dispatch({ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'circle', centre: { x: 750, y: 205 }, radius: 10 } })
    const id = place(session, west)
    send(session)
    go(session, id, east)
    send(session)
    expect(passing(session)).toMatchObject([{ id }])

    // One Square further up, the circle passes the same Clearing by.
    const other = map()
    other.dispatch({ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'circle', centre: { x: 750, y: 305 }, radius: 10 } })
    const missed = place(other, west)
    send(other)
    go(other, missed, east)
    send(other)
    expect(passing(other)).toEqual([])
  })

  it('goes by where players last had the Token, when a drag came before the Path', () => {
    const session = map()
    clearHall['a revealed Area'](session)
    const id = place(session, west)
    send(session)
    session.dispatch({ type: 'moveToken', tokenId: id, to: east })
    go(session, id, { x: 1550, y: 150 })
    send(session)

    expect(passing(session)).toMatchObject([{ id, path: [west, { x: 1550, y: 150 }] }])
  })

  it.each([
    ['before', true, false],
    ['after', false, true],
    ['before and after', true, true],
  ])('carries no Path of a Token hidden from players %s the Send', (_when, before, after) => {
    const session = map()
    clearHall['a revealed Area'](session)
    const [out, into] = [place(session, west), place(session, inHall)]
    for (const id of [out, into]) hide(session, id, before)
    send(session)
    go(session, out, inHall)
    go(session, into, east)
    for (const id of [out, into]) hide(session, id, after)
    send(session)

    expect(JSON.stringify(session.playerModel())).not.toContain('"path"')
    expect(passing(session)).toEqual([])
    // One unhidden by this Send is just there, if its end is clear of Fog.
    expect(session.playerModel()!.tokens.map((t) => [t.id, t.centre])).toEqual(after ? [] : [[out, inHall]])
  })

  it('goes by the Fog of the same Send, for the whole Path', () => {
    const session = map()
    const id = area(session, 500, 1000)
    const crossing = place(session, west)
    send(session)
    go(session, crossing, east)
    reveal(session, id)
    send(session)
    expect(passing(session)).toMatchObject([{ id: crossing }])

    const hidden = map()
    const room = area(hidden, 500, 1000)
    reveal(hidden, room)
    const leaving = place(hidden, inHall)
    send(hidden)
    go(hidden, leaving, east)
    reveal(hidden, room, false)
    send(hidden)
    expect(JSON.stringify(hidden.playerModel())).not.toContain(leaving)
  })

  it('carries no Path of a Token that was not in the previous Send', () => {
    const session = map()
    clearHall['a revealed Area'](session)
    send(session)
    const [out, into] = [place(session, west), place(session, inHall)]
    go(session, out, inHall)
    go(session, into, east)
    send(session)

    expect(playersToken(session, out)).toMatchObject({ centre: inHall })
    expect(playersToken(session, out)).not.toHaveProperty('path')
    expect(passing(session)).toEqual([])
  })

  it('jumps a dragged Token into and out of Fog as before, and forgets the passing one on the next Send', () => {
    const session = map()
    clearHall['a revealed Area'](session)
    const id = place(session, inHall)
    send(session)
    session.dispatch({ type: 'moveToken', tokenId: id, to: east })
    send(session)
    expect(JSON.stringify(session.playerModel())).not.toContain(id)

    go(session, id, west)
    send(session)
    expect(passing(session)).toHaveLength(1)
    send(session)
    expect(passing(session)).toEqual([])
  })

  it('in Combat, a glimpse adds no card, no Conditions on the Strip and no Ping, and the DM View fades it', () => {
    const session = map(() => 10)
    clearHall['a revealed Area'](session)
    const id = place(session, west)
    place(session, inHall, ogre)
    send(session)
    session.dispatch({ type: 'startCombat', tokenIds: session.dmModel().tokens.map((t) => t.id) })
    const combatantId = tokenOf(session, id).combatantId!
    session.dispatch({ type: 'addCondition', combatantId, condition: 'poisoned' })
    go(session, id, east)
    send(session)
    session.dispatch({ type: 'ping', target: { tokenId: id } })

    const model = session.playerModel()!
    expect(model.passingTokens.map((t) => t.id)).toEqual([id])
    // Its marks go with it, under the Fog, as players see them on any Token.
    expect(model.passingTokens[0].marks?.conditions).toMatchObject([{ condition: 'poisoned' }])
    expect(model.combat!.combatants.map((c) => c.name)).toEqual(['O1'])
    expect(model.combatConditions).toEqual({})
    expect(model.pings).toEqual([])
    expect(tokenOf(session, id).visibleToPlayers).toBe(false)
  })
})
