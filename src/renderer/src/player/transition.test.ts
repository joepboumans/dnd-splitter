import { describe, expect, it } from 'vitest'
import { DEFAULT_FOG_EDGE } from '../../../core/fogEdge'
import { Session } from '../../../core/session'
import { fakePng } from '../../../core/testing'
import type { EffectMarkerView, TableViewWindowModel, PlayerTokenView, Point } from '../../../core/types'
import { MarkerFades, snapsOnReceive, TokenGlides, TableViewRectTransition, whileMapLoads } from './transition'

function marker(id: string, label = ''): EffectMarkerView {
  return { id, kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 20, widthFt: 5, rotation: 0, colour: '#ff0000', label, hiddenFromPlayers: false, radiusPx: 100, outline: [] }
}

const shown = (f: MarkerFades) => f.shown().map((s) => ({ id: s.marker.id, label: s.marker.label, alpha: s.alpha }))

describe('Table View rectangle transition after a Send', () => {
  it('snaps on the first Send after the screen was black', () => {
    const t = new TableViewRectTransition()
    t.send({ centre: { x: 100, y: 200 }, rotation: 90, zoom: 1 }, { snap: true })
    expect(t.pose()).toEqual({ centre: { x: 100, y: 200 }, rotation: 90, zoom: 1 })
  })

  it('eases position to the new place over about 600 ms', () => {
    const t = new TableViewRectTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }, { snap: true })
    t.send({ centre: { x: 1000, y: 500 }, rotation: 0, zoom: 1 }, { snap: false })
    expect(t.pose().centre).toEqual({ x: 0, y: 0 })
    t.tick(300)
    // Halfway in time is halfway in place for a symmetric ease-in-out.
    expect(t.pose().centre.x).toBeCloseTo(500)
    expect(t.pose().centre.y).toBeCloseTo(250)
    t.tick(150)
    expect(t.pose().centre.x).toBeGreaterThan(500)
    expect(t.pose().centre.x).toBeLessThan(1000)
    t.tick(150)
    expect(t.pose()).toEqual({ centre: { x: 1000, y: 500 }, rotation: 0, zoom: 1 })
    expect(t.running).toBe(false)
  })

  it('turns the shorter way round: 270° to 0° turns 90° forward, not 270° back', () => {
    const t = new TableViewRectTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 270, zoom: 1 }, { snap: true })
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }, { snap: false })
    t.tick(300)
    expect(t.pose().rotation).toBeCloseTo(315)
    t.tick(300)
    // Lands on the same orientation as 0°.
    expect(((t.pose().rotation % 360) + 360) % 360).toBeCloseTo(0)
  })

  it('turns 0° to 270° the short way, backwards by 90°', () => {
    const t = new TableViewRectTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }, { snap: true })
    t.send({ centre: { x: 0, y: 0 }, rotation: 270, zoom: 1 }, { snap: false })
    t.tick(300)
    expect(t.pose().rotation).toBeCloseTo(-45)
  })

  it('starts a Send during a running transition from the current animated state, without a jump', () => {
    const t = new TableViewRectTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }, { snap: true })
    t.send({ centre: { x: 1000, y: 0 }, rotation: 90, zoom: 1 }, { snap: false })
    t.tick(300)
    const midway = t.pose()
    t.send({ centre: { x: 0, y: 1000 }, rotation: 0, zoom: 1 }, { snap: false })
    expect(t.pose()).toEqual(midway)
    t.tick(600)
    expect(t.pose()).toEqual({ centre: { x: 0, y: 1000 }, rotation: 0, zoom: 1 })
  })

  it('eases the Table Zoom evenly on a log scale: halfway from ¼× to 1× is ½×', () => {
    const t = new TableViewRectTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 / 4 }, { snap: true })
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }, { snap: false })
    expect(t.running).toBe(true)
    t.tick(300)
    expect(t.pose().zoom).toBeCloseTo(1 / 2)
    t.tick(300)
    expect(t.pose().zoom).toBe(1)
  })
})

