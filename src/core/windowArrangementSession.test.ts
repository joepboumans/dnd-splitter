import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Session } from './session'
import { fakePng } from './testing'
import { NO_WINDOWS, type SavedItemWindow, type WindowArrangement } from './windowArrangement'

const arrangement: WindowArrangement = {
  vault: { open: true, folded: true, section: 'Spell', box: { x: 1100, y: 60, width: 330, height: 560 }, above: 1 },
  windows: [
    { item: { path: 'NPCs/Bob.md' }, box: { x: 400, y: 80, width: 420, height: 500 }, kept: true },
    { item: { kind: 'Stat Block', id: 'goblin', name: 'Goblin' }, box: { x: 700, y: 300, width: 400, height: 560 }, kept: false },
    { item: { kind: 'Character Sheet', id: 'pc-1' }, box: { x: 20, y: 90, width: 640, height: 700 }, kept: true },
  ],
  closedBoards: [],
}
/** A Story Board's window (#530). */
const board: SavedItemWindow = { item: { path: 'Story/The salt road.canvas' }, box: { x: 30, y: 70, width: 1200, height: 800 }, kept: true, view: { x: 412.5, y: -80.25, zoom: 0.65 } }

const arranged = () => {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(800, 600), name: 'Cave' })
  session.dispatch({ type: 'arrangeWindows', arrangement })
  return session
}
/** The Session opened from a file whose JSON `edit` changed. */
const reopened = (session: Session, edit: (json: { formatVersion: number; state: Record<string, unknown> }) => void) => {
  const files = unzipSync(session.save())
  const json = JSON.parse(strFromU8(files['project.json']))
  edit(json)
  return Session.load(zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))
}

