import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Session } from './session'
import { fakePng } from './testing'
import type { FogEdge } from './types'

function withMap() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Ruins' })
  session.dispatch({ type: 'send' })
  return session
}

const PLAIN: FogEdge = { style: 'plain', softness: 0.03, reach: 0.3, speed: 1, density: 1 }

describe('Fog Edge', () => {
  it('is a Plain edge on a Map with none of its own', () => {
    const session = withMap()
    expect(session.dmModel().fogEdge).toEqual(PLAIN)
    expect(session.playerModel()!.fogEdge).toEqual(PLAIN)
    expect(session.dmModel().unsent).toMatchObject({ count: 0, fogEdge: false })
  })

  it('waits for Send, as one Unsent Change', () => {
    const session = withMap()
    session.dispatch({ type: 'setFogEdge', changes: { softness: 0.4 } })
    expect(session.dmModel().fogEdge.softness).toBe(0.4)
    expect(session.playerModel()!.fogEdge).toEqual(PLAIN)
    expect(session.dmModel().unsent).toMatchObject({ count: 1, fogEdge: true })

    session.dispatch({ type: 'send' })
    expect(session.playerModel()!.fogEdge.softness).toBe(0.4)
    expect(session.dmModel().unsent).toMatchObject({ count: 0, fogEdge: false })
  })

  it('is undoable, and back at its default it is no longer unsent', () => {
    const session = withMap()
    session.dispatch({ type: 'setFogEdge', changes: { softness: 0.4 } })
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().fogEdge).toEqual(PLAIN)
    session.dispatch({ type: 'redo' })
    expect(session.dmModel().fogEdge.softness).toBe(0.4)
    session.dispatch({ type: 'setFogEdge', changes: { softness: 0.03 } })
    expect(session.dmModel().unsent.count).toBe(0)
  })

  it('Revert restores the one players see', () => {
    const session = withMap()
    session.dispatch({ type: 'setFogEdge', changes: { style: 'ragged' } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'setFogEdge', changes: { style: 'tendrils', density: 2 } })
    session.dispatch({ type: 'revert' })
    expect(session.dmModel().fogEdge).toMatchObject({ style: 'ragged', reach: 0.3, density: 1 })

    const untouched = withMap()
    untouched.dispatch({ type: 'setFogEdge', changes: { style: 'ragged' } })
    untouched.dispatch({ type: 'revert' })
    expect(untouched.dmModel().fogEdge).toEqual(PLAIN)
  })

  it('belongs to its Map and survives switching Maps', () => {
    const session = withMap()
    const first = session.dmModel().map!.id
    session.dispatch({ type: 'setFogEdge', changes: { style: 'curling', speed: 2 } })
    session.dispatch({ type: 'addMap', bytes: fakePng(1000, 1000), name: 'Cellar' })
    expect(session.dmModel().fogEdge).toEqual(PLAIN)
    session.dispatch({ type: 'openMap', mapId: first })
    expect(session.dmModel().fogEdge).toMatchObject({ style: 'curling', speed: 2 })
  })

  it('is saved, both unsent and as last Sent; a Project without one opens with the default', () => {
    const session = withMap()
    session.dispatch({ type: 'setFogEdge', changes: { style: 'ragged' } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'setFogEdge', changes: { style: 'tendrils', softness: 0.1 } })

    const reopened = Session.load(session.save())
    expect(reopened.dmModel().fogEdge).toMatchObject({ style: 'tendrils', softness: 0.1, reach: 0.5 })
    expect(reopened.playerModel()!.fogEdge).toMatchObject({ style: 'ragged', softness: 0.2, reach: 0.3 })

    expect(Session.load(withMap().save()).dmModel().fogEdge).toEqual(PLAIN)
  })

  it('keeps values in range and refuses what is not a Fog Edge', () => {
    const session = withMap()
    session.dispatch({ type: 'setFogEdge', changes: { softness: -1, reach: 9, speed: 9, density: 0 } })
    expect(session.dmModel().fogEdge).toEqual({ style: 'plain', softness: 0, reach: 0.5, speed: 3, density: 0.1 })
    expect(() => session.dispatch({ type: 'setFogEdge', changes: { softness: Number.NaN } })).toThrow()
    expect(() => session.dispatch({ type: 'setFogEdge', changes: { style: 'wobbly' as FogEdge['style'] } })).toThrow()
    expect(session.dmModel().fogEdge.softness).toBe(0)
  })

  it('switching style keeps softness, speed and density and takes the new style’s reach', () => {
    const session = withMap()
    session.dispatch({ type: 'setFogEdge', changes: { softness: 0.1, speed: 2, density: 2 } })
    session.dispatch({ type: 'setFogEdge', changes: { style: 'tendrils' } })
    expect(session.dmModel().fogEdge).toEqual({ style: 'tendrils', softness: 0.1, reach: 0.5, speed: 2, density: 2 })
    session.dispatch({ type: 'setFogEdge', changes: { reach: 0.1 } })
    session.dispatch({ type: 'setFogEdge', changes: { style: 'curling' } })
    expect(session.dmModel().fogEdge).toEqual({ style: 'curling', softness: 0.1, reach: 0.3, speed: 2, density: 2 })
  })

  it('switching away from Plain starts at softness 0.2 only while it is still 0.03', () => {
    const session = withMap()
    session.dispatch({ type: 'setFogEdge', changes: { style: 'ragged' } })
    expect(session.dmModel().fogEdge.softness).toBe(0.2)
    // From another style, 0.03 is the DM's own choice.
    session.dispatch({ type: 'setFogEdge', changes: { softness: 0.03 } })
    session.dispatch({ type: 'setFogEdge', changes: { style: 'curling' } })
    expect(session.dmModel().fogEdge.softness).toBe(0.03)
    session.dispatch({ type: 'setFogEdge', changes: { style: 'plain' } })
    expect(session.dmModel().fogEdge.softness).toBe(0.03)
  })

  it('a Fog Edge in a Project file that is damaged or out of range opens as one that is in range', () => {
    const reopened = (stored: unknown) => {
      const session = withMap()
      session.dispatch({ type: 'setFogEdge', changes: { softness: 0.1 } })
      session.dispatch({ type: 'send' })
      const files = unzipSync(session.save())
      const json = JSON.parse(strFromU8(files['project.json']), (key, value) => (key === 'fogEdge' ? stored : value))
      const loaded = Session.load(zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))
      expect(loaded.playerModel()!.fogEdge).toEqual(loaded.dmModel().fogEdge)
      return loaded.dmModel().fogEdge
    }
    expect(reopened({ style: 'wobbly', softness: 'wide', reach: null })).toEqual(PLAIN)
    expect(reopened('mist')).toEqual(PLAIN)
    expect(reopened(null)).toEqual(PLAIN)
    expect(reopened({ style: 'tendrils', softness: 9, reach: -1, speed: 2, density: 0 })).toEqual({ style: 'tendrils', softness: 0.5, reach: 0, speed: 2, density: 0.1 })
    // A style of its own without a reach gets that style's.
    expect(reopened({ style: 'tendrils', softness: 0.03 })).toEqual({ style: 'tendrils', softness: 0.03, reach: 0.5, speed: 1, density: 1 })
  })

  it('setting what it is already makes no undo step and keeps what can be redone', () => {
    const session = withMap()
    session.dispatch({ type: 'setFogEdge', changes: { softness: 0.4 } })
    session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'setFogEdge', changes: { softness: 0.03 } })
    expect(session.dmModel().canRedo).toBe(true)
    session.dispatch({ type: 'redo' })
    expect(session.dmModel().fogEdge.softness).toBe(0.4)
    session.dispatch({ type: 'setFogEdge', changes: { softness: 0.4, style: 'plain' } })
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().fogEdge).toEqual(PLAIN)
  })
})
