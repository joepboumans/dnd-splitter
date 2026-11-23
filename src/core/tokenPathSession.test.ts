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
