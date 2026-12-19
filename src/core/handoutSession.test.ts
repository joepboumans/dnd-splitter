// Handout: an image or a whole Note the DM shows over the Map on the Player Screen, live and never saved (#273).
import { describe, expect, it } from 'vitest'
import { Session } from './session'
import { fakePng } from './testing'

function sentArena() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'send' })
  return session
}

const portrait = fakePng(300, 400)

describe('Handout', () => {
  it('an image Handout appears on the Player Screen at once, without Send, as a card; the DM sees it is up', () => {
    const session = sentArena()

    session.dispatch({ type: 'showHandout', handout: { name: 'Portrait.png', html: null, images: [portrait] } })

    const shown = session.playerHandout()!
    expect(shown).toEqual({ id: expect.any(String), layout: 'card', html: null, images: 1 })
    expect(session.handoutImageBytes(shown.id, 0)).toEqual(portrait)
    expect(session.dmModel().handout).toEqual({ name: 'Portrait.png', layout: 'card' })
  })

  it('shows on the Player Screen before any Send, over the black screen', () => {
    const session = new Session()
    session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })

    session.dispatch({ type: 'showHandout', handout: { name: 'Portrait.png', html: null, images: [portrait] } })

    expect(session.playerModel()).toBeNull()
    expect(session.playerHandout()).toEqual({ id: expect.any(String), layout: 'card', html: null, images: 1 })
  })

  it('is gone from both screens after Hide', () => {
    const session = sentArena()
    session.dispatch({ type: 'showHandout', handout: { name: 'Portrait.png', html: null, images: [portrait] } })
    const id = session.playerHandout()!.id

    session.dispatch({ type: 'hideHandout' })

    expect(session.playerHandout()).toBeNull()
    expect(session.dmModel().handout).toBeNull()
    expect(session.handoutImageBytes(id, 0)).toBeUndefined()
  })

  it('a Note Handout carries its rendered HTML and image bytes; showing another replaces it', () => {
    const session = sentArena()
    session.dispatch({ type: 'showHandout', handout: { name: 'Portrait.png', html: null, images: [portrait] } })
    const first = session.playerHandout()!.id
    const map = fakePng(50, 50)

    session.dispatch({ type: 'showHandout', handout: { name: 'Letter.md', html: '<p>Dear party</p><img data-image="0" alt="seal">', images: [map] } })

    const shown = session.playerHandout()!
    expect(shown).toEqual({ id: expect.any(String), layout: 'card', html: '<p>Dear party</p><img data-image="0" alt="seal">', images: 1 })
    expect(shown.id).not.toBe(first)
    expect(session.handoutImageBytes(first, 0)).toBeUndefined()
    expect(session.handoutImageBytes(shown.id, 0)).toEqual(map)
    expect(session.dmModel().handout?.name).toBe('Letter.md')
  })

  it('switches between a card and filling the screen, and keeps that for the next Handout', () => {
    const session = sentArena()
    expect(() => session.dispatch({ type: 'setHandoutLayout', layout: 'fill' })).toThrow()
    session.dispatch({ type: 'showHandout', handout: { name: 'Portrait.png', html: null, images: [portrait] } })

    session.dispatch({ type: 'setHandoutLayout', layout: 'fill' })
    expect(session.playerHandout()!.layout).toBe('fill')
    expect(session.dmModel().handout!.layout).toBe('fill')

    session.dispatch({ type: 'showHandout', handout: { name: 'Map.png', html: null, images: [portrait] } })
    expect(session.playerHandout()!.layout).toBe('fill')
  })

  it('is not saved, not an Undo step and not an Unsent Change, and Revert leaves it up', () => {
    const session = sentArena()
    const saved = session.save()
    const before = session.dmModel()

    session.dispatch({ type: 'showHandout', handout: { name: 'Portrait.png', html: null, images: [portrait] } })
    session.dispatch({ type: 'setHandoutLayout', layout: 'fill' })

    expect(session.save()).toEqual(saved)
    expect(session.dmModel().canUndo).toBe(before.canUndo)
    expect(session.dmModel().unsent).toEqual(before.unsent)
    session.dispatch({ type: 'revert' })
    expect(session.dmModel().handout).not.toBeNull()
    expect(Session.load(session.save()).dmModel().handout).toBeNull()
  })

  it('refuses a Handout with nothing to show', () => {
    const session = sentArena()
    expect(() => session.dispatch({ type: 'showHandout', handout: { name: 'Empty.png', html: null, images: [] } })).toThrow()
    expect(session.dmModel().handout).toBeNull()
  })
})
