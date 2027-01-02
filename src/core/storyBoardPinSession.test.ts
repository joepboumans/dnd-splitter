// A Story Board's Note Pin (#531): a pin as any other for the DM, and never anything for players, whatever the DM View or a Project file asks.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Session } from './session'
import { fakePng } from './testing'

const BOARD = 'Story/The traitor is Ilse.canvas'
/** What the DM View would hand over if it took a board for a Note. */
const CONTENT = { html: '<p>{"nodes":[{"text":"Ilse did it"}]}</p>', images: [fakePng(30, 40)] }

/** The Arena, Sent, with a Story Board pinned at (300, 400). */
function arenaWithBoard(path = BOARD) {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const pinId = session.dispatch({ type: 'addNotePin', path, x: 300, y: 400 }).createdId!
  session.dispatch({ type: 'send' })
  return { session, pinId }
}
/** Nothing of the board or its pin is anywhere in what players get. */
function expectNothingForPlayers(session: Session, pinId: string) {
  const model = session.playerModel()!
  expect(model.handouts).toEqual([])
  expect(JSON.stringify(model)).not.toMatch(new RegExp(`Ilse|canvas|nodes|"${pinId}"`))
}
interface SavedState {
  prep: { maps: { pins: object[] }[] }
  mapLive: Record<string, { sent: { handouts?: object[] } }>
}
/** The saved Project with its file's state changed by hand. */
function edited(session: Session, change: (state: SavedState, files: Record<string, Uint8Array>) => void) {
  const files = unzipSync(session.save())
  const json = JSON.parse(strFromU8(files['project.json']))
  change(json.state, files)
  files['project.json'] = strToU8(JSON.stringify(json))
  return zipSync(files)
}

describe('a Story Board’s Note Pin (#531)', () => {
  it('is pinned, moved, followed on a rename, undone and saved as a Note’s is, and is no Unsent Change', () => {
    const { session, pinId } = arenaWithBoard()
    session.dispatch({ type: 'moveNotePin', pinId, x: 500, y: 600 })
    session.dispatch({ type: 'moveNotePins', from: 'Story', to: 'Chapters' })
    expect(session.dmModel().unsent.count).toBe(0)
    expect(Session.load(session.save()).dmModel().notePins).toEqual([{ id: pinId, path: 'Chapters/The traitor is Ilse.canvas', x: 500, y: 600 }])
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().notePins).toEqual([{ id: pinId, path: 'Chapters/The traitor is Ilse.canvas', x: 300, y: 400 }])
    expectNothingForPlayers(session, pinId)
  })

  it('can’t be shown to players, whatever asks for it', () => {
    for (const path of [BOARD, 'The traitor is Ilse.CANVAS']) {
      const { session, pinId } = arenaWithBoard(path)
      expect(() => session.dispatch({ type: 'showHandout', pinId })).toThrow('Only a Note or an image can be shown to players')
      session.dispatch({ type: 'setHandoutContent', pinId, content: CONTENT })
      session.dispatch({ type: 'send' })
      expect(session.dmModel().notePins[0].handout).toBeUndefined()
      expectNothingForPlayers(session, pinId)
    }
  })

  it('a Project file in which it is marked as shown opens with it as a plain pin, and a Send gives players nothing', () => {
    const { session, pinId } = arenaWithBoard()
    const bytes = edited(session, (state) => Object.assign(state.prep.maps[0].pins[0], { handout: { width: 600, x: 300, y: 400, stats: true } }))

    const loaded = Session.load(bytes)

    expect(loaded.dmModel().notePins).toEqual([{ id: pinId, path: BOARD, x: 300, y: 400 }])
    loaded.dispatch({ type: 'setHandoutContent', pinId, content: CONTENT })
    expect(loaded.dmModel().unsent.count).toBe(0)
    loaded.dispatch({ type: 'send' })
    expectNothingForPlayers(loaded, pinId)
    expectNothingForPlayers(Session.load(loaded.save()), pinId)
  })

  it('a Project file in which it was Sent opens without it on the Table View window, and Revert brings nothing back', () => {
    const { session, pinId } = arenaWithBoard()
    const bytes = edited(session, (state, files) => {
      const [live] = Object.values(state.mapLive)
      live.sent.handouts = [{ pinId, path: BOARD, x: 300, y: 400, width: 600, html: CONTENT.html, images: ['handout-board'] }]
      files['handout-images/handout-board'] = CONTENT.images[0]
    })

    const loaded = Session.load(bytes)

    expectNothingForPlayers(loaded, pinId)
    expect(loaded.handoutImageBytes('handout-board')).toBeUndefined()
    loaded.dispatch({ type: 'removeNotePin', pinId })
    loaded.dispatch({ type: 'revert' })
    expect(loaded.dmModel().notePins).toEqual([])
    expect(strFromU8(unzipSync(loaded.save())['project.json'])).not.toContain('Ilse')
  })

  it('a shown image given a Story Board’s name is a Handout no longer: gone for players after the next Send', () => {
    const { session, pinId } = arenaWithBoard('Ilse.png')
    session.dispatch({ type: 'setHandoutContent', pinId, content: { html: null, images: CONTENT.images } })
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'moveNotePins', from: 'Ilse.png', to: BOARD })

    session.dispatch({ type: 'setHandoutContent', pinId, content: CONTENT })
    expect(session.dmModel().unsent).toMatchObject({ count: 1, handouts: true })
    session.dispatch({ type: 'send' })
    expectNothingForPlayers(session, pinId)
  })
})
