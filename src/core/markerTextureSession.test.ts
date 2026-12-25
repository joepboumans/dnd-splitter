// What an Effect Marker carries for its Marker Texture and for growing in (#285), through the Session.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { areaEffectsOf, areaEffectOfSpell, markerFromAreaEffect } from './areaEffects'
import { Session } from './session'
import { checkMarkerTexture } from './markerTexture'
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

describe('the colour of an Effect Marker (#424)', () => {
  const both = (session: Session) => [session.dmModel().effectMarkers, seen(session)].map(([m]) => [m.colour, !!m.colourPicked])
  const same = (colour: string | null, picked: boolean) => [[colour, picked], [colour, picked]]

  it("is its damage type's until its texture is repainted, on both screens; one picked stays, that very red included", () => {
    const { session } = arena()
    const markerId = place(session, fireball)
    expect(both(session)).toEqual(same('#e8452c', false))

    session.setMarkerTexture({ damageType: 'fire' }, { builtIn: 'fire', colour: '#2f7dff' })
    expect(both(session)).toEqual(same('#2f7dff', false))

    session.dispatch({ type: 'updateEffectMarker', markerId, changes: { colour: '#e8452c' } })
    expect(both(session)).toEqual(same('#e8452c', true))
    expect(Session.load(session.save()).dmModel().effectMarkers[0]).toMatchObject({ colour: '#e8452c', colourPicked: true })
  })

  it('goes back to the default with "Use the default colour", which is undoable, at once on the table', () => {
    const { session } = arena()
    for (const [marker, byDefault] of [[plain, null], [fireball, '#e8452c']] as const) {
      const markerId = place(session, { ...marker, colour: '#e040d0' })
      expect(both(session)).toEqual(same('#e040d0', true))
      session.dispatch({ type: 'updateEffectMarker', markerId, changes: { colour: null } })
      expect(both(session)).toEqual(same(byDefault, false))
      session.dispatch({ type: 'undo' })
      expect(both(session)).toEqual(same('#e040d0', true))
      session.dispatch({ type: 'removeEffectMarker', markerId })
    }
  })
})

