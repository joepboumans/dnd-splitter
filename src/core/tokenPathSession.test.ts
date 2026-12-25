import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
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

  it.each([
    ['an undone edit', 'undo'],
    ['a redone edit', 'redo'],
  ] as const)('never brings back a Path already Sent with %s', (_how, back) => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    const other = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 950, y: 950 } }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }, { x: 450, y: 450 }] })
    session.dispatch({ type: 'updateToken', tokenId: other, changes: { label: 'X' } })
    if (back === 'redo') session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'send' })
    const played = playersToken(session, id)!.pathId
    expect(played).toBeTruthy()

    session.dispatch({ type: back })

    expect(tokenOf(session, id)).toMatchObject({ centre: { x: 450, y: 450 } })
    expect(tokenOf(session, id).path).toBeUndefined()
    expect(session.dmModel().unsent.tokenIds).toEqual([other])
    session.dispatch({ type: 'send' })
    expect(playersToken(session, id)).toMatchObject({ pathId: played, path: [{ x: 150, y: 150 }, { x: 350, y: 150 }, { x: 450, y: 450 }] })
  })

  it('undo still brings back a Path not Sent yet', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }] })
    session.dispatch({ type: 'moveToken', tokenId: id, to: { x: 950, y: 950 } })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'undo' })

    expect(tokenOf(session, id).path).toEqual([{ x: 150, y: 150 }, { x: 350, y: 150 }])
  })

  it('tells the same Path drawn again from the one Sent before', () => {
    const session = revealedMap()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'send' })
    const loop = () => {
      session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints: [{ x: 350, y: 150 }, { x: 150, y: 150 }] })
      session.dispatch({ type: 'send' })
      return playersToken(session, id)!
    }
    const [first, second] = [loop(), loop()]
    expect(second.path).toEqual(first.path)
    expect(second.pathId).not.toBe(first.pathId)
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

  it('starts where players saw the Token at rest, when a drag came before the Path', () => {
    const session = map()
    clearHall['a revealed Area'](session)
    const id = place(session, inHall)
    send(session)
    session.dispatch({ type: 'moveToken', tokenId: id, to: east })
    go(session, id, { x: 1550, y: 150 })
    send(session)

    expect(passing(session)).toMatchObject([{ id, path: [inHall, { x: 1550, y: 150 }] }])
  })

  it('goes as the DM drew it, when players had not seen the Token before the drag', () => {
    const session = map()
    clearHall['a revealed Area'](session)
    const [under, crossing] = [place(session, west), place(session, west)]
    send(session)
    for (const tokenId of [under, crossing]) session.dispatch({ type: 'moveToken', tokenId, to: east })
    // All of this one is under Fog: gliding from where it was Sent would show it cross the Hall.
    go(session, under, { x: 1550, y: 150 })
    go(session, crossing, inHall, { x: 750, y: 950 })
    send(session)

    expect(JSON.stringify(session.playerModel())).not.toContain(under)
    expect(playersToken(session, crossing)!.path).toEqual([east, inHall, { x: 750, y: 950 }])
  })

  describe('a second Send with no new Path for the Token', () => {
    function glimpsed() {
      const session = map()
      const hallId = area(session, 500, 1000)
      reveal(session, hallId)
      const id = place(session, west)
      send(session)
      go(session, id, east)
      send(session)
      return { session, id, hallId, first: passing(session) }
    }

    it('still carries the Path it is on, as the same one', () => {
      const { session, first } = glimpsed()
      place(session, inHall)
      send(session)
      expect(first).toHaveLength(1)
      expect(passing(session)).toEqual(first)
    })

    it.each<[string, (g: ReturnType<typeof glimpsed>) => void]>([
      ['deletes it', ({ session, id }) => session.dispatch({ type: 'removeToken', tokenId: id })],
      ['hides it', ({ session, id }) => hide(session, id, true)],
      ['moves it', ({ session, id }) => session.dispatch({ type: 'moveToken', tokenId: id, to: { x: 1550, y: 150 } })],
      ['leaves the Path no clear part', ({ session, hallId }) => reveal(session, hallId, false)],
    ])('carries nothing of it when that Send %s, nor does a later one', (_what, change) => {
      const g = glimpsed()
      change(g)
      send(g.session)
      expect(JSON.stringify(g.session.playerModel())).not.toContain(g.id)

      reveal(g.session, g.hallId)
      if (tokenOf(g.session, g.id)) hide(g.session, g.id, false)
      send(g.session)
      expect(JSON.stringify(g.session.playerModel())).not.toContain(g.id)
    })
  })

  describe('a Project from format 29, whose Sent Paths were kept whatever the Fog', () => {
    /** `session` saved as format 29 stored its Paths: bare points, whatever the Fog or Token. */
    function inFormat29(session: Session, sentPath: { x: number; y: number }[]) {
      const files = unzipSync(session.save())
      const json = JSON.parse(strFromU8(files['project.json']))
      type Stored = { path?: unknown }
      for (const m of json.state.prep.maps) for (const t of m.tokens as Stored[]) if (t.path) t.path = (t.path as { points: unknown }).points
      for (const l of Object.values(json.state.mapLive) as { sent: { tokens: Stored[] } | null }[]) for (const t of l.sent?.tokens ?? []) t.path = sentPath
      return Session.load(zipSync({ ...files, 'project.json': strToU8(JSON.stringify({ ...json, formatVersion: 29 })) }))
    }

    it('leaves no trace of a Token under Fog in the player model', () => {
      const session = map()
      clearHall['a revealed Area'](session)
      const id = place(session, west)
      send(session)
      const opened = inFormat29(session, [{ x: 150, y: 950 }, west])
      expect(JSON.stringify(opened.playerModel())).not.toContain(id)
    })

    it('keeps the Paths not Sent yet, each to be travelled once', () => {
      const session = map()
      clearHall['a revealed Area'](session)
      const ids = [place(session, west), place(session, inHall)]
      send(session)
      for (const id of ids) go(session, id, east)
      const opened = inFormat29(session, [west])
      expect(ids.map((id) => tokenOf(opened, id).path)).toEqual([[west, east], [inHall, east]])
      send(opened)
      expect(passing(opened).map((t) => t.path)).toEqual([[west, east], [inHall, east]])
      expect(new Set(passing(opened).map((t) => t.pathId)).size).toBe(2)
    })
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

  it('jumps a dragged Token into and out of Fog as before', () => {
    const session = map()
    clearHall['a revealed Area'](session)
    const id = place(session, inHall)
    send(session)
    session.dispatch({ type: 'moveToken', tokenId: id, to: east })
    send(session)
    expect(JSON.stringify(session.playerModel())).not.toContain(id)

    session.dispatch({ type: 'moveToken', tokenId: id, to: inHall })
    send(session)
    expect(playersToken(session, id)).toMatchObject({ centre: inHall })
    expect(playersToken(session, id)).not.toHaveProperty('path')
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
