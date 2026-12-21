// What an Effect Marker carries for its Marker Texture and for growing in (#285), through the Session.
import { describe, expect, it } from 'vitest'
import { areaEffectsOf, areaEffectOfSpell, markerFromAreaEffect } from './areaEffects'
import { Session } from './session'
import { fakePng } from './testing'
import type { EffectMarkerInput } from './types'

/** A Session on a clock the test moves, with a Sent 1000 px Map at 100 px per Square. */
function arena() {
  const clock = { now: 1_000_000 }
  const session = new Session({ now: () => clock.now })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  session.dispatch({ type: 'send' })
  return { session, clock }
}

const at = { origin: { x: 500, y: 500 }, rotation: 0, offGrid: false }
const fireball = markerFromAreaEffect(areaEffectOfSpell({ id: 'my-fireball', name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire' }), at)
const plain: EffectMarkerInput = { kind: 'cube', origin: { x: 300, y: 300 }, sizeFt: 10 }

const place = (session: Session, marker: EffectMarkerInput) => session.dispatch({ type: 'addEffectMarker', marker }).createdId!
const seen = (session: Session) => session.playerModel()!.effectMarkers

describe('the Spell and damage type of an Effect Marker', () => {
  it('come with one placed from a Spell, on both screens, and are kept with the Project', () => {
    const { session } = arena()
    place(session, fireball)

    const kept = { spellId: 'my-fireball', damageType: 'fire' }
    expect(session.dmModel().effectMarkers).toMatchObject([kept])
    expect(seen(session)).toMatchObject([kept])
    expect(Session.load(session.save()).dmModel().effectMarkers).toMatchObject([kept])
  })

  it('a feature gives its damage type and no Spell; a marker drawn by hand has neither', () => {
    const { session } = arena()
    const [breath] = areaEffectsOf({ name: 'Cold Breath', text: 'A 30-foot cone, taking 45 (10d8) cold damage.' })
    place(session, markerFromAreaEffect(breath, at))
    place(session, plain)

    const [cone, cube] = session.dmModel().effectMarkers
    expect(cone.damageType).toBe('cold')
    expect(cone).not.toHaveProperty('spellId')
    expect(cube).not.toHaveProperty('damageType')
  })

  it('show to players while the DM is still aiming it, and stay when it is moved', () => {
    const { session } = arena()
    session.dispatch({ type: 'showInProgressEffectMarker', inProgress: { marker: fireball } })
    expect(seen(session)).toMatchObject([{ damageType: 'fire' }])

    const id = place(session, fireball)
    session.dispatch({ type: 'updateEffectMarker', markerId: id, changes: { origin: { x: 200, y: 200 } } })
    expect(seen(session)).toMatchObject([{ damageType: 'fire', origin: { x: 200, y: 200 } }])
  })
})

describe('when an Effect Marker was placed', () => {
  it('is told to both screens once it is placed, not while it is being aimed', () => {
    const { session, clock } = arena()
    session.dispatch({ type: 'showInProgressEffectMarker', inProgress: { marker: fireball } })
    expect(seen(session)[0]).not.toHaveProperty('placedAt')

    place(session, fireball)
    expect(seen(session)).toMatchObject([{ placedAt: clock.now }])
    expect(session.dmModel().effectMarkers).toMatchObject([{ placedAt: clock.now }])
  })

  it('stays the same through a change, Undo and Redo, so the marker does not grow again', () => {
    const { session, clock } = arena()
    const placedAt = clock.now
    const id = place(session, fireball)
    clock.now += 5000
    session.dispatch({ type: 'updateEffectMarker', markerId: id, changes: { rotation: 90 } })
    session.dispatch({ type: 'removeEffectMarker', markerId: id })
    session.dispatch({ type: 'undo' })

    expect(seen(session)).toMatchObject([{ placedAt }])
  })

  it('is forgotten when the Project is opened again, so nothing grows on load', () => {
    const { session } = arena()
    place(session, fireball)

    expect(Session.load(session.save()).dmModel().effectMarkers[0]).not.toHaveProperty('placedAt')
  })
})