describe('Table View rectangle transition when the same state arrives again', () => {
  it('keeps a running transition on course when the unchanged target arrives again', () => {
    const t = new TableViewRectTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 270, zoom: 1 }, { snap: true })
    t.send({ centre: { x: 1000, y: 0 }, rotation: 0, zoom: 1 }, { snap: false })
    t.tick(300)
    t.send({ centre: { x: 1000, y: 0 }, rotation: 0, zoom: 1 }, { snap: false })
    t.tick(300)
    expect(t.running).toBe(false)
    expect(t.pose().centre).toEqual({ x: 1000, y: 0 })
  })
})

describe('Effect Markers fading on the Table View window', () => {
  it('shows markers at once with the first Map shown after the screen was black', () => {
    const f = new MarkerFades()
    f.update([marker('a')], { snap: true })
    expect(shown(f)).toEqual([{ id: 'a', label: '', alpha: 1 }])
  })

  it('fades newly shown markers in over 200 ms', () => {
    const f = new MarkerFades()
    f.update([marker('a')], { snap: true })
    f.update([marker('a'), marker('b')], { snap: false })
    expect(shown(f)).toEqual([{ id: 'a', label: '', alpha: 1 }, { id: 'b', label: '', alpha: 0 }])
    f.tick(100)
    expect(f.shown()[1].alpha).toBeCloseTo(0.5)
    f.tick(100)
    expect(f.shown()[1].alpha).toBe(1)
  })

  it('fades hidden or deleted markers out over 200 ms, then drops them', () => {
    const f = new MarkerFades()
    f.update([marker('a', 'Fireball'), marker('b')], { snap: true })
    f.update([marker('b')], { snap: false })
    expect(shown(f)).toEqual([{ id: 'b', label: '', alpha: 1 }, { id: 'a', label: 'Fireball', alpha: 1 }])
    f.tick(100)
    expect(f.shown()[1].alpha).toBeCloseTo(0.5)
    f.tick(100)
    expect(shown(f)).toEqual([{ id: 'b', label: '', alpha: 1 }])
  })

  it('moves, rotates and resizes markers in place with no easing', () => {
    const f = new MarkerFades()
    f.update([marker('a', 'old')], { snap: true })
    const moved = { ...marker('a', 'new'), origin: { x: 500, y: 300 }, rotation: 90, sizeFt: 40, radiusPx: 200 }
    f.update([moved], { snap: false })
    expect(f.running).toBe(false)
    expect(f.shown()).toEqual([{ marker: moved, alpha: 1 }])
  })

  it('shows a placer at once, hands over to the marker placed from it without a fade, and drops it at once when cancelled', () => {
    const f = new MarkerFades()
    f.update([], { snap: true })
    const placer = { ...marker('a'), placer: true as const }
    f.update([placer], { snap: false })
    expect(f.shown()).toEqual([{ marker: placer, alpha: 1 }])
    f.update([marker('a')], { snap: false })
    expect(f.shown()).toEqual([{ marker: marker('a'), alpha: 1 }])

    f.update([marker('a'), { ...marker('b'), placer: true }], { snap: false })
    f.update([marker('a')], { snap: false })
    expect(shown(f)).toEqual([{ id: 'a', label: '', alpha: 1 }])
  })

  it('fades a marker back in from where it was if it returns while fading out', () => {
    const f = new MarkerFades()
    f.update([marker('a')], { snap: true })
    f.update([], { snap: false })
    f.tick(50)
    f.update([marker('a')], { snap: false })
    expect(f.shown()[0].alpha).toBeCloseTo(0.75)
    f.tick(50)
    expect(f.shown()[0].alpha).toBe(1)
  })
})

