// Handouts (#319): a shown Note Pin's card on the Table View window, through Send, saved with the Project.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Session } from './session'
import { fakePng } from './testing'

/** The Arena (1000×1000, 100 px Squares), Sent, with Bob's Note pinned at (300, 400) and its content read. */
function arenaWithPin() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const pinId = session.dispatch({ type: 'addNotePin', path: 'Bob.md', x: 300, y: 400 }).createdId!
  session.dispatch({ type: 'setHandoutContent', pinId, content: { html: '<p>Bob</p>', images: [] } })
  session.dispatch({ type: 'send' })
  return { session, pinId }
}
const cards = (session: Session) => session.playerModel()!.handouts.map(({ x, y, width, html }) => ({ x, y, width, html }))
const unsent = (session: Session) => session.dmModel().unsent

describe('Handouts', () => {
  it('Show to players is an Unsent Change; after Send players see the card at the pin, 6 Squares wide', () => {
    const { session, pinId } = arenaWithPin()

    session.dispatch({ type: 'showHandout', pinId })

    expect(unsent(session)).toMatchObject({ count: 1, handouts: true })
    expect(cards(session)).toEqual([])
    session.dispatch({ type: 'send' })
    expect(cards(session)).toEqual([{ x: 300, y: 400, width: 600, html: '<p>Bob</p>' }])
    expect(unsent(session)).toMatchObject({ count: 0, handouts: false })
  })

  it('resizing, moving the card and Hide are each an Unsent Change until Send', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'showHandout', pinId, width: 250 })
    session.dispatch({ type: 'moveHandout', pinId, x: 500, y: 500 })
    expect(unsent(session)).toMatchObject({ count: 1, handouts: true })
    expect(cards(session)).toEqual([{ x: 300, y: 400, width: 600, html: '<p>Bob</p>' }])
    session.dispatch({ type: 'send' })
    expect(cards(session)).toEqual([{ x: 500, y: 500, width: 250, html: '<p>Bob</p>' }])

    session.dispatch({ type: 'hideHandout', pinId })
    expect(unsent(session).handouts).toBe(true)
    expect(cards(session)).toHaveLength(1)
    session.dispatch({ type: 'send' })
    expect(cards(session)).toEqual([])
  })

  it('moving the card leaves its pin where it is', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })

    session.dispatch({ type: 'moveHandout', pinId, x: 500, y: 600 })

    expect(session.dmModel().notePins[0]).toMatchObject({ x: 300, y: 400, handout: { width: 600, x: 500, y: 600 } })
  })

  it('moving a shown pin leaves its card where it is, and is no Unsent Change', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'moveNotePin', pinId, x: 500, y: 600 })

    expect(session.dmModel().notePins[0]).toMatchObject({ x: 500, y: 600, handout: { width: 600, x: 300, y: 400 } })
    expect(unsent(session)).toMatchObject({ count: 0, handouts: false })
  })

  it('a card shown again after Hide starts at its pin; resizing keeps it where it is', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'moveHandout', pinId, x: 500, y: 600 })
    session.dispatch({ type: 'showHandout', pinId, width: 250 })
    expect(session.dmModel().notePins[0].handout).toEqual({ width: 250, x: 500, y: 600 })

    session.dispatch({ type: 'hideHandout', pinId })
    session.dispatch({ type: 'showHandout', pinId })

    expect(session.dmModel().notePins[0].handout).toEqual({ width: 600, x: 300, y: 400 })
  })

  it('moving the card is undoable', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'moveHandout', pinId, x: 500, y: 600 })
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().notePins[0].handout).toEqual({ width: 600, x: 300, y: 400 })
  })

  it('moving a pin that is not shown is no Unsent Change', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'moveNotePin', pinId, x: 500, y: 500 })
    expect(unsent(session)).toMatchObject({ count: 0, handouts: false })
  })

  it('a Note edit after Send marks the Handout unsent; players keep the Note as at the last Send', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'setHandoutContent', pinId, content: { html: '<p>Bob, older</p>', images: [] } })

    expect(unsent(session)).toMatchObject({ count: 1, handouts: true })
    expect(cards(session)[0].html).toBe('<p>Bob</p>')
    session.dispatch({ type: 'send' })
    expect(cards(session)[0].html).toBe('<p>Bob, older</p>')
  })

  it('several Handouts at once; an image Handout carries its bytes by id, never a path', () => {
    const { session, pinId } = arenaWithPin()
    const portrait = fakePng(30, 40)
    const imageId = session.dispatch({ type: 'addNotePin', path: 'Portrait.png', x: 700, y: 700 }).createdId!
    session.dispatch({ type: 'setHandoutContent', pinId: imageId, content: { html: null, images: [portrait] } })
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'showHandout', pinId: imageId })
    session.dispatch({ type: 'send' })

    const [, image] = session.playerModel()!.handouts
    expect(cards(session)).toEqual([
      { x: 300, y: 400, width: 600, html: '<p>Bob</p>' },
      { x: 700, y: 700, width: 600, html: null },
    ])
    expect(JSON.stringify(session.playerModel())).not.toContain('Portrait')
    expect(session.handoutImageBytes(image.images[0])).toEqual(portrait)
    expect(session.handoutImageBytes('handout-nope')).toBeUndefined()
  })

  it('a missing Note’s Handout is gone for players after Send, and so is one deleted into .trash', () => {
    const { session, pinId } = arenaWithPin()
    const other = session.dispatch({ type: 'addNotePin', path: 'Gilda.md', x: 0, y: 0 }).createdId!
    session.dispatch({ type: 'setHandoutContent', pinId: other, content: { html: '<p>Gilda</p>', images: [] } })
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'showHandout', pinId: other })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'setHandoutContent', pinId, content: null })
    session.dispatch({ type: 'moveNotePins', from: 'Gilda.md', to: '.trash/Gilda.md' })
    expect(unsent(session).handouts).toBe(true)
    session.dispatch({ type: 'send' })
    expect(cards(session)).toEqual([])
  })

  it('Show, resize and Hide are undoable; Revert puts the Handouts back as last Sent', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().notePins[0].handout).toBeUndefined()
    session.dispatch({ type: 'redo' })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'showHandout', pinId, width: 250 })
    session.dispatch({ type: 'moveHandout', pinId, x: 500, y: 500 })
    session.dispatch({ type: 'moveNotePin', pinId, x: 700, y: 800 })
    session.dispatch({ type: 'revert' })

    // The pin is DM-only, so Revert leaves it.
    expect(session.dmModel().notePins[0]).toMatchObject({ x: 700, y: 800, handout: { width: 600, x: 300, y: 400 } })
    expect(unsent(session)).toMatchObject({ count: 0, handouts: false })
  })

  it('shown and Sent Handouts are saved with the Project, images too', () => {
    const { session, pinId } = arenaWithPin()
    const portrait = fakePng(30, 40)
    const imageId = session.dispatch({ type: 'addNotePin', path: 'Portrait.png', x: 700, y: 700 }).createdId!
    session.dispatch({ type: 'setHandoutContent', pinId: imageId, content: { html: null, images: [portrait] } })
    session.dispatch({ type: 'showHandout', pinId: imageId })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'showHandout', pinId, width: 300 })
    session.dispatch({ type: 'moveHandout', pinId, x: 100, y: 200 })

    const loaded = Session.load(session.save())

    expect(loaded.playerModel()).toEqual(session.playerModel())
    expect(loaded.handoutImageBytes(loaded.playerModel()!.handouts[0].images[0])).toEqual(portrait)
    expect(loaded.dmModel().notePins.map((p) => p.handout)).toEqual([{ width: 300, x: 100, y: 200 }, { width: 600, x: 700, y: 700 }])
    // Bob's content is read again once the DM Screen opens it; until then it is not counted as changed.
    expect(loaded.dmModel().unsent).toMatchObject({ count: 0, handouts: false })
  })
  it('Revert after removing a shown, Sent pin brings the pin back with its Handout as last Sent', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'removeNotePin', pinId })
    expect(unsent(session).handouts).toBe(true)
    session.dispatch({ type: 'revert' })

    expect(session.dmModel().notePins).toEqual([{ id: pinId, path: 'Bob.md', x: 300, y: 400, handout: { width: 600, x: 300, y: 400 } }])
    expect(unsent(session)).toMatchObject({ count: 0, handouts: false })
  })

  it('a renamed Note is no Unsent Change for its shown Handout', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'moveNotePins', from: 'Bob.md', to: 'NPCs/Bob.md' })

    expect(unsent(session)).toMatchObject({ count: 0, handouts: false })
  })

  it('a Project whose file lacks a Sent Handout’s image loads, drops that image, and saves again', () => {
    const { session } = arenaWithPin()
    const imageId = session.dispatch({ type: 'addNotePin', path: 'Portrait.png', x: 700, y: 700 }).createdId!
    session.dispatch({ type: 'setHandoutContent', pinId: imageId, content: { html: null, images: [fakePng(30, 40)] } })
    session.dispatch({ type: 'showHandout', pinId: imageId })
    session.dispatch({ type: 'send' })
    const files = Object.fromEntries(Object.entries(unzipSync(session.save())).filter(([name]) => !name.startsWith('handout-images/')))

    const loaded = Session.load(zipSync(files))

    expect(loaded.playerModel()!.handouts).toEqual([])
    expect(() => Session.load(loaded.save())).not.toThrow()
  })

  it('a format 23 Project’s shown Handouts start at their pins', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'moveHandout', pinId, x: 500, y: 600 })
    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    for (const pin of json.state.prep.maps[0].pins) pin.handout = { width: pin.handout.width }
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 23 }))

    const loaded = Session.load(zipSync(files))

    expect(loaded.dmModel().notePins[0]).toMatchObject({ x: 300, y: 400, handout: { width: 600, x: 300, y: 400 } })
  })

  it('Show HP and AC (#327) is per Handout, kept on resize, an undoable Unsent Change, put back by Revert and saved', () => {
    const { session, pinId } = arenaWithPin()
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'send' })
    const pin = () => session.dmModel().notePins.find((p) => p.id === pinId)!

    session.dispatch({ type: 'setHandoutStats', pinIds: [pinId], on: true })
    expect(pin().handout).toEqual({ width: 600, x: 300, y: 400, stats: true })
    expect(unsent(session)).toMatchObject({ count: 1, handouts: true })
    session.dispatch({ type: 'showHandout', pinId, width: 300 })
    expect(pin().handout).toEqual({ width: 300, x: 300, y: 400, stats: true })
    session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'undo' })
    expect(pin().handout).toEqual({ width: 600, x: 300, y: 400 })
    expect(unsent(session)).toMatchObject({ count: 0, handouts: false })

    session.dispatch({ type: 'setHandoutStats', pinIds: [pinId], on: true })
    session.dispatch({ type: 'send' })
    expect(unsent(session).count).toBe(0)
    expect(Object.keys(session.playerModel()!.handouts[0])).not.toContain('stats')
    expect(Session.load(session.save()).dmModel().notePins[0].handout).toEqual({ width: 600, x: 300, y: 400, stats: true })
    session.dispatch({ type: 'setHandoutStats', pinIds: [pinId], on: false })
    expect(pin().handout).toEqual({ width: 600, x: 300, y: 400 })
    session.dispatch({ type: 'revert' })
    expect(pin().handout).toEqual({ width: 600, x: 300, y: 400, stats: true })
  })

  it('Show HP and AC sets it on every shown pin of a Note in one undo step', () => {
    const { session, pinId } = arenaWithPin()
    const other = session.dispatch({ type: 'addNotePin', path: 'Bob.md', x: 700, y: 700 }).createdId!
    session.dispatch({ type: 'showHandout', pinId })
    session.dispatch({ type: 'showHandout', pinId: other })
    const stats = () => session.dmModel().notePins.map((p) => p.handout?.stats ?? false)

    session.dispatch({ type: 'setHandoutStats', pinIds: [pinId, other], on: true })
    expect(stats()).toEqual([true, true])
    session.dispatch({ type: 'undo' })
    expect(stats()).toEqual([false, false])
  })
})
