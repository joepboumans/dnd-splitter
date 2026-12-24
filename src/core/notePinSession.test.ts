import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Session } from './session'
import { fakePng } from './testing'

/** A Project with two Maps, the Tavern (1000×1000) and the Cave (600×400), the Cave open. */
function tavernAndCave() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Tavern' })
  session.dispatch({ type: 'addMap', bytes: fakePng(600, 400), name: 'Cave' })
  return session
}
const mapId = (session: Session, name: string) => session.dmModel().maps.find((m) => m.name === name)!.id
const pins = (session: Session) => session.dmModel().notePins.map(({ path, x, y }) => ({ path, x, y }))
const pin = (session: Session, path: string, x: number, y: number) => session.dispatch({ type: 'addNotePin', path, x, y }).createdId!

describe('Note Pins on the Map (#317)', () => {
  it('pins a Note where it is dropped, the same Note twice, on the open Map only', () => {
    const session = tavernAndCave()
    pin(session, 'Places/Cave.md', 100, 50)
    pin(session, 'Places/Cave.md', 300, 200)

    expect(pins(session)).toEqual([
      { path: 'Places/Cave.md', x: 100, y: 50 },
      { path: 'Places/Cave.md', x: 300, y: 200 },
    ])
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    expect(pins(session)).toEqual([])
  })

  it('moves and unpins a pin, each undoable', () => {
    const session = tavernAndCave()
    const id = pin(session, 'Bob.md', 100, 50)
    session.dispatch({ type: 'moveNotePin', pinId: id, x: 120, y: 80 })
    expect(pins(session)).toEqual([{ path: 'Bob.md', x: 120, y: 80 }])

    session.dispatch({ type: 'removeNotePin', pinId: id })
    expect(pins(session)).toEqual([])

    session.dispatch({ type: 'undo' })
    expect(pins(session)).toEqual([{ path: 'Bob.md', x: 120, y: 80 }])
    session.dispatch({ type: 'undo' })
    expect(pins(session)).toEqual([{ path: 'Bob.md', x: 100, y: 50 }])
    session.dispatch({ type: 'undo' })
    expect(pins(session)).toEqual([])
  })

  it('pins are DM-only: never an Unsent Change, kept by Revert, not on the Table View window', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 50, y: 50 } }] })
    const before = session.dmModel().unsent.count
    pin(session, 'Bob.md', 100, 50)

    expect(session.dmModel().unsent.count).toBe(before)
    expect(JSON.stringify(session.playerModel())).not.toContain('Bob.md')
    session.dispatch({ type: 'revert' })
    expect(pins(session)).toEqual([{ path: 'Bob.md', x: 100, y: 50 }])
  })

  it('keeps the pins of every Map across save and load', () => {
    const session = tavernAndCave()
    pin(session, 'Places/Cave.md', 100, 50)
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    pin(session, 'Inn.md', 10, 20)

    const loaded = Session.load(session.save())
    expect(pins(loaded)).toEqual([{ path: 'Inn.md', x: 10, y: 20 }])
    loaded.dispatch({ type: 'openMap', mapId: mapId(loaded, 'Cave') })
    expect(pins(loaded)).toEqual([{ path: 'Places/Cave.md', x: 100, y: 50 }])
  })

  it('a pinned Note that is renamed or moved, or whose folder is, is followed on every Map, also into .trash and back', () => {
    const session = tavernAndCave()
    pin(session, 'Places/Cave.md', 1, 1)
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    pin(session, 'Places/Inn/Tavern.md', 2, 2)
    pin(session, 'Places/Cave.md.bak', 3, 3)

    session.dispatch({ type: 'moveNotePins', from: 'Places/Cave.md', to: 'Places/Deep cave.md' })
    session.dispatch({ type: 'moveNotePins', from: 'Places/Inn', to: '.trash/Inn' })
    expect(pins(session).map((p) => p.path)).toEqual(['.trash/Inn/Tavern.md', 'Places/Cave.md.bak'])
    session.dispatch({ type: 'moveNotePins', from: '.trash/Inn', to: 'Town/Inn' })
    expect(pins(session).map((p) => p.path)).toEqual(['Town/Inn/Tavern.md', 'Places/Cave.md.bak'])
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    expect(pins(session).map((p) => p.path)).toEqual(['Places/Deep cave.md'])
  })

  it('a Map’s Note pinned before Note Pins (#295) becomes a Note Pin at the Map’s centre', () => {
    const files = unzipSync(tavernAndCave().save())
    const json = JSON.parse(strFromU8(files['project.json']))
    json.formatVersion = 21
    json.state.prep.maps[1].notePath = 'Places/Cave.md'
    files['project.json'] = strToU8(JSON.stringify(json))

    const loaded = Session.load(zipSync(files))
    expect(pins(loaded)).toEqual([{ path: 'Places/Cave.md', x: 300, y: 200 }])
    expect(strFromU8(unzipSync(loaded.save())['project.json'])).not.toContain('notePath')
  })
})