function model(imageId: string, display: Partial<TableViewWindowModel['display']> = {}): TableViewWindowModel {
  return {
    handouts: [],
    map: { id: imageId, x: 0, y: 0, width: 1000, height: 800, pieces: [] },
    calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 },
    tableViewRect: { mapRect: { x: 0, y: 0, width: 500, height: 300 }, rotation: 0, square: { col: 0, row: 0 }, squaresAcross: 10, squaresDown: 6, zoom: 1 },
    display: { diagonalCm: 58, widthPx: 1920, heightPx: 1080, squarePx: 40, scale: 0.5, ...display },
    areas: [],
    clearings: [],
    fogEdge: DEFAULT_FOG_EDGE,
    tokens: [],
    passingTokens: [],
    effectMarkers: [],
    markerTextures: { spells: {}, damageTypes: {} },
    gridOverlay: false,
    backdropColour: null,
    combat: null,
    combatConditions: {},
    pings: [],
    ruler: null,
  }
}

describe('snap or ease when a Table View window model arrives', () => {
  it('eases a later Send of the same Map with the same Table Display', () => {
    expect(snapsOnReceive(model('a'), model('a'))).toBe(false)
  })

  it('snaps on the first Send after the screen was black', () => {
    expect(snapsOnReceive(null, model('a'))).toBe(true)
  })

  it('snaps on the first Send after opening a Project that uses the same Map image', () => {
    // Opening a Project blacks the Table View window out first, so the next Send arrives on a black screen.
    const beforeOpen = model('a')
    const blackedOut = null
    expect(snapsOnReceive(beforeOpen, blackedOut)).toBe(true)
    expect(snapsOnReceive(blackedOut, model('a'))).toBe(true)
  })

  it('snaps when the Map changes', () => {
    expect(snapsOnReceive(model('a'), model('b'))).toBe(true)
  })

  it('snaps when any Table Display setting changes, as those apply at once', () => {
    for (const change of [{ diagonalCm: 60 }, { widthPx: 2560 }, { heightPx: 1440 }, { squarePx: 41 }, { scale: 0.6 }]) {
      expect(snapsOnReceive(model('a'), model('a', change))).toBe(true)
    }
  })
})

/** A Token as players see it, 100 px Squares; `path` is the Path its Send moved it along, the same one while `pathId` is. */
function playerToken(id: string, centre: Point, path?: Point[], pathId = JSON.stringify(path)): PlayerTokenView {
  return { id, label: 'G1', colour: '#b33a3a', imageId: null, centre, diameterPx: 100, ...(path ? { path, pathId } : {}) }
}