describe('the Spell and damage type of an Effect Marker', () => {
  it('come with one placed from a Spell, on both screens, and are kept with the Project', () => {
    const { session } = arena()
    place(session, fireball)

    const kept = { spellId: 'my-fireball', damageType: 'fire' }
    expect(session.dmModel().effectMarkers).toMatchObject([kept])
    expect(seen(session)).toMatchObject([kept])
    expect(Session.load(session.save()).dmModel().effectMarkers).toMatchObject([kept])
  })

  it('is dropped on opening a Project whose damage type is none, wherever the Project keeps its markers', () => {
    const { session } = arena()
    place(session, fireball)
    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    const [map] = json.state.prep.maps
    const [marker] = map.markers
    map.markers = ['constructor', '__proto__', 'sparkles', 7, 'cold'].map((damageType, i) => ({ ...marker, id: `m${i}`, damageType }))
    map.endedMarkers = [{ ...marker, id: 'ended', damageType: 'constructor' }]
    json.state.deletedShownMarkers = [{ ...marker, id: 'deleted', damageType: 'constructor' }]
    const opened = Session.load(zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))

    expect(opened.dmModel().effectMarkers.map((m) => m.damageType)).toEqual([undefined, undefined, undefined, undefined, 'cold'])
    expect(opened.dmModel().effectMarkers[0].spellId).toBe('my-fireball')
    const { state } = JSON.parse(strFromU8(unzipSync(opened.save())['project.json']))
    expect([...state.prep.maps[0].endedMarkers, ...state.deletedShownMarkers].map((m) => m.damageType)).toEqual([undefined, undefined])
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

describe('the placer players see in place of a new Effect Marker being aimed (ADR-0008)', () => {
  it('is told apart from the marker that lands, whose id it has, and is never on the DM View model or saved', () => {
    const { session } = arena()
    session.dispatch({ type: 'showInProgressEffectMarker', inProgress: { marker: fireball } })
    expect(seen(session)).toMatchObject([{ placer: true }])
    expect(strFromU8(unzipSync(session.save())['project.json'])).not.toContain('placer')

    const { id } = seen(session)[0]
    expect(place(session, fireball)).toBe(id)
    expect(seen(session)[0]).not.toHaveProperty('placer')
    session.dispatch({ type: 'undo' })
    expect(seen(session)).toEqual([])
    session.dispatch({ type: 'redo' })
    expect(seen(session)[0]).not.toHaveProperty('placer')
    expect(session.dmModel().effectMarkers[0]).not.toHaveProperty('placer')
  })

  it('is not used for a marker already placed, which keeps its look while dragged', () => {
    const { session } = arena()
    const id = place(session, fireball)
    session.dispatch({ type: 'showInProgressEffectMarker', inProgress: { markerId: id, changes: { origin: { x: 200, y: 200 } } } })
    expect(seen(session)).toHaveLength(1)
    expect(seen(session)[0]).not.toHaveProperty('placer')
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

describe('uploaded Marker Textures (#286)', () => {
  const OWN = { png: fakePng(192, 16), frames: 3, layout: 'row' as const }
  const FIRE = { png: fakePng(64, 32), frames: 2, layout: 'column' as const }
  const UNUSED = { png: fakePng(32, 32), frames: 1, layout: 'row' as const }
  const mine = { spellId: 'my-fireball' }
  const fire = { damageType: 'fire' as const }
  const breath: EffectMarkerInput = { ...plain, damageType: 'fire' }
  const textureFiles = (saved: Uint8Array) => Object.keys(unzipSync(saved)).filter((f) => f.startsWith('marker-textures/')).sort()
  const none = { spells: {}, damageTypes: {} }

  it('are told to both screens at once, with their images, and taken back to the default', () => {
    const { session } = arena()
    session.setMarkerTexture(mine, OWN)
    session.setMarkerTexture(fire, FIRE)
    const expected = { spells: { 'my-fireball': checkMarkerTexture(OWN) }, damageTypes: { fire: checkMarkerTexture(FIRE) } }
    expect(session.dmModel().markerTextures).toEqual(expected)
    expect(session.playerModel()!.markerTextures).toEqual(expected)
    expect(session.markerTextureBytes(checkMarkerTexture(OWN).image)).toEqual(OWN.png)
    expect(session.dmModel().unsent.count).toBe(0)

    session.setMarkerTexture(mine, null)
    session.setMarkerTexture(fire, null)
    expect(session.playerModel()!.markerTextures).toEqual(none)
  })

  it('may be a built-in one in a colour: told to both screens at once, and carried by a Project that uses it (#451)', () => {
    const { session } = arena()
    const green = { builtIn: 'fire' as const, colour: '#35c94a' }
    session.setMarkerTexture(fire, green)
    session.setMarkerTexture(mine, { builtIn: 'smoke' })
    session.setMarkerTexture({ damageType: 'acid' }, { builtIn: 'darkness' })
    place(session, fireball)
    place(session, breath)
    expect(session.dmModel().markerTextures).toEqual({ spells: { 'my-fireball': { builtIn: 'smoke' } }, damageTypes: { fire: green, acid: { builtIn: 'darkness' } } })
    expect(session.playerModel()!.markerTextures).toEqual(session.dmModel().markerTextures)
    expect(session.dmModel().unsent.count).toBe(0)

    const saved = session.save()
    expect(textureFiles(saved)).toEqual([])
    const opened = Session.load(saved)
    opened.useLibraryMarkerTextures([])
    const carried = { spells: { 'my-fireball': { builtIn: 'smoke' } }, damageTypes: { fire: green } }
    expect(opened.dmModel().markerTextures).toEqual(carried)
    expect(opened.playerModel()!.markerTextures).toEqual(carried)

    opened.useLibraryMarkerTextures([{ target: fire, builtIn: 'cold' }])
    expect(opened.dmModel().markerTextures.damageTypes).toEqual({ fire: { builtIn: 'cold' } })
    opened.setMarkerTexture(fire, null)
    expect(opened.dmModel().markerTextures.damageTypes).toEqual({})
  })

  it('refuses a built-in one that does not exist', () => {
    const { session } = arena()
    expect(() => session.setMarkerTexture(fire, { builtIn: 'sparkles' as 'fire' })).toThrow(/sparkles/)
    expect(session.dmModel().markerTextures).toEqual(none)
  })

  it('refuses what is no sprite sheet', () => {
    const { session } = arena()
    expect(() => session.setMarkerTexture(fire, { ...FIRE, frames: 5 })).toThrow(/evenly/)
    expect(session.dmModel().markerTextures).toEqual(none)
  })

  it('go with a Project that uses them, to a computer without them', () => {
    const { session } = arena()
    session.setMarkerTexture(mine, OWN)
    session.setMarkerTexture(fire, FIRE)
    session.setMarkerTexture({ damageType: 'acid' }, UNUSED)
    session.setMarkerTexture({ spellId: 'mist' }, UNUSED)
    place(session, fireball)
    // The Spell's own beats fire's, which no marker shows yet.
    expect(textureFiles(session.save())).toEqual([`marker-textures/${checkMarkerTexture(OWN).image}.png`])
    place(session, breath)

    const opened = Session.load(session.save())
    opened.useLibraryMarkerTextures([])
    expect(opened.dmModel().markerTextures).toEqual({ spells: { 'my-fireball': checkMarkerTexture(OWN) }, damageTypes: { fire: checkMarkerTexture(FIRE) } })
    expect(opened.playerModel()!.markerTextures).toEqual(opened.dmModel().markerTextures)
    expect(opened.markerTextureBytes(checkMarkerTexture(FIRE).image)).toEqual(FIRE.png)
  })

  it("stay behind when the marker's Spell has a texture as it comes, which is drawn instead", () => {
    const { session } = arena()
    session.setMarkerTexture(fire, FIRE)
    place(session, { ...breath, spellId: 'srd:darkness' })
    const saved = session.save()
    expect(textureFiles(saved)).toEqual([])
    const opened = Session.load(saved)
    opened.useLibraryMarkerTextures([])
    expect(opened.dmModel().markerTextures).toEqual(none)
  })

  it('go with the markers players still see of a deleted Map', () => {
    const { session } = arena()
    session.setMarkerTexture(fire, FIRE)
    place(session, breath)
    const mapId = session.dmModel().openMapId!
    session.dispatch({ type: 'addMap', bytes: fakePng(500, 500), name: 'Crypt' })
    session.dispatch({ type: 'removeMap', mapId })
    expect(seen(session)).toHaveLength(1)
    expect(textureFiles(session.save())).toHaveLength(1)
  })

  it('go with the markers of every Map that ended in Combat, so Previous turn brings them back with theirs', () => {
    const { session } = arena()
    session.setMarkerTexture(mine, OWN)
    session.setMarkerTexture(fire, FIRE)
    const goblin = { id: 'goblin', name: 'Goblin', size: 'small' as const, ac: 15, hp: 7, speed: '30 ft.' }
    for (const x of [150, 250]) session.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 150 } })
    session.dispatch({ type: 'startCombat' })
    place(session, { ...fireball, duration: 'instantaneous' })
    const arenaId = session.dmModel().openMapId!
    session.dispatch({ type: 'addMap', bytes: fakePng(500, 500), name: 'Crypt' })
    place(session, { ...breath, duration: 'instantaneous' })
    session.dispatch({ type: 'nextTurn' })
    expect(session.dmModel().effectMarkers).toEqual([])

    const opened = Session.load(session.save())
    opened.useLibraryMarkerTextures([])
    opened.dispatch({ type: 'previousTurn' })
    expect(opened.dmModel().effectMarkers).toMatchObject([{ damageType: 'fire' }])
    opened.dispatch({ type: 'openMap', mapId: arenaId })
    expect(opened.dmModel().effectMarkers).toMatchObject([{ spellId: 'my-fireball' }])
    expect(opened.dmModel().markerTextures).toEqual({ spells: { 'my-fireball': checkMarkerTexture(OWN) }, damageTypes: { fire: checkMarkerTexture(FIRE) } })
    expect(opened.markerTextureBytes(checkMarkerTexture(OWN).image)).toEqual(OWN.png)

    // Ending the Combat drops the ended ones for good, and their textures with them.
    session.dispatch({ type: 'endCombat' })
    expect(textureFiles(session.save())).toEqual([])
  })

  it("give way to the Library's on this computer, and come back with a Library that has none", () => {
    const { session } = arena()
    session.setMarkerTexture(fire, FIRE)
    place(session, breath)
    const opened = Session.load(session.save())

    opened.useLibraryMarkerTextures([{ target: fire, ...UNUSED }])
    expect(opened.dmModel().markerTextures.damageTypes.fire).toEqual(checkMarkerTexture(UNUSED))
    opened.useLibraryMarkerTextures([])
    expect(opened.dmModel().markerTextures.damageTypes.fire).toEqual(checkMarkerTexture(FIRE))
    // Back to default takes the Project's own off too.
    opened.setMarkerTexture(fire, null)
    expect(opened.dmModel().markerTextures).toEqual(none)
  })

  it('stay away when the DM put the default back in the Library, also with an older Project that carries them', () => {
    const { session } = arena()
    session.setMarkerTexture(mine, OWN)
    session.setMarkerTexture(fire, { builtIn: 'smoke', colour: '#35c94a' })
    place(session, fireball)
    place(session, breath)
    const older = session.save()

    const putBack = [{ target: mine, default: true as const }, { target: fire, default: true as const }]
    const opened = Session.load(older)
    opened.useLibraryMarkerTextures(putBack)
    expect(opened.dmModel().markerTextures).toEqual(none)
    expect(opened.playerModel()!.markerTextures).toEqual(none)
    // Saved again, it carries them no more.
    expect(Session.load(opened.save()).dmModel().markerTextures).toEqual(none)
    // Deleting the Spell does not bring its old one back on the markers it left.
    opened.forgetSpell('my-fireball')
    expect(opened.dmModel().markerTextures).toEqual(none)

    // A Library that never had a choice still gets the Project's.
    const elsewhere = Session.load(older)
    elsewhere.useLibraryMarkerTextures(putBack)
    elsewhere.useLibraryMarkerTextures([])
    expect(elsewhere.dmModel().markerTextures).toEqual({ spells: { 'my-fireball': checkMarkerTexture(OWN) }, damageTypes: { fire: { builtIn: 'smoke', colour: '#35c94a' } } })
  })

  it('stay on the markers of a Spell deleted from the Library', () => {
    const { session } = arena()
    session.setMarkerTexture(mine, OWN)
    place(session, fireball)
    session.forgetSpell('my-fireball')
    session.useLibraryMarkerTextures([])
    expect(session.dmModel().markerTextures.spells).toEqual({ 'my-fireball': checkMarkerTexture(OWN) })
  })

  it("are a Spell's own whatever its id, also one every object has as a property", () => {
    const { session } = arena()
    for (const spellId of ['constructor', '__proto__']) place(session, { ...fireball, spellId })
    expect(session.dmModel().markerTextures).toEqual(none)
    expect(textureFiles(session.save())).toEqual([])
    session.setMarkerTexture({ spellId: 'constructor' }, OWN)
    session.setMarkerTexture({ spellId: '__proto__' }, FIRE)

    const { spells } = Session.load(session.save()).dmModel().markerTextures
    expect(Object.entries(spells).sort()).toEqual([
      ['__proto__', checkMarkerTexture(FIRE)],
      ['constructor', checkMarkerTexture(OWN)],
    ])
  })

  it('open with a Project from before them, and one whose textures are damaged, as the default', () => {
    const { session } = arena()
    session.setMarkerTexture(fire, FIRE)
    place(session, breath)
    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    const reopened = (formatVersion: number, markerTextures: unknown, images = files) => {
      const project = { ...json, formatVersion, state: { ...json.state, markerTextures } }
      return Session.load(zipSync({ ...images, 'project.json': strToU8(JSON.stringify(project)) })).dmModel()
    }
    expect(reopened(25, undefined).markerTextures).toEqual(none)
    expect(reopened(25, undefined).effectMarkers).toHaveLength(1)

    const { fire: texture } = json.state.markerTextures.damageTypes
    expect(reopened(26, json.state.markerTextures).markerTextures.damageTypes).toEqual({ fire: texture })
    for (const bad of [null, 'x', { damageTypes: { fire: { ...texture, frames: 5 } } }, { damageTypes: { sparkles: texture } }, { damageTypes: { fire: { ...texture, image: '../x' } } }]) {
      expect(reopened(26, bad).markerTextures).toEqual(none)
    }
    const image = `marker-textures/${texture.image}.png`
    expect(reopened(26, json.state.markerTextures, { ...files, [image]: strToU8('not a png') }).markerTextures).toEqual(none)
  })
})