describe('the Vault and the Item windows in the Project (#401)', () => {
  it('a new Project has the Vault closed and no windows', () => {
    expect(new Session().dmModel().windowArrangement).toEqual({ vault: { open: false, folded: false, section: 'All', box: null, above: 0 }, windows: [], closedBoards: [] })
  })

  it('come back as they were, the items, places, sizes, order and which are kept open', () => {
    expect(Session.load(arranged().save()).dmModel().windowArrangement).toEqual(arrangement)
  })

  it('come back with the windows and the sections of the Vault’s supporting items too (#398)', () => {
    const windows: WindowArrangement['windows'] = [
      { item: { kind: 'Feature Template', id: '["Bite","actions","{atk:str} to hit."]', name: 'Bite' }, box: { x: 400, y: 80, width: 420, height: 500 }, kept: true },
      { item: { kind: 'Marker Texture', id: 'fire', name: 'Fire' }, box: { x: 840, y: 80, width: 400, height: 560 }, kept: false },
    ]
    for (const section of ['Feature Template', 'Marker Texture', 'Transfer'] as const) {
      const supporting = { ...arrangement, vault: { ...arrangement.vault, section }, windows }
      const session = arranged()
      session.dispatch({ type: 'arrangeWindows', arrangement: supporting })
      expect(Session.load(session.save()).dmModel().windowArrangement).toEqual(supporting)
    }
  })

  it('a Project from before format 31 opens with the Vault closed and no windows', () => {
    const old = reopened(arranged(), (json) => {
      expect(json.formatVersion).toBe(32)
      json.formatVersion = 30
      delete json.state.windowArrangement
    })
    expect(old.dmModel().windowArrangement).toEqual(NO_WINDOWS)
  })

  it('are no undo step and no Unsent Change, and Undo and Revert leave them alone', () => {
    const session = arranged()
    session.dispatch({ type: 'send' })
    const { canUndo, unsent } = session.dmModel()
    const closed = { ...arrangement, windows: arrangement.windows.slice(1) }
    session.dispatch({ type: 'arrangeWindows', arrangement: closed })
    expect(session.dmModel().canUndo).toBe(canUndo)
    expect(session.dmModel().unsent).toEqual(unsent)
    expect(session.dmModel().unsent.count).toBe(0)

    session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 140, y: 140 } }] })
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().windowArrangement).toEqual(closed)
    session.dispatch({ type: 'redo' })
    session.dispatch({ type: 'revert' })
    expect(session.dmModel().windowArrangement).toEqual(closed)
  })

  it('never reach the players’ model', () => {
    const session = arranged()
    const before = session.playerModel()
    session.dispatch({ type: 'send' })
    const sent = session.playerModel()!
    expect(before).toBeNull()
    expect(sent).not.toHaveProperty('windowArrangement')
    for (const word of ['Bob', 'goblin', 'Goblin', 'pc-1']) expect(JSON.stringify(sent)).not.toContain(word)
    session.dispatch({ type: 'arrangeWindows', arrangement: NO_WINDOWS })
    expect(session.playerModel()).toEqual(sent)
  })

  it('a kind of item and a section that only a newer version has are left out, and what is known stays in its order', () => {
    const [bob, goblin, sheet] = arrangement.windows
    const newer = { ...goblin, item: { kind: 'Handout Album', id: 'a-1', name: 'Album' } }
    // The Vault lies between Bob's window and the Goblin's.
    const opened = reopened(arranged(), (json) => (json.state.windowArrangement = { vault: { ...arrangement.vault, section: 'Handout Album', above: 2 }, windows: [newer, bob, goblin, sheet] }))
    expect(opened.dmModel().windowArrangement).toEqual({ vault: { ...arrangement.vault, section: 'All', above: 1 }, windows: arrangement.windows, closedBoards: [] })
  })

  it('a hand-edited or damaged file keeps the windows that can be shown', () => {
    const [bob] = arrangement.windows
    const damaged = [
      bob,
      null,
      { ...bob, item: { path: 7 } },
      { ...bob, item: { kind: 'Dragon', id: 'x', name: 'X' } },
      { ...bob, box: { x: 0, y: 0, width: 'wide', height: 20 } },
      { ...bob, item: { path: 'First.md' }, kept: false },
      // Only one window can be the Reading window.
      { ...bob, item: { path: 'Second.md' }, kept: false },
    ]
    const { windows, vault } = reopened(arranged(), (json) => (json.state.windowArrangement = { vault: { open: true, section: 'Cellar', box: null, above: 99 }, windows: damaged })).dmModel().windowArrangement
    expect(windows).toEqual([bob, { ...bob, item: { path: 'First.md' }, kept: true }, { ...bob, item: { path: 'Second.md' }, kept: false }])
    // Without a place there is nothing to open.
    expect(vault).toEqual({ open: false, folded: false, section: 'All', box: null, above: 3 })
    expect(reopened(arranged(), (json) => (json.state.windowArrangement = 'none')).dmModel().windowArrangement).toEqual(NO_WINDOWS)
  })

  describe('a Story Board’s (#530)', () => {
    const withBoards: WindowArrangement = { ...arrangement, windows: [...arrangement.windows, board], closedBoards: [{ ...board, item: { path: 'Chapter 1.canvas' } }, { item: { path: 'Chapter 2.canvas' }, box: board.box, kept: true }] }
    const kept = () => {
      const session = arranged()
      session.dispatch({ type: 'arrangeWindows', arrangement: withBoards })
      return session
    }

    it('comes back with the spot and zoom it was left at, and so does one that is closed', () => {
      expect(Session.load(kept().save()).dmModel().windowArrangement).toEqual(withBoards)
    })

    it('a Project of format 31 opens with the board at its place, without a spot, and no closed ones', () => {
      const { view: _, ...without } = board
      const old = reopened(kept(), (json) => {
        json.formatVersion = 31
        json.state.windowArrangement = { vault: arrangement.vault, windows: [...arrangement.windows, without] }
      })
      expect(old.dmModel().windowArrangement).toEqual({ ...arrangement, windows: [...arrangement.windows, without] })
    })

    it('is no undo step and no Unsent Change, and players never get it', () => {
      const session = arranged()
      session.dispatch({ type: 'send' })
      const [sent, { canUndo, unsent }] = [session.playerModel(), session.dmModel()]
      session.dispatch({ type: 'arrangeWindows', arrangement: withBoards })
      expect(session.dmModel()).toMatchObject({ canUndo, unsent })
      expect(session.playerModel()).toEqual(sent)
      session.dispatch({ type: 'send' })
      for (const word of ['canvas', 'salt road', 'Chapter', 'closedBoards']) expect(JSON.stringify(session.playerModel())).not.toContain(word)
    })

    it('a damaged file keeps the closed boards that can be used, and a board without a usable spot shows all of itself', () => {
      const [known] = withBoards.closedBoards
      const { view: _, ...without } = known
      const opened = (closedBoards: unknown) => reopened(kept(), (json) => (json.state.windowArrangement = { ...withBoards, closedBoards })).dmModel().windowArrangement.closedBoards
      expect(opened([null, { ...known, box: null }, { ...known, item: { path: 'Bob.md' } }, { ...known, item: arrangement.windows[1].item }, known])).toEqual([known])
      for (const view of ['here', { x: 1, y: 2 }, { x: null, y: 2, zoom: 1 }, { x: 1, y: 2, zoom: 0 }, { x: 1, y: 2, zoom: -1 }]) expect(opened([{ ...known, view }]), JSON.stringify(view)).toEqual([without])
      expect(opened('none')).toEqual([])
    })
  })
})