describe('Tokens travel their Path on Send', () => {
  const a = { x: 50, y: 50 }
  const b = { x: 250, y: 50 }
  const c = { x: 250, y: 250 }

  /** Glides with the Token at `a`, as players last saw it. */
  function glidesFromA() {
    const glides = new TokenGlides()
    glides.update([playerToken('t', a)], 100, { snap: true })
    return glides
  }

  it('glides along the waypoints at about 0.2 s per Square', () => {
    const glides = glidesFromA()
    glides.update([playerToken('t', c, [a, b, c])], 100, { snap: false })

    expect(glides.running).toBe(true)
    expect(glides.centre('t')).toEqual(a)
    glides.tick(200)
    expect(glides.centre('t')).toEqual({ x: 150, y: 50 })
    glides.tick(200)
    expect(glides.centre('t')).toEqual(b)
    glides.tick(400)
    expect(glides.centre('t')).toEqual(c)
    expect(glides.running).toBe(false)
  })

  it('takes at most about 2 s however long the Path', () => {
    const glides = glidesFromA()
    const far = { x: 50, y: 2050 }
    glides.update([playerToken('t', far, [a, far])], 100, { snap: false })

    glides.tick(1000)
    expect(glides.centre('t')).toEqual({ x: 50, y: 1050 })
    glides.tick(1000)
    expect(glides.centre('t')).toEqual(far)
  })

  it('moves every Path at the same time', () => {
    const glides = new TokenGlides()
    glides.update([playerToken('t', a), playerToken('u', c)], 100, { snap: true })
    glides.update([playerToken('t', b, [a, b]), playerToken('u', b, [c, b])], 100, { snap: false })

    glides.tick(200)
    expect([glides.centre('t'), glides.centre('u')]).toEqual([
      { x: 150, y: 50 },
      { x: 250, y: 150 },
    ])
  })

  it('jumps a Token without a Path', () => {
    const glides = glidesFromA()
    glides.update([playerToken('t', c)], 100, { snap: false })
    expect(glides.centre('t')).toEqual(c)
    expect(glides.running).toBe(false)
  })

  it('stays on course when the same Send arrives again', () => {
    const glides = glidesFromA()
    glides.update([playerToken('t', c, [a, b, c])], 100, { snap: false })
    glides.tick(400)
    glides.update([playerToken('t', c, [a, b, c])], 100, { snap: false })
    expect(glides.centre('t')).toEqual(b)
  })

  it('glides a Path that ends where it started', () => {
    const glides = glidesFromA()
    glides.update([playerToken('t', a, [a, b, a])], 100, { snap: false })

    expect(glides.running).toBe(true)
    glides.tick(400)
    expect(glides.centre('t')).toEqual(b)
    glides.update([playerToken('t', a, [a, b, a])], 100, { snap: false })
    expect(glides.centre('t')).toEqual(b)
    glides.tick(400)
    expect(glides.centre('t')).toEqual(a)
  })

  it('jumps when the screen snaps', () => {
    const glides = glidesFromA()
    glides.update([playerToken('t', c, [a, b, c])], 100, { snap: false })
    glides.update([playerToken('t', a, [c, a])], 100, { snap: true, passing: [playerToken('u', c, [a, c])] })
    expect(glides.centre('t')).toEqual(a)
    expect(glides.centre('u')).toBeUndefined()
    expect(glides.running).toBe(false)
    // The same Send again is still no news.
    glides.update([playerToken('t', a, [c, a])], 100, { snap: false, passing: [playerToken('u', c, [a, c])] })
    expect(glides.running).toBe(false)
  })

  it('puts a Token players had not seen at its end when it has no Path', () => {
    const glides = glidesFromA()
    glides.update([playerToken('t', a), playerToken('new', b)], 100, { snap: false })
    expect(glides.centre('new')).toEqual(b)
    expect(glides.running).toBe(false)
  })

  it('glides a Token out of Fog, which players had not seen, from the start of its Path', () => {
    const glides = glidesFromA()
    const send = () => glides.update([playerToken('t', a), playerToken('out', c, [a, b, c])], 100, { snap: false })
    send()
    expect(glides.centre('out')).toEqual(a)
    glides.tick(400)
    expect(glides.centre('out')).toEqual(b)
    send()
    glides.tick(200)
    expect(glides.centre('out')).toEqual({ x: 250, y: 150 })
    glides.tick(200)
    expect(glides.centre('out')).toEqual(c)
    send()
    expect(glides.running).toBe(false)
  })

  it('glides a Token into Fog from where players saw it, and no longer draws it once there', () => {
    const glides = glidesFromA()
    const send = () => glides.update([], 100, { snap: false, passing: [playerToken('t', c, [a, b, c])] })
    send()
    expect(glides.centre('t')).toEqual(a)
    glides.tick(400)
    // The same Send again, during the glide and after it.
    send()
    expect(glides.centre('t')).toEqual(b)
    glides.tick(399)
    expect(glides.centre('t')).toBeDefined()
    glides.tick(1)
    expect(glides.running).toBe(false)
    expect(glides.centre('t')).toBeUndefined()
    send()
    expect(glides.running).toBe(false)
    expect(glides.centre('t')).toBeUndefined()
  })

  it('glides a Token from Fog to Fog past what players see, each time it is Sent on a Path', () => {
    const glides = glidesFromA()
    const send = (path: Point[]) => glides.update([playerToken('t', a)], 100, { snap: false, passing: [playerToken('by', path[path.length - 1], path)] })
    send([a, b, c])
    glides.tick(600)
    expect(glides.centre('by')).toEqual({ x: 250, y: 150 })
    glides.tick(200)
    expect(glides.centre('by')).toBeUndefined()

    send([c, b])
    expect(glides.centre('by')).toEqual(c)
    glides.tick(200)
    expect(glides.centre('by')).toEqual({ x: 250, y: 150 })
  })

  it('stops drawing a passing Token at once when a new Send no longer has it', () => {
    const glides = glidesFromA()
    glides.update([], 100, { snap: false, passing: [playerToken('t', c, [a, b, c])] })
    glides.tick(200)
    glides.update([], 100, { snap: false })
    expect(glides.centre('t')).toBeUndefined()
    expect(glides.running).toBe(false)
  })

  it('goes on from its place on the way when a new Path comes for a Token players see at rest', () => {
    const glides = glidesFromA()
    glides.update([playerToken('t', b, [a, b])], 100, { snap: false })
    glides.tick(200)
    glides.update([playerToken('t', c, [b, c])], 100, { snap: false })
    expect(glides.centre('t')).toEqual({ x: 150, y: 50 })
  })

  it('takes a new Path as the DM drew it when the Token was only passing', () => {
    const glides = glidesFromA()
    glides.update([], 100, { snap: false, passing: [playerToken('t', b, [a, b])] })
    glides.tick(200)
    glides.update([], 100, { snap: false, passing: [playerToken('t', a, [b, c, a])] })
    expect(glides.centre('t')).toEqual(b)
  })
})

