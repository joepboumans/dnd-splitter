import { describe, expect, it } from 'vitest'
import { Session } from './session'
import { fakePng } from './testing'

/** A Project with two Maps, the Tavern and the Cave. */
function tavernAndCave() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Tavern' })
  session.dispatch({ type: 'addMap', bytes: fakePng(600, 400), name: 'Cave' })
  return session
}
const map = (session: Session, name: string) => session.dmModel().maps.find((m) => m.name === name)!

describe('a Note pinned to a Map (#295)', () => {
  it('a Map has no pinned Note until the DM pins one', () => {
    expect(map(tavernAndCave(), 'Tavern').notePath).toBeNull()
  })

  it('pins and unpins a Note on one Map, undoably, and keeps it across save and load', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'pinNote', mapId: map(session, 'Cave').id, path: 'Places/Cave.md' })

    expect(map(session, 'Cave').notePath).toBe('Places/Cave.md')
    expect(map(session, 'Tavern').notePath).toBeNull()
    expect(map(Session.load(session.save()), 'Cave').notePath).toBe('Places/Cave.md')

    session.dispatch({ type: 'undo' })
    expect(map(session, 'Cave').notePath).toBeNull()
    session.dispatch({ type: 'redo' })
    session.dispatch({ type: 'pinNote', mapId: map(session, 'Cave').id, path: null })
    expect(map(session, 'Cave').notePath).toBeNull()
    expect(map(Session.load(session.save()), 'Cave').notePath).toBeNull()
  })

  it('a pinned Note that is renamed or moved, or whose folder is, stays pinned', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'pinNote', mapId: map(session, 'Cave').id, path: 'Places/Cave.md' })
    session.dispatch({ type: 'pinNote', mapId: map(session, 'Tavern').id, path: 'Places/Inn/Tavern.md' })

    session.dispatch({ type: 'moveNotePins', from: 'Places/Cave.md', to: 'Places/Deep cave.md' })
    session.dispatch({ type: 'moveNotePins', from: 'Places/Inn', to: 'Town/Inn' })

    expect(map(session, 'Cave').notePath).toBe('Places/Deep cave.md')
    expect(map(session, 'Tavern').notePath).toBe('Town/Inn/Tavern.md')
  })

  it('a pinned Note moved to the Trash, or inside a folder that is, is unpinned', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'pinNote', mapId: map(session, 'Cave').id, path: 'Places/Cave.md' })
    session.dispatch({ type: 'pinNote', mapId: map(session, 'Tavern').id, path: 'Town/Inn/Tavern.md' })

    session.dispatch({ type: 'moveNotePins', from: 'Places/Cave.md', to: null })
    session.dispatch({ type: 'moveNotePins', from: 'Town', to: null })

    expect(map(session, 'Cave').notePath).toBeNull()
    expect(map(session, 'Tavern').notePath).toBeNull()
  })
})