describe('Sends the DM makes, as players see them', () => {
  const [west, hall, corner, east] = [{ x: 150, y: 150 }, { x: 750, y: 150 }, { x: 750, y: 350 }, { x: 1350, y: 150 }]

  /** A Map of 100 px Squares, clear of Fog from x 500 to 1000 only, with a Token at `at`, Sent and shown. */
  function table(at: Point) {
    const session = new Session()
    session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
    const area = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 500, y: 0 }, to: { x: 1000, y: 2000 } }] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [area], revealed: true })
    const id = session.dispatch({ type: 'addToken', statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }, at }).createdId!
    const glides = new TokenGlides()
    let shown: TableViewWindowModel | null = null
    /** The Table View window gets the model, as after every DM edit. */
    const show = () => {
      const next = session.playerModel()!
      glides.update(next.tokens, 100, { snap: snapsOnReceive(shown, next), passing: next.passingTokens })
      shown = next
    }
    const send = () => {
      session.dispatch({ type: 'send' })
      show()
    }
    send()
    return {
      session,
      glides,
      show,
      send,
      go: (...waypoints: Point[]) => session.dispatch({ type: 'moveTokenAlongPath', tokenId: id, waypoints }),
      edit: () => session.dispatch({ type: 'renameArea', areaId: area, name: 'Great hall' }),
      where: () => glides.centre(id),
    }
  }

  it('do not play a Path again that undoing a later edit brought back', () => {
    const { session, glides, send, go, edit, where } = table(hall)
    go(corner, { x: 850, y: 350 })
    edit()
    send()
    glides.tick(2000)
    session.dispatch({ type: 'undo' })
    send()
    expect(glides.running).toBe(false)
    expect(where()).toEqual({ x: 850, y: 350 })
  })

  it('let a Token finish its glide into Fog through a second Send, and start it no more after that', () => {
    const { glides, show, send, go, where } = table(hall)
    go(east)
    send()
    glides.tick(600)
    const on = where()
    send()
    show()
    expect(where()).toEqual(on)
    expect(glides.running).toBe(true)
    glides.tick(600)
    expect(where()).toBeUndefined()
    send()
    expect(glides.running).toBe(false)
    expect(where()).toBeUndefined()
  })

  it.each([['under Fog', west], ['in the clear', { x: 550, y: 150 }]])('glide the same Path back to where it started, %s, each time it is drawn', (_where, from) => {
    const { glides, show, send, go, where } = table(from)
    for (let n = 0; n < 2; n++) {
      go(hall, from)
      send()
      expect(glides.running).toBe(true)
      glides.tick(2000)
      show()
      expect(glides.running).toBe(false)
      expect(where()).toEqual(from === west ? undefined : from)
    }
  })
})

describe('what players see while the images of a Sent Map load (#516)', () => {
  const goblin = { id: 'goblin', name: 'Goblin', size: 'small' as const, ac: 15, hp: 7, speed: '30 ft.' }

  /** A Map of 100 px Squares that players see all of, with two Tokens in Combat, Sent. */
  function table() {
    const session = new Session()
    session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
    const area = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 2000, y: 2000 } }] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [area], revealed: true })
    const [first, second] = [150, 550].map((x) => session.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 150 } }).createdId!)
    session.dispatch({ type: 'startCombat', initiatives: { [first]: 20, [second]: 10 } })
    session.dispatch({ type: 'send' })
    const shown = session.playerModel()!
    return { session, area, first, second, shown, next: () => session.playerModel()! }
  }
  /** What is Sent and not live, of a model. */
  const sent = ({ map, areas, clearings, fogEdge, tableViewRect, calibration, backdropColour, gridOverlay, handouts, tokens, passingTokens }: TableViewWindowModel) =>
    ({ map, areas, clearings, fogEdge, tableViewRect, calibration, backdropColour, gridOverlay, handouts, tokens: tokens.map(({ marks: _marks, ...t }) => t), passingTokens })
  const active = (model: TableViewWindowModel) => model.tokens.filter((t) => t.marks?.active).map((t) => t.id)

  it('is the old Map as it was Sent, with Combat and Effect Markers as they are now, when it only gets another Map Piece', () => {
    const { session, area, first, second, shown, next } = table()
    session.dispatch({ type: 'addMapPiece', bytes: fakePng(500, 500), format: 'image', name: 'Cellar' })
    session.dispatch({ type: 'setRevealed', areaIds: [area], revealed: false })
    session.dispatch({ type: 'addArea', name: 'Cellar', shapes: [{ kind: 'rectangle', from: { x: 500, y: 0 }, to: { x: 2500, y: 500 } }] })
    session.dispatch({ type: 'moveToken', tokenId: second, to: { x: 950, y: 150 } })
    session.dispatch({ type: 'send' })
    expect(active(whileMapLoads(shown, next()))).toEqual([first])
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 500, y: 500 }, sizeFt: 20 } })
    session.dispatch({ type: 'nextTurn' })

    const now = whileMapLoads(shown, next())
    expect(sent(now)).toEqual(sent(shown))
    expect(now.combat).toEqual(next().combat)
    expect(now.combat!.combatants.map((c) => c.active)).toEqual([false, true])
    expect(now.effectMarkers.map((m) => m.origin)).toEqual([{ x: 500, y: 500 }])
  })

  it('puts nothing of another Map on the old one, and still goes on with Combat and the settings of the Table Display', () => {
    const { session, shown, next } = table()
    session.dispatch({ type: 'addMap', bytes: fakePng(1000, 1000), name: 'Tower' })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 500, y: 500 }, sizeFt: 20 } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'nextTurn' })
    session.dispatch({ type: 'setDisplay', stripEdge: 'top', widthPx: 1280, heightPx: 720 })

    const now = whileMapLoads(shown, next())
    expect(sent(now)).toEqual(sent(shown))
    expect(now.effectMarkers).toEqual([])
    expect(now.combat).toEqual(next().combat)
    expect(now.display).toMatchObject({ stripEdge: 'top', widthPx: 1280, heightPx: 720, squarePx: next().display.squarePx })
    // A Square of 100 Map pixels is as large on the table as one of 50.
    expect(now.display.scale).toBeCloseTo(next().display.scale / 2)
  })

  it('leaves Wounds out of Combat for when the Map shows, as those wait for a Send too', () => {
    const { session, first, shown, next } = table()
    session.dispatch({ type: 'endCombat' })
    const calm = next()
    expect(active(whileMapLoads(shown, calm))).toEqual([])
    session.dispatch({ type: 'addMapPiece', bytes: fakePng(500, 500), format: 'image', name: 'Cellar' })
    session.dispatch({ type: 'changeHp', tokenId: first, delta: -6 })
    session.dispatch({ type: 'send' })
    expect(next().tokens.find((t) => t.id === first)!.marks?.health).toBeTruthy()
    expect(whileMapLoads(calm, next()).tokens).toEqual(calm.tokens)
  })
})
