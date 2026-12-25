import { strFromU8, unzipSync, zipSync, strToU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Session } from './session'
import type { EffectMarkerView, InProgressEffectMarker, TableViewWindowModel } from './types'
import { fakeDd2vtt, fakeJpeg, fakePng, format11Files } from './testing'

/** Sends, then returns what the Table View window shows. */
function playerSees(session: Session): TableViewWindowModel {
  session.dispatch({ type: 'send' })
  return session.playerModel()!
}

function sessionWithMap(width = 1400, height = 1400) {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(width, height), name: 'Crypt' })
  return session
}

describe('importing a Map', () => {
  it('shows a PNG Map on the Table View window at Table Scale for the default 58 cm 16:9 display', () => {
    const player = playerSees(sessionWithMap(1400, 1000))

    expect(player.map).toMatchObject({ x: 0, y: 0, width: 1400, height: 1000 })
    expect(player.map!.pieces).toEqual([expect.objectContaining({ name: 'Crypt', mime: 'image/png', imageWidth: 1400, imageHeight: 1000, scale: 1 })])
    // 58 cm diagonal at 1920x1080 is ~96.5 px per inch, so ~19.9 x 11.2 Squares.
    expect(player.display.squarePx).toBeCloseTo(96.47, 1)
    expect(player.tableViewRect.squaresAcross).toBeCloseTo(19.9, 1)
    expect(player.tableViewRect.squaresDown).toBeCloseTo(11.2, 1)
  })

  it('reads the size of a JPG Map', () => {
    const session = new Session()
    session.dispatch({ type: 'importImageMap', bytes: fakeJpeg(2048, 1536) })

    expect(playerSees(session).map!.pieces[0]).toMatchObject({ mime: 'image/jpeg', imageWidth: 2048, imageHeight: 1536 })
  })

  it('rejects files that are not images', () => {
    const session = new Session()
    expect(() => session.dispatch({ type: 'importImageMap', bytes: new TextEncoder().encode('hello') })).toThrow(/Unsupported image/)
  })
})

describe('Calibration', () => {
  it('reads the Grid Calibration from a Dungeondraft .dd2vtt file', () => {
    const session = new Session()
    session.dispatch({ type: 'importDd2vtt', bytes: fakeDd2vtt({ width: 2560, height: 1792, pixelsPerGrid: 256 }) })

    const player = playerSees(session)
    expect(player.map).toMatchObject({ width: 2560, height: 1792 })
    expect(player.calibration).toEqual({ pixelsPerSquare: 256, offsetX: 0, offsetY: 0 })
  })

  it('lets the DM set pixels per Square and offset by hand, and lines the Table View rectangle up with the Grid', () => {
    const session = sessionWithMap()
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 30, offsetY: 40 } })

    const player = playerSees(session)
    expect(player.calibration).toEqual({ pixelsPerSquare: 100, offsetX: 30, offsetY: 40 })
    expect(player.tableViewRect.mapRect.x).toBe(30)
    expect(player.tableViewRect.mapRect.y).toBe(40)
    expect(player.tableViewRect.mapRect.width).toBeCloseTo(1990, -1)
    // One Square (100 Map px) becomes one inch (~96.5 display px).
    expect(player.display.scale).toBeCloseTo(0.9647, 3)
  })

  it('calibrates from two clicked Grid corners a known number of Squares apart', () => {
    const session = sessionWithMap()
    session.dispatch({ type: 'calibrateFromCorners', a: { x: 130, y: 245 }, b: { x: 430, y: 545 }, squares: 3 })

    expect(playerSees(session).calibration).toEqual({ pixelsPerSquare: 100, offsetX: 30, offsetY: 45 })
  })

  it('fits the Grid from the Map size in Squares and scales the Map so each Square is one inch', () => {
    const session = sessionWithMap(1050, 1350)
    session.dispatch({ type: 'calibrateFromMapSize', a: 21, b: 27 })

    const player = playerSees(session)
    expect(player.calibration).toEqual({ pixelsPerSquare: 50, offsetX: 0, offsetY: 0 })
    // 50 Map px per Square becomes one inch (~96.5 display px): the Map is scaled up about 1.93x.
    expect(player.display.scale).toBeCloseTo(96.47 / 50, 2)
  })

  it('needs a Map before fitting the Grid from the Map size', () => {
    expect(() => new Session().dispatch({ type: 'calibrateFromMapSize', a: 21, b: 27 })).toThrow(/Import a Map/)
  })

  it('undoes fitting the Grid from the Map size', () => {
    const session = sessionWithMap(1050, 1350)
    const before = session.dmModel().calibration
    session.dispatch({ type: 'calibrateFromMapSize', a: 21, b: 27 })
    session.dispatch({ type: 'undo' })

    expect(session.dmModel().calibration).toEqual(before)
  })

  it('works out the Grid offset from the map origin in a .dd2vtt file', () => {
    const session = new Session()
    session.dispatch({
      type: 'importDd2vtt',
      bytes: fakeDd2vtt({ width: 1000, height: 1000, pixelsPerGrid: 100, mapOrigin: { x: -0.5, y: 0.25 } }),
    })

    expect(playerSees(session).calibration).toEqual({ pixelsPerSquare: 100, offsetX: 50, offsetY: 75 })
  })

  it('rejects a calibration with no pixels per Square', () => {
    const session = sessionWithMap()
    expect(() =>
      session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 0, offsetX: 0, offsetY: 0 } }),
    ).toThrow()
  })
})

function sessionWith100pxGrid() {
  const session = sessionWithMap(2000, 2000)
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  return session
}

describe('Areas and Fog', () => {
  it('snaps Shape corners to the nearest Grid intersection', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({
      type: 'addArea',
      name: 'Hall',
      shapes: [{ kind: 'polygon', points: [{ x: 98, y: 3 }, { x: 310, y: 40 }, { x: 260, y: 190 }] }],
    })

    expect(playerSees(session).areas[0].polygons).toEqual([
      [{ x: 100, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }],
    ])
  })

  it('keeps polygon corners placed with Shift where they are, snapping the others', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({
      type: 'addArea',
      name: 'Cave',
      shapes: [{ kind: 'polygon', points: [{ x: 98, y: 3 }, { x: 312.5, y: 41, offGrid: true }, { x: 260, y: 190 }] }],
    })

    expect(playerSees(session).areas[0].polygons).toEqual([
      [{ x: 100, y: 0 }, { x: 312.5, y: 41 }, { x: 300, y: 200 }],
    ])
  })

  it('draws a rectangle Shape from two corners', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addArea', name: 'Cell', shapes: [{ kind: 'rectangle', from: { x: 410, y: 290 }, to: { x: 190, y: 105 } }] })

    expect(playerSees(session).areas[0].polygons).toEqual([
      [{ x: 200, y: 100 }, { x: 400, y: 100 }, { x: 400, y: 300 }, { x: 200, y: 300 }],
    ])
  })

  it('keeps Grid snapping when the Grid has an offset', () => {
    const session = sessionWithMap(2000, 2000)
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 10, offsetY: 20 } })
    session.dispatch({ type: 'addArea', name: 'Nook', shapes: [{ kind: 'rectangle', from: { x: 14, y: 14 }, to: { x: 64, y: 72 } }] })

    expect(playerSees(session).areas[0].polygons[0][0]).toEqual({ x: 10, y: 20 })
    expect(playerSees(session).areas[0].polygons[0][2]).toEqual({ x: 60, y: 70 })
  })

  it('starts every new Area hidden under Fog', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 300, y: 300 } }] })

    expect(playerSees(session).areas).toEqual([expect.objectContaining({ fogged: true })])
    expect(session.dmModel().areas).toEqual([expect.objectContaining({ name: 'Crypt', revealed: false })])
  })

  it('lifts the Fog from a revealed Area and brings it back when hidden again', () => {
    const session = sessionWith100pxGrid()
    const { createdId } = session.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 300, y: 300 } }] })

    session.dispatch({ type: 'setRevealed', areaIds: [createdId!], revealed: true })
    expect(playerSees(session).areas[0].fogged).toBe(false)

    session.dispatch({ type: 'setRevealed', areaIds: [createdId!], revealed: false })
    expect(playerSees(session).areas[0].fogged).toBe(true)
  })

  it('reveals several Areas at once without touching the others', () => {
    const session = sessionWith100pxGrid()
    const ids = ['North', 'East', 'South'].map(
      (name, i) => session.dispatch({ type: 'addArea', name, shapes: [{ kind: 'rectangle', from: { x: i * 300, y: 0 }, to: { x: i * 300 + 200, y: 200 } }] }).createdId!,
    )

    session.dispatch({ type: 'setRevealed', areaIds: [ids[0], ids[2]], revealed: true })

    expect(session.dmModel().areas.map((a) => [a.name, a.revealed])).toEqual([
      ['North', true],
      ['East', false],
      ['South', true],
    ])
  })

  it('combines several Shapes into one Area that reveals as one unit', () => {
    const session = sessionWith100pxGrid()
    const { createdId } = session.dispatch({
      type: 'addArea',
      name: 'L-shaped hall',
      shapes: [
        { kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 500, y: 100 } },
        { kind: 'rectangle', from: { x: 400, y: 100 }, to: { x: 500, y: 600 } },
      ],
    })
    session.dispatch({ type: 'setRevealed', areaIds: [createdId!], revealed: true })

    const [area] = playerSees(session).areas
    expect(area.fogged).toBe(false)
    expect(area.polygons).toHaveLength(2)
  })

  it('does not leak Area names to the Table View window', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addArea', name: 'Secret vault', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 100, y: 100 } }] })

    expect(JSON.stringify(playerSees(session))).not.toContain('Secret vault')
  })
})

describe('editing Areas', () => {
  function sessionWithRoom() {
    const session = sessionWith100pxGrid()
    const areaId = session.dispatch({ type: 'addArea', name: 'Room', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 200, y: 200 } }] }).createdId!
    const shapeId = session.dmModel().areas[0].shapes[0].id
    return { session, areaId, shapeId }
  }

  it('renames an Area', () => {
    const { session, areaId } = sessionWithRoom()
    session.dispatch({ type: 'renameArea', areaId, name: 'Throne room' })
    expect(session.dmModel().areas[0].name).toBe('Throne room')
  })

  it('deletes an Area from both screens', () => {
    const { session, areaId } = sessionWithRoom()
    session.dispatch({ type: 'removeArea', areaId })
    expect(session.dmModel().areas).toEqual([])
    expect(playerSees(session).areas).toEqual([])
  })

  it('adds and removes Shapes of an existing Area', () => {
    const { session, areaId, shapeId } = sessionWithRoom()
    const alcove = session.dispatch({ type: 'addShape', areaId, shape: { kind: 'rectangle', from: { x: 200, y: 50 }, to: { x: 300, y: 150 } } }).createdId!

    expect(playerSees(session).areas[0].polygons).toHaveLength(2)

    session.dispatch({ type: 'removeShape', areaId, shapeId })
    expect(session.dmModel().areas[0].shapes.map((s) => s.id)).toEqual([alcove])
    expect(playerSees(session).areas[0].polygons[0][0]).toEqual({ x: 200, y: 100 })
  })

  it('moves a Shape corner, snapping it to the Grid', () => {
    const { session, areaId, shapeId } = sessionWithRoom()
    session.dispatch({ type: 'moveShapeCorner', areaId, shapeId, cornerIndex: 2, to: { x: 389, y: 412 } })

    expect(playerSees(session).areas[0].polygons[0]).toEqual([
      { x: 0, y: 0 }, { x: 200, y: 0 }, { x: 400, y: 400 }, { x: 0, y: 200 },
    ])
  })

  it('moves a Shape corner Off-Grid with offGrid, and snaps it again without', () => {
    const { session, areaId, shapeId } = sessionWithRoom()
    session.dispatch({ type: 'moveShapeCorner', areaId, shapeId, cornerIndex: 2, to: { x: 389, y: 412 }, offGrid: true })
    expect(playerSees(session).areas[0].polygons[0][2]).toEqual({ x: 389, y: 412 })

    session.dispatch({ type: 'moveShapeCorner', areaId, shapeId, cornerIndex: 2, to: { x: 389, y: 412 } })
    expect(playerSees(session).areas[0].polygons[0][2]).toEqual({ x: 400, y: 400 })
  })

  it('replaces a Shape, keeping its id', () => {
    const { session, areaId, shapeId } = sessionWithRoom()
    session.dispatch({ type: 'replaceShape', areaId, shapeId, shape: { kind: 'rectangle', from: { x: 500, y: 500 }, to: { x: 600, y: 600 } } })

    expect(session.dmModel().areas[0].shapes[0]).toMatchObject({ id: shapeId, points: [{ x: 500, y: 500 }, { x: 600, y: 500 }, { x: 600, y: 600 }, { x: 500, y: 600 }] })
  })

  it('refuses edits to an Area that does not exist', () => {
    const { session } = sessionWithRoom()
    expect(() => session.dispatch({ type: 'renameArea', areaId: 'nope', name: 'x' })).toThrow(/Area/)
  })
})

function expectOutline(actual: { x: number; y: number }[], expected: [number, number][]) {
  expect(actual).toHaveLength(expected.length)
  actual.forEach((p, i) => {
    expect(p.x).toBeCloseTo(expected[i][0], 6)
    expect(p.y).toBeCloseTo(expected[i][1], 6)
  })
}

describe('Effect Markers', () => {
  it('places a sphere centred on a Grid intersection with its radius in feet', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 205, y: 190 }, sizeFt: 20 } })

    const [marker] = playerSees(session).effectMarkers
    expect(marker).toMatchObject({ kind: 'sphere', origin: { x: 200, y: 200 }, radiusPx: 400 })
  })

  it('centres a sphere on a Square centre when placed near one', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 462, y: 541 }, sizeFt: 10 } })

    expect(playerSees(session).effectMarkers[0].origin).toEqual({ x: 450, y: 550 })
  })

  it('puts every outline corner of an odd-Square-wide Line or cube on grid lines when placed near a Square\'s middle row', () => {
    const onGridLine = (v: number) => Math.abs(v / 100 - Math.round(v / 100)) < 1e-6
    const placed = [
      { kind: 'line', origin: { x: 505, y: 543 }, sizeFt: 30, widthFt: 5, rotation: 0 },
      { kind: 'line', origin: { x: 505, y: 543 }, sizeFt: 30, widthFt: 15, rotation: 0 },
      { kind: 'line', origin: { x: 543, y: 505 }, sizeFt: 30, widthFt: 5, rotation: 90 },
      { kind: 'line', origin: { x: 543, y: 505 }, sizeFt: 30, widthFt: 15, rotation: 90 },
      { kind: 'cube', origin: { x: 505, y: 543 }, sizeFt: 5, rotation: 0 },
      { kind: 'cube', origin: { x: 505, y: 543 }, sizeFt: 15, rotation: 0 },
    ] as const
    for (const marker of placed) {
      const session = sessionWith100pxGrid()
      session.dispatch({ type: 'addEffectMarker', marker })
      for (const corner of playerSees(session).effectMarkers[0].outline) {
        expect(onGridLine(corner.x) && onGridLine(corner.y), `${marker.kind} ${'widthFt' in marker ? marker.widthFt : marker.sizeFt} ft at ${marker.rotation}°: corner ${corner.x}, ${corner.y}`).toBe(true)
      }
    }
  })

  it('snaps a moved Effect Marker\'s Origin to the nearest half-Square point', () => {
    const session = sessionWith100pxGrid()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'line', origin: { x: 0, y: 0 }, sizeFt: 30 } }).createdId!
    session.dispatch({ type: 'updateEffectMarker', markerId, changes: { origin: { x: 1208, y: 655 } } })

    expect(playerSees(session).effectMarkers[0].origin).toEqual({ x: 1200, y: 650 })
  })

  it('keeps an Origin placed or moved with Shift Off-Grid, without storing the flag', () => {
    const session = sessionWith100pxGrid()
    const { createdId } = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 205, y: 190 }, sizeFt: 20, offGrid: true } })
    expect(playerSees(session).effectMarkers[0].origin).toEqual({ x: 205, y: 190 })

    session.dispatch({ type: 'updateEffectMarker', markerId: createdId!, changes: { origin: { x: 333, y: 444 }, offGrid: true } })
    expect(playerSees(session).effectMarkers[0].origin).toEqual({ x: 333, y: 444 })
    expect(playerSees(session).effectMarkers[0]).not.toHaveProperty('offGrid')

    // Without Shift a move snaps again.
    session.dispatch({ type: 'updateEffectMarker', markerId: createdId!, changes: { origin: { x: 333, y: 444 } } })
    expect(playerSees(session).effectMarkers[0].origin).toEqual({ x: 350, y: 450 })
  })

  it('keeps Off-Grid corners and Origins through save and load, and through undo and redo', () => {
    const session = sessionWith100pxGrid()
    const areaId = session.dispatch({
      type: 'addArea',
      name: 'Cave',
      shapes: [{ kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 312.5, y: 41, offGrid: true }, { x: 200, y: 200 }] }],
    }).createdId!
    const shapeId = session.dmModel().areas[0].shapes[0].id
    session.dispatch({ type: 'moveShapeCorner', areaId, shapeId, cornerIndex: 2, to: { x: 189, y: 212 }, offGrid: true })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 205, y: 190 }, sizeFt: 20, offGrid: true } })
    const cave = [{ x: 0, y: 0 }, { x: 312.5, y: 41 }, { x: 189, y: 212 }]

    const loaded = Session.load(session.save())
    expect(playerSees(loaded).areas[0].polygons).toEqual([cave])
    expect(playerSees(loaded).effectMarkers[0].origin).toEqual({ x: 205, y: 190 })

    session.dispatch({ type: 'undo' }) // the Effect Marker
    session.dispatch({ type: 'undo' }) // the corner move
    expect(playerSees(session).areas[0].polygons[0][2]).toEqual({ x: 200, y: 200 })
    session.dispatch({ type: 'redo' })
    session.dispatch({ type: 'redo' })
    expect(playerSees(session).areas[0].polygons).toEqual([cave])
    expect(playerSees(session).effectMarkers[0].origin).toEqual({ x: 205, y: 190 })
  })

  it('draws a cone from its tip, as wide at the far end as it is long', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'cone', origin: { x: 500, y: 500 }, sizeFt: 15 } })

    const [marker] = playerSees(session).effectMarkers
    expect(marker.origin).toEqual({ x: 500, y: 500 })
    expectOutline(marker.outline, [[500, 500], [800, 350], [800, 650]])
  })

  it('draws a line from its start with a length and width in feet, rotated', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'line', origin: { x: 500, y: 500 }, sizeFt: 30, widthFt: 5, rotation: 90 } })

    expectOutline(playerSees(session).effectMarkers[0].outline, [[550, 500], [550, 1100], [450, 1100], [450, 500]])
  })

  it('draws a cube out from the centre of one face', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 500, y: 500 }, sizeFt: 10 } })

    expectOutline(playerSees(session).effectMarkers[0].outline, [[500, 400], [700, 400], [700, 600], [500, 600]])
  })

  it('leaves the colour to the Theme (#422) and fills in no label, 5 ft line width and visible to players', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'line', origin: { x: 0, y: 0 }, sizeFt: 60 } })

    expect(session.dmModel().effectMarkers[0]).toMatchObject({ widthFt: 5, rotation: 0, label: '', hiddenFromPlayers: false })
    expect(session.dmModel().effectMarkers[0].colour).toBeNull()
    expect(playerSees(session).effectMarkers[0].colour).toBeNull()
    expect(Session.load(session.save()).dmModel().effectMarkers[0].colour).toBeNull()
  })

  it('keeps an Effect Marker hidden from players on the DM View only', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10, label: 'Trap', hiddenFromPlayers: true } })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 20, label: 'Fireball' } })

    expect(session.dmModel().effectMarkers.map((m) => m.label)).toEqual(['Trap', 'Fireball'])
    expect(playerSees(session).effectMarkers.map((m) => m.label)).toEqual(['Fireball'])
  })

  it('moves, rotates, resizes, recolours and relabels an Effect Marker', () => {
    const session = sessionWith100pxGrid()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 0, y: 0 }, sizeFt: 10 } }).createdId!

    session.dispatch({
      type: 'updateEffectMarker',
      markerId,
      changes: { origin: { x: 310, y: 290 }, rotation: 180, sizeFt: 5, colour: '#00ff00', label: 'Wall', hiddenFromPlayers: true },
    })

    const [marker] = session.dmModel().effectMarkers
    expect(marker).toMatchObject({ origin: { x: 300, y: 300 }, rotation: 180, sizeFt: 5, colour: '#00ff00', label: 'Wall', hiddenFromPlayers: true })
    expectOutline(marker.outline, [[300, 350], [200, 350], [200, 250], [300, 250]])
    expect(playerSees(session).effectMarkers).toEqual([])
  })

  it('deletes an Effect Marker', () => {
    const session = sessionWith100pxGrid()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } }).createdId!
    session.dispatch({ type: 'removeEffectMarker', markerId })
    expect(session.dmModel().effectMarkers).toEqual([])
  })

  it('rejects a size of zero feet', () => {
    const session = sessionWith100pxGrid()
    expect(() => session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 0 } })).toThrow()
  })
})

describe('Table View rectangle and Table Scale', () => {
  it('snaps the Table View rectangle to whole Squares when dragged', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 1040, y: 960 } })

    const { tableViewRect } = playerSees(session)
    expect(tableViewRect.square).toEqual({ col: 10, row: 10 })
    expect(tableViewRect.mapRect).toMatchObject({ x: 1000, y: 1000 })
  })

  it('swaps the Map extent shown when the Table View rectangle is rotated by 90°', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'rotateTableViewRect', rotation: 90 })

    const { tableViewRect } = playerSees(session)
    expect(tableViewRect.rotation).toBe(90)
    expect(tableViewRect.squaresAcross).toBeCloseTo(11.2, 1)
    expect(tableViewRect.squaresDown).toBeCloseTo(19.9, 1)
    expect(tableViewRect.mapRect.width).toBeCloseTo(1120, -1)
  })

  it('keeps the Table View rectangle centred when rotated', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 1000, y: 1000 } })
    const before = playerSees(session).tableViewRect.mapRect
    session.dispatch({ type: 'rotateTableViewRect', rotation: 270 })
    const after = playerSees(session).tableViewRect.mapRect

    expect(after.x + after.width / 2).toBeCloseTo(before.x + before.width / 2, -2)
    expect(after.y + after.height / 2).toBeCloseTo(before.y + before.height / 2, -2)
    expect(Number.isInteger(playerSees(session).tableViewRect.square.col)).toBe(true)
  })

  it('recomputes Table Scale when the DM enters a different diagonal', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'setDisplay', diagonalCm: 81.28 }) // a 32" monitor

    expect(playerSees(session).display.squarePx).toBeCloseTo(68.84, 1)
    expect(playerSees(session).tableViewRect.squaresAcross).toBeCloseTo(27.9, 1)
  })

  it('keeps one Square per inch on a higher-resolution Table Display', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'setDisplay', widthPx: 3840, heightPx: 2160 })

    expect(playerSees(session).display.squarePx).toBeCloseTo(192.9, 1)
    expect(playerSees(session).tableViewRect.squaresAcross).toBeCloseTo(19.9, 1)
  })

  it('rejects a non-positive diagonal', () => {
    const session = sessionWith100pxGrid()
    expect(() => session.dispatch({ type: 'setDisplay', diagonalCm: 0 })).toThrow()
  })
})

describe('Grid overlay', () => {
  it('is on for the DM View and off for the Table View window by default, and toggles separately', () => {
    const session = sessionWith100pxGrid()
    expect(session.dmModel().gridOverlay).toEqual({ dm: true, player: false })
    expect(playerSees(session).gridOverlay).toBe(false)

    session.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })
    session.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })

    expect(session.dmModel().gridOverlay).toEqual({ dm: false, player: true })
    expect(playerSees(session).gridOverlay).toBe(true)
  })
})

describe('undo and redo', () => {
  const room = (x: number) => ({ kind: 'rectangle' as const, from: { x, y: 0 }, to: { x: x + 200, y: 200 } })

  it('undoes and redoes drawing an Area', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addArea', name: 'Room', shapes: [room(0)] })

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().areas).toEqual([])
    expect(session.dmModel().canRedo).toBe(true)

    session.dispatch({ type: 'redo' })
    expect(session.dmModel().areas.map((a) => a.name)).toEqual(['Room'])
  })

  it('undoes Calibration, Shape edits and Effect Marker edits step by step', () => {
    const session = sessionWith100pxGrid()
    const areaId = session.dispatch({ type: 'addArea', name: 'Room', shapes: [room(0)] }).createdId!
    session.dispatch({ type: 'renameArea', areaId, name: 'Kitchen' })
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 20 } }).createdId!
    session.dispatch({ type: 'updateEffectMarker', markerId, changes: { sizeFt: 40 } })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().calibration.pixelsPerSquare).toBe(100)
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().effectMarkers[0].sizeFt).toBe(20)
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().effectMarkers).toEqual([])
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().areas[0].name).toBe('Room')
  })

  it('never undoes a reveal', () => {
    const session = sessionWith100pxGrid()
    const first = session.dispatch({ type: 'addArea', name: 'Entrance', shapes: [room(0)] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [first], revealed: true })
    session.dispatch({ type: 'addArea', name: 'Mistake', shapes: [room(300)] })

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().areas.map((a) => [a.name, a.revealed])).toEqual([['Entrance', true]])

    // The reveal itself is not an undo step: the next undo removes the Area drawing.
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().areas).toEqual([])
  })

  it('brings a deleted Area back with the Reveal State players have already seen', () => {
    const session = sessionWith100pxGrid()
    const areaId = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [room(0)] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [areaId], revealed: true })
    session.dispatch({ type: 'removeArea', areaId })

    session.dispatch({ type: 'undo' })
    expect(playerSees(session).areas).toEqual([expect.objectContaining({ id: areaId, fogged: false })])
  })

  it('leaves the Table View rectangle, display and Grid overlays out of undo', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addArea', name: 'Room', shapes: [room(0)] })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 500, y: 500 } })
    session.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().areas).toEqual([])
    expect(playerSees(session).tableViewRect.square).toEqual({ col: 5, row: 5 })
    expect(playerSees(session).gridOverlay).toBe(true)
  })

  it('drops the redo steps once a new edit is made', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addArea', name: 'A', shapes: [room(0)] })
    session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'addArea', name: 'B', shapes: [room(0)] })

    expect(session.dmModel().canRedo).toBe(false)
    session.dispatch({ type: 'redo' })
    expect(session.dmModel().areas.map((a) => a.name)).toEqual(['B'])
  })

  it('reports whether there is anything to undo', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'undo' }) // the Calibration
    expect(session.dmModel().canUndo).toBe(false)
    session.dispatch({ type: 'undo' }) // nothing left: no-op
    expect(session.dmModel().calibration.pixelsPerSquare).toBe(70)
  })

  it('does not record a failed edit', () => {
    const session = sessionWith100pxGrid()
    const areaId = session.dispatch({ type: 'addArea', name: 'Room', shapes: [room(0)] }).createdId!
    const shapeId = session.dmModel().areas[0].shapes[0].id
    expect(() => session.dispatch({ type: 'moveShapeCorner', areaId, shapeId, cornerIndex: 9, to: { x: 0, y: 0 } })).toThrow()

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().areas).toEqual([])
  })
})

describe('dragging an Effect Marker shows players the in-progress Effect Marker', () => {
  const show = (session: Session, inProgress: InProgressEffectMarker | null) => session.dispatch({ type: 'showInProgressEffectMarker', inProgress })
  const playersSee = (session: Session) => session.playerModel()!.effectMarkers

  function sentSession() {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'send' })
    return session
  }

  it('shows a new Effect Marker growing and turning as it is dragged out, snapped like a placed one', () => {
    const session = sentSession()

    show(session, { marker: { kind: 'cone', origin: { x: 210, y: 190 }, sizeFt: 15, rotation: 0 } })
    expect(playersSee(session)).toEqual([expect.objectContaining({ kind: 'cone', origin: { x: 200, y: 200 }, sizeFt: 15, rotation: 0 })])

    show(session, { marker: { kind: 'cone', origin: { x: 210, y: 190 }, sizeFt: 30, rotation: 405 } })
    expect(playersSee(session)).toEqual([expect.objectContaining({ sizeFt: 30, rotation: 45 })])
  })

  it('shows a moved Effect Marker following the drag, in place of where it was', () => {
    const session = sentSession()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10, label: 'Fire' } }).createdId!

    show(session, { markerId, changes: { origin: { x: 300, y: 400 } } })

    expect(playersSee(session)).toEqual([expect.objectContaining({ id: markerId, label: 'Fire', origin: { x: 300, y: 400 } })])
    expect(session.dmModel().effectMarkers[0].origin).toEqual({ x: 0, y: 0 })
  })

  it('gives a new Effect Marker the id it will have once placed, so it does not fade out and back in on release', () => {
    const session = sentSession()

    show(session, { marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } })
    const draggedId = playersSee(session)[0].id
    const placedId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } }).createdId

    expect(placedId).toBe(draggedId)
  })

  it('sizes the in-progress Effect Marker by the Sent Calibration, like every other marker players see', () => {
    const session = sentSession()
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })

    show(session, { marker: { kind: 'sphere', origin: { x: 200, y: 200 }, sizeFt: 20 } })

    // Sent: 100 px per 5 ft Square, so 20 ft is 400 px, although the DM View now uses 50 px Squares.
    expect(playersSee(session)[0]).toMatchObject({ sizeFt: 20, radiusPx: 400 })
  })

  it('never shows players an Effect Marker hidden from them while it is dragged', () => {
    const session = sentSession()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10, hiddenFromPlayers: true } }).createdId!

    show(session, { markerId, changes: { origin: { x: 300, y: 300 } } })
    expect(playersSee(session)).toEqual([])

    show(session, { marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10, hiddenFromPlayers: true } })
    expect(playersSee(session)).toEqual([])
  })

  it('puts the Table View window back as it was before the drag when the drag ends without committing', () => {
    const session = sentSession()
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } })
    const before = session.playerModel()
    const markerId = before!.effectMarkers[0].id
    show(session, { markerId, changes: { origin: { x: 300, y: 300 } } })
    show(session, { marker: { kind: 'cube', origin: { x: 500, y: 500 }, sizeFt: 10 } })

    show(session, null)

    expect(session.playerModel()).toEqual(before)
  })

  it('commits on release as one undo step, and players then see the committed Effect Marker alone', () => {
    const session = sentSession()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } }).createdId!
    for (const x of [100, 200, 300]) show(session, { markerId, changes: { origin: { x, y: 0 } } })

    session.dispatch({ type: 'updateEffectMarker', markerId, changes: { origin: { x: 300, y: 0 } } })

    expect(playersSee(session)).toEqual(session.dmModel().effectMarkers)
    session.dispatch({ type: 'undo' })
    expect(playersSee(session)[0].origin).toEqual({ x: 0, y: 0 })
    session.dispatch({ type: 'undo' })
    expect(playersSee(session)).toEqual([])
  })

  it('stops showing a dragged-out Effect Marker once it is placed, so players never see it twice', () => {
    const session = sentSession()
    show(session, { marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } })

    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 15 } })

    expect(playersSee(session)).toEqual([expect.objectContaining({ sizeFt: 15 })])
  })

  it('stops showing the in-progress Effect Marker after Undo or Redo, and once the Table View window goes black', () => {
    const session = sentSession()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } }).createdId!

    show(session, { markerId, changes: { origin: { x: 300, y: 300 } } })
    session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'redo' })
    expect(playersSee(session)[0].origin).toEqual({ x: 0, y: 0 })

    show(session, { marker: { kind: 'cube', origin: { x: 500, y: 500 }, sizeFt: 10 } })
    session.dispatch({ type: 'blackOutTableViewWindow' })
    session.dispatch({ type: 'send' })
    expect(playersSee(session)).toHaveLength(1)
  })

  it('is never an Unsent Change, never an undo step and never saved in the Project', () => {
    const session = sentSession()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } }).createdId!
    const dmBefore = session.dmModel()
    const savedBefore = Session.load(session.save())

    show(session, { markerId, changes: { origin: { x: 300, y: 300 } } })
    show(session, { marker: { kind: 'cube', origin: { x: 500, y: 500 }, sizeFt: 10 } })

    expect(session.dmModel()).toEqual(dmBefore)
    const loaded = Session.load(session.save())
    expect(playerSees(loaded)).toEqual(playerSees(savedBefore))
    expect(loaded.dmModel()).toEqual(savedBefore.dmModel())
  })

  it('keeps showing the in-progress Effect Marker when its commit is refused, until the drag is cancelled', () => {
    const session = sentSession()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } }).createdId!
    show(session, { markerId, changes: { origin: { x: 300, y: 300 } } })
    const during = session.playerModel()
    const savedDuring = session.save()

    expect(() => session.dispatch({ type: 'updateEffectMarker', markerId, changes: { sizeFt: 0 } })).toThrow(/positive/)
    expect(() => session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: -1 } })).toThrow(/positive/)

    // A command that throws leaves the Project unchanged, the in-progress Effect Marker included, so the Table
    // View window (which is not updated after a refused command) still matches the Session.
    expect(session.playerModel()).toEqual(during)
    expect(session.save()).toEqual(savedDuring)
    show(session, null)
    expect(playersSee(session)[0].origin).toEqual({ x: 0, y: 0 })
  })

  it('places a dragged-out Effect Marker under the id players watched it with, whatever was placed in between', () => {
    const session = sentSession()
    show(session, { marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } })
    const draggedId = playersSee(session)[0].id
    show(session, null)
    session.dispatch({ type: 'addArea', name: 'Hall', shapes: [] })

    show(session, { marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 20 } })
    expect(playersSee(session)[0].id).toBe(draggedId)
    const placedId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 20 } }).createdId

    expect(placedId).toBe(draggedId)
    show(session, { marker: { kind: 'cube', origin: { x: 0, y: 0 }, sizeFt: 10 } })
    expect(playersSee(session).map((m) => m.id)).toEqual([placedId, expect.not.stringMatching(placedId!)])
  })

  it('refuses an in-progress Effect Marker no committed one could be, and keeps showing the last one', () => {
    const session = sentSession()
    show(session, { marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } })

    expect(() => show(session, { marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 0 } })).toThrow(/positive/)
    expect(() => show(session, { markerId: 'marker-99', changes: { origin: { x: 0, y: 0 } } })).toThrow(/No Effect Marker/)
    expect(playersSee(session)).toEqual([expect.objectContaining({ sizeFt: 10 })])
  })

  it('keeps the Table View window black while nothing has been Sent', () => {
    const session = sessionWith100pxGrid()

    show(session, { marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } })

    expect(session.playerModel()).toBeNull()
  })
})

describe('saving and loading a .dndsplit Project', () => {
  function preppedSession() {
    const session = new Session()
    session.dispatch({ type: 'importDd2vtt', bytes: fakeDd2vtt({ width: 2560, height: 1792, pixelsPerGrid: 256 }), name: 'Sunken temple' })
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1024, y: 512 } }] }).createdId!
    session.dispatch({ type: 'addArea', name: 'Vault', shapes: [{ kind: 'polygon', points: [{ x: 1024, y: 0 }, { x: 2048, y: 0 }, { x: 1536, y: 768 }] }] })
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'cone', origin: { x: 512, y: 256 }, sizeFt: 30, rotation: 45, colour: '#3366ff', label: 'Breath' } })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 256, y: 256 }, sizeFt: 10, hiddenFromPlayers: true } })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 512, y: 256 } })
    session.dispatch({ type: 'rotateTableViewRect', rotation: 180 })
    session.dispatch({ type: 'setDisplay', diagonalCm: 70 })
    session.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })
    return { session, hall }
  }

  /** A model as a reopened Project gives it: when its Effect Markers were placed is not kept, so they do not grow in again. */
  const reopened = <M extends { effectMarkers: EffectMarkerView[] } | null>(model: M): M =>
    model && { ...model, effectMarkers: model.effectMarkers.map(({ placedAt: _placedAt, ...m }) => m) }

  it('reopens a Project exactly as it was left, Reveal State included', () => {
    const { session } = preppedSession()

    const loaded = Session.load(session.save())

    expect(playerSees(loaded)).toEqual(reopened(playerSees(session)))
    expect({ ...loaded.dmModel(), canUndo: false }).toEqual({ ...reopened(session.dmModel()), canUndo: false })
    expect(loaded.dmModel().projectName).toBe('Sunken temple')
  })

  it('bundles the Map image inside the file', () => {
    const { session } = preppedSession()

    const loaded = Session.load(session.save())

    const imageId = session.dmModel().map!.pieces[0].imageId
    expect(loaded.mapImageBytes(imageId)).toEqual(session.mapImageBytes(imageId))
    expect(loaded.mapImageBytes(imageId)!.length).toBeGreaterThan(0)
  })

  it('writes a zip holding versioned Project JSON and the Map image', () => {
    const { session } = preppedSession()

    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    expect(json.formatVersion).toBe(29)
    expect(Object.keys(files)).toContain(`map-images/${session.dmModel().map!.pieces[0].imageId}.png`)
  })

  it('gives new Areas fresh ids after loading', () => {
    const { session, hall } = preppedSession()
    const loaded = Session.load(session.save())

    const id = loaded.dispatch({ type: 'addArea', name: 'New', shapes: [] }).createdId
    expect(loaded.dmModel().areas.map((a) => a.id)).toEqual([hall, expect.any(String), id])
    expect(new Set(loaded.dmModel().areas.map((a) => a.id)).size).toBe(3)
  })

  it('refuses a file from a newer version of the app', () => {
    const { session } = preppedSession()
    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 99 }))

    expect(() => Session.load(zipSync(files))).toThrow(/newer/)
  })

  it('refuses a file that is not a Project', () => {
    expect(() => Session.load(new TextEncoder().encode('not a zip'))).toThrow(/Project/)
  })

  it('reopens a Project showing players the last Send, with the Unsent Changes still pending', () => {
    const { session, hall } = preppedSession()
    session.dispatch({ type: 'send' })
    const sent = session.playerModel()
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: false })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 0, y: 0 } })
    session.dispatch({ type: 'setGridOverlay', screen: 'player', visible: false })

    const loaded = Session.load(session.save())

    expect(loaded.playerModel()).toEqual(reopened(sent))
    expect(loaded.dmModel().unsent).toEqual(session.dmModel().unsent)
    expect(loaded.dmModel().unsent).toMatchObject({ count: 3, areaIds: [hall], tableViewRect: true, gridOverlay: true })
  })

  it('keeps one set of Effect Markers: players see the current ones when the Project is reopened', () => {
    const { session } = preppedSession()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 768, y: 768 }, sizeFt: 20, label: 'Fireball' } })

    const saved = session.save()
    const loaded = Session.load(saved)

    const json = JSON.parse(strFromU8(unzipSync(saved)['project.json']))
    expect(Object.values(json.state.mapLive)).toEqual([expect.objectContaining({ sent: expect.not.objectContaining({ markers: expect.anything() }) })])
    expect(loaded.playerModel()!.effectMarkers.map((m) => m.label)).toEqual(['Breath', 'Fireball'])
  })

  it('shows the current Effect Markers with the next Map shown after opening a Project', () => {
    const { session } = preppedSession()
    session.dispatch({ type: 'send' })
    const loaded = Session.load(session.save())

    loaded.dispatch({ type: 'blackOutTableViewWindow' })
    expect(loaded.playerModel()).toBeNull()

    loaded.dispatch({ type: 'send' })
    expect(loaded.playerModel()!.effectMarkers.map((m) => m.label)).toEqual(['Breath'])
  })

  it('reopens a Project that was never Sent with the Table View window black', () => {
    const { session } = preppedSession()

    const loaded = Session.load(session.save())

    expect(loaded.playerModel()).toBeNull()
    expect(loaded.dmModel().unsent.nothingSent).toBe(true)
  })

  /** A `.dndsplit` file as format 1 wrote it (ADR 0005): no last Send in the state. */
  function formatV1File(state: object, map: Uint8Array | null): Uint8Array {
    const files: Record<string, Uint8Array> = {
      'project.json': strToU8(JSON.stringify({ formatVersion: 1, mapFile: map ? 'map.png' : null, state })),
    }
    if (map) files['map.png'] = map
    return zipSync(files)
  }

  const v1State = {
    projectName: 'Old crypt',
    prep: {
      calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 },
      areas: [
        { id: 'area-1', name: 'Hall', shapes: [{ id: 'shape-2', kind: 'rectangle', points: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 }] }] },
        { id: 'area-3', name: 'Vault', shapes: [{ id: 'shape-4', kind: 'polygon', points: [{ x: 300, y: 0 }, { x: 500, y: 0 }, { x: 400, y: 200 }] }] },
      ],
      markers: [
        { id: 'marker-5', kind: 'sphere', origin: { x: 100, y: 100 }, sizeFt: 10, widthFt: 5, rotation: 0, colour: '#ff7a1a', label: 'Fire', hiddenFromPlayers: false },
        { id: 'marker-6', kind: 'cube', origin: { x: 300, y: 300 }, sizeFt: 10, widthFt: 5, rotation: 0, colour: '#ff7a1a', label: 'Trap', hiddenFromPlayers: true },
      ],
    },
    revealedAreaIds: ['area-1'],
    display: { diagonalCm: 58, widthPx: 1920, heightPx: 1080 },
    viewport: { col: 2, row: 1, rotation: 90 },
    gridOverlay: { dm: true, player: true },
    idCounter: 6,
  }

  it('opens a format 1 Project with what it held treated as Sent', () => {
    const loaded = Session.load(formatV1File(v1State, fakePng(1400, 1400)))

    expect(loaded.dmModel().unsent.count).toBe(0)
    const player = loaded.playerModel()!
    expect(player.map).toMatchObject({ width: 1400, height: 1400 })
    expect(player.calibration).toEqual({ pixelsPerSquare: 100, offsetX: 0, offsetY: 0 })
    expect(player.areas.map((a) => [a.id, a.fogged])).toEqual([
      ['area-1', false],
      ['area-3', true],
    ])
    expect(player.effectMarkers.map((m) => m.label)).toEqual(['Fire'])
    expect(player.tableViewRect).toMatchObject({ rotation: 90, square: { col: 2, row: 1 } })
    expect(player.gridOverlay).toBe(true)
    expect(loaded.dmModel().projectName).toBe('Old crypt')
  })

  it('opens a format 1 Project with no Map with the Table View window black', () => {
    const empty = { ...v1State, prep: { ...v1State.prep, areas: [], markers: [] }, revealedAreaIds: [] }

    expect(Session.load(formatV1File(empty, null)).playerModel()).toBeNull()
  })

  it('opens a format 2 Project, dropping its separately Sent Effect Markers for the current ones', () => {
    const marker = v1State.prep.markers[0]
    const v2State = {
      ...v1State,
      prep: { ...v1State.prep, markers: [{ ...marker, label: 'Fire, moved', origin: { x: 500, y: 500 } }] },
      sent: {
        calibration: v1State.prep.calibration,
        areas: v1State.prep.areas,
        markers: [marker],
        revealedAreaIds: v1State.revealedAreaIds,
        viewport: v1State.viewport,
        gridOverlay: true,
      },
    }
    const files = unzipSync(formatV1File(v2State, fakePng(1400, 1400)))
    const json = JSON.parse(strFromU8(files['project.json']))
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 2 }))

    const loaded = Session.load(zipSync(files))

    expect(loaded.dmModel().unsent.count).toBe(0)
    expect(loaded.playerModel()!.effectMarkers.map((m) => [m.label, m.origin])).toEqual([['Fire, moved', { x: 500, y: 500 }]])
    const saved = JSON.parse(strFromU8(unzipSync(loaded.save())['project.json'])).state
    expect(saved.mapLive[saved.openMapId].sent).not.toHaveProperty('markers')
  })

  it('saves a Project with no Map yet', () => {
    const loaded = Session.load(new Session().save())
    expect(playerSees(loaded).map).toBeNull()
  })
})

describe('Table Zoom (ADR 0009)', () => {
  it('opens at Table Scale', () => {
    const session = sessionWith100pxGrid()
    expect(session.dmModel().tableViewRect.zoom).toBe(1)
    expect(playerSees(session).tableViewRect.zoom).toBe(1)
  })

  it('shows twice as many Squares each way at ½×, keeping the centre in place', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 500, y: 500 } })
    const before = session.dmModel().tableViewRect
    session.dispatch({ type: 'zoomTableViewRect', zoom: 1 / 2 })

    const { tableViewRect } = playerSees(session)
    expect(tableViewRect.zoom).toBe(1 / 2)
    expect(tableViewRect.squaresAcross).toBeCloseTo(before.squaresAcross * 2)
    expect(tableViewRect.squaresDown).toBeCloseTo(before.squaresDown * 2)
    const centre = (r: { x: number; y: number; width: number; height: number }) => [r.x + r.width / 2, r.y + r.height / 2]
    expect(centre(tableViewRect.mapRect)[0]).toBeCloseTo(centre(before.mapRect)[0])
    expect(centre(tableViewRect.mapRect)[1]).toBeCloseTo(centre(before.mapRect)[1])
  })

  it('keeps Table Scale in the display model, so the Table View window multiplies it by the zoom', () => {
    const session = sessionWith100pxGrid()
    const atTableScale = playerSees(session).display.scale
    session.dispatch({ type: 'zoomTableViewRect', zoom: 1 / 4 })
    expect(playerSees(session).display.scale).toBe(atTableScale)
  })

  it('moves freely when zoomed, and snaps to whole Squares again back at Table Scale', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'zoomTableViewRect', zoom: 1 / 2 })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 1040, y: 960 } })
    expect(session.dmModel().tableViewRect.square).toEqual({ col: 10.4, row: 9.6 })

    session.dispatch({ type: 'zoomTableViewRect', zoom: 1 })
    const { square } = session.dmModel().tableViewRect
    expect(Number.isInteger(square.col)).toBe(true)
    expect(Number.isInteger(square.row)).toBe(true)
  })

  it('clamps the zoom between 2× and ⅛× (or Fit Map, if smaller)', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'zoomTableViewRect', zoom: 10 })
    expect(session.dmModel().tableViewRect.zoom).toBe(2)
    session.dispatch({ type: 'zoomTableViewRect', zoom: 0.001 })
    expect(session.dmModel().tableViewRect.zoom).toBe(1 / 8)
    expect(() => session.dispatch({ type: 'zoomTableViewRect', zoom: Number.NaN })).toThrow()
  })

  it('fits the whole Map on the Table Display, centred on it', () => {
    // A 2000 x 2000 Map at 100 px per Square is 20 x 20 Squares; the glass is ~19.9 x 11.2 Squares at Table Scale.
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'fitTableViewRectToMap' })

    const { tableViewRect } = playerSees(session)
    expect(tableViewRect.zoom).toBeCloseTo(11.2 / 20, 2)
    expect(tableViewRect.mapRect.height).toBeCloseTo(2000)
    expect(tableViewRect.mapRect.y).toBeCloseTo(0)
    expect(tableViewRect.mapRect.x + tableViewRect.mapRect.width / 2).toBeCloseTo(1000)
    expect(session.dmModel().tableZoom.fit).toBeCloseTo(tableViewRect.zoom)
  })

  it('allows zooming out below ⅛× when that is what it takes to fit a large Map', () => {
    const session = sessionWithMap(20000, 20000)
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
    const { fit, min } = session.dmModel().tableZoom
    expect(fit!).toBeLessThan(1 / 8)
    expect(min).toBe(fit)
    session.dispatch({ type: 'fitTableViewRectToMap' })
    expect(session.dmModel().tableViewRect.zoom).toBe(fit)
  })

  it('counts a zoom as a Table View rectangle Unsent Change, shown to players only on Send', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'zoomTableViewRect', zoom: 1 / 3 })

    expect(session.dmModel().unsent).toMatchObject({ count: 1, tableViewRect: true })
    expect(session.playerModel()!.tableViewRect.zoom).toBe(1)
    expect(session.dmModel().tableZoom.sent).toBe(1)
    session.dispatch({ type: 'send' })
    expect(session.playerModel()!.tableViewRect.zoom).toBe(1 / 3)
    expect(session.dmModel().tableZoom.sent).toBe(1 / 3)
  })

  it('leaves the zoom out of undo, like moving the Table View rectangle, but Revert puts it back', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'zoomTableViewRect', zoom: 1 / 2 })
    // Undo steps back over the last prep edit (the Calibration) and leaves the zoom alone.
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().tableViewRect.zoom).toBe(1 / 2)
    session.dispatch({ type: 'redo' })

    session.dispatch({ type: 'revert' })
    expect(session.dmModel().tableViewRect.zoom).toBe(1)
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().tableViewRect.zoom).toBe(1 / 2)
  })

  it('saves the zoom, both Sent and unsent, in the Project', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'zoomTableViewRect', zoom: 1 / 4 })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'zoomTableViewRect', zoom: 1 / 2 })

    const loaded = Session.load(session.save())
    expect(loaded.dmModel().tableViewRect.zoom).toBe(1 / 2)
    expect(loaded.playerModel()!.tableViewRect.zoom).toBe(1 / 4)
    expect(loaded.dmModel().unsent).toMatchObject({ count: 1, tableViewRect: true })
  })

  it('opens a format 4 Project at Table Scale with nothing unsent', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'send' })
    const files = format11Files(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    const dropZoom = ({ zoom: _zoom, ...rest }: { zoom: number }) => rest
    json.state.viewport = dropZoom(json.state.viewport)
    json.state.sent.viewport = dropZoom(json.state.sent.viewport)
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 4 }))

    const loaded = Session.load(zipSync(files))
    expect(loaded.dmModel().tableViewRect.zoom).toBe(1)
    expect(loaded.playerModel()!.tableViewRect.zoom).toBe(1)
    expect(loaded.dmModel().unsent.count).toBe(0)
  })

  it('goes back to Table Scale when a new Map is imported', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'zoomTableViewRect', zoom: 1 / 2 })
    session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000) })
    expect(session.dmModel().tableViewRect.zoom).toBe(1)
  })
})

describe('Reveal State validation', () => {
  it('refuses to reveal an Area that does not exist', () => {
    const session = sessionWith100pxGrid()
    expect(() => session.dispatch({ type: 'setRevealed', areaIds: ['nope'], revealed: true })).toThrow(/Area/)
  })
})

describe('Send', () => {
  it('keeps the Table View window black until the first Send', () => {
    const session = sessionWithMap()
    session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 140, y: 140 } }] })

    expect(session.playerModel()).toBeNull()

    session.dispatch({ type: 'send' })
    expect(session.playerModel()?.map).toMatchObject({ width: 1400, height: 1400 })
    expect(session.playerModel()?.areas).toHaveLength(1)
  })

  it('shows reveals, new Areas, Table View rectangle moves, rotation, the grid overlay and Calibration only after the next Send', () => {
    const session = sessionWithMap()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 140, y: 140 } }] }).createdId!
    session.dispatch({ type: 'send' })
    const sent = session.playerModel()

    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    session.dispatch({ type: 'addArea', name: 'Vault', shapes: [] })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 140, y: 280 } })
    session.dispatch({ type: 'rotateTableViewRect', rotation: 90 })
    session.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })

    expect(session.playerModel()).toEqual(sent)

    session.dispatch({ type: 'send' })
    const now = session.playerModel()!
    expect(now.areas.map((a) => a.fogged)).toEqual([false, true])
    expect(now.tableViewRect.rotation).toBe(90)
    expect(now.gridOverlay).toBe(true)
    expect(now.calibration.pixelsPerSquare).toBe(100)
  })

  it('keeps showing players the Map Sent when another Map is imported, until the next Send (ADR-0029)', () => {
    const session = sessionWithMap()
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'importImageMap', bytes: fakePng(700, 700) })

    expect(session.playerModel()!.map).toMatchObject({ width: 1400, height: 1400 })
    session.dispatch({ type: 'send' })
    expect(session.playerModel()!.map).toMatchObject({ width: 700, height: 700 })
  })


  it('blacks out the Table View window of an opened Project when told to, leaving everything unsent and nothing to undo', () => {
    const session = sessionWithMap()
    session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 140, y: 140 } }] })
    session.dispatch({ type: 'send' })
    const loaded = Session.load(session.save())

    loaded.dispatch({ type: 'blackOutTableViewWindow' })

    expect(loaded.playerModel()).toBeNull()
    expect(loaded.dmModel().unsent).toMatchObject({ nothingSent: true, count: 2 })
    expect(loaded.dmModel().canUndo).toBe(false)
    expect(Session.load(loaded.save()).playerModel()).toBeNull()
  })

  it('applies the display diagonal and resolution at once, without a Send', () => {
    const session = sessionWithMap()
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'setDisplay', diagonalCm: 80, widthPx: 3840, heightPx: 2160 })

    // 3840x2160 on an 80 cm diagonal is ~139.9 px per inch.
    expect(session.playerModel()?.display).toMatchObject({ diagonalCm: 80, widthPx: 3840, heightPx: 2160 })
    expect(session.playerModel()?.display.squarePx).toBeCloseTo(139.9, 1)
    expect(session.playerModel()?.tableViewRect.squaresAcross).toBeCloseTo(27.45, 2)
  })

  it('leaves the Table View rectangle where the DM put it', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 1200, y: 300 } })

    session.dispatch({ type: 'send' })

    expect(session.dmModel().tableViewRect.square).toEqual({ col: 12, row: 3 })
    expect(session.playerModel()?.tableViewRect.square).toEqual({ col: 12, row: 3 })
  })
})

describe('Effect Markers reach the Table View window live', () => {
  const labelsPlayersSee = (session: Session) => session.playerModel()!.effectMarkers.map((m) => m.label)

  function sentSession() {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'send' })
    return session
  }

  it('shows a new Effect Marker to players at once, without a Send', () => {
    const session = sentSession()

    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 205, y: 190 }, sizeFt: 20, label: 'Fireball' } })

    expect(session.playerModel()!.effectMarkers).toEqual([expect.objectContaining({ label: 'Fireball', origin: { x: 200, y: 200 }, radiusPx: 400 })])
  })

  it('shows moves, resizes, rotations, colour and label changes at once', () => {
    const session = sentSession()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 0, y: 0 }, sizeFt: 10 } }).createdId!

    session.dispatch({ type: 'updateEffectMarker', markerId, changes: { origin: { x: 300, y: 300 }, rotation: 180, sizeFt: 5, colour: '#00ff00', label: 'Wall' } })

    const [marker] = session.playerModel()!.effectMarkers
    expect(marker).toMatchObject({ origin: { x: 300, y: 300 }, rotation: 180, sizeFt: 5, colour: '#00ff00', label: 'Wall' })
    expect(marker).toEqual(session.dmModel().effectMarkers[0])
  })

  it('hides, shows and deletes an Effect Marker for players at once', () => {
    const session = sentSession()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10, label: 'Trap' } }).createdId!

    session.dispatch({ type: 'updateEffectMarker', markerId, changes: { hiddenFromPlayers: true } })
    expect(labelsPlayersSee(session)).toEqual([])

    session.dispatch({ type: 'updateEffectMarker', markerId, changes: { hiddenFromPlayers: false } })
    expect(labelsPlayersSee(session)).toEqual(['Trap'])

    session.dispatch({ type: 'removeEffectMarker', markerId })
    expect(labelsPlayersSee(session)).toEqual([])
  })

  it('shows Undo and Redo of an Effect Marker change at once', () => {
    const session = sentSession()
    const markerId = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10, label: 'Fire' } }).createdId!
    session.dispatch({ type: 'updateEffectMarker', markerId, changes: { label: 'Smoke' } })

    session.dispatch({ type: 'undo' })
    expect(labelsPlayersSee(session)).toEqual(['Fire'])
    session.dispatch({ type: 'undo' })
    expect(labelsPlayersSee(session)).toEqual([])
    session.dispatch({ type: 'redo' })
    expect(labelsPlayersSee(session)).toEqual(['Fire'])
  })

  it('leaves everything else on the Table View window as it was Sent', () => {
    const session = sentSession()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 200, y: 200 } }] }).createdId!
    session.dispatch({ type: 'send' })
    const sent = session.playerModel()!
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 300, y: 300 } })

    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10 } })

    expect({ ...session.playerModel()!, effectMarkers: [] }).toEqual(sent)
  })

  it('sizes Effect Markers on the Table View window by the Sent Calibration, so their feet match the players\' Squares', () => {
    const session = sentSession()
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })

    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 200, y: 200 }, sizeFt: 20 } })

    // Sent: 100 px per 5 ft Square is 20 px per foot. The unsent 50 px Squares make it 10 px per foot on the DM View.
    expect(session.playerModel()!.effectMarkers[0]).toMatchObject({ sizeFt: 20, origin: { x: 200, y: 200 }, radiusPx: 400 })
    expect(session.dmModel().effectMarkers[0]).toMatchObject({ radiusPx: 200 })

    session.dispatch({ type: 'send' })
    expect(session.playerModel()!.effectMarkers[0]).toMatchObject({ radiusPx: 200 })
  })

  it('shows no Effect Markers on a black Table View window; they appear with the first Map shown', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10, label: 'Fire' } })
    expect(session.playerModel()).toBeNull()

    session.dispatch({ type: 'send' })
    expect(labelsPlayersSee(session)).toEqual(['Fire'])

    session.dispatch({ type: 'blackOutTableViewWindow' })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10, label: 'Smoke' } })
    expect(session.playerModel()).toBeNull()

    session.dispatch({ type: 'send' })
    expect(labelsPlayersSee(session)).toEqual(['Fire', 'Smoke'])
  })
})

describe('centring the Table View rectangle', () => {
  it('is an Unsent Change: players see the new position only after Send', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'centreTableViewRect', centre: { x: 1500, y: 1200 } })

    // 19.9 x 11.2 Squares centred on (15, 12) starts near Square (5.05, 6.4).
    expect(session.dmModel().tableViewRect.square).toEqual({ col: 5, row: 6 })
    expect(session.playerModel()?.tableViewRect.square).toEqual({ col: 0, row: 0 })
    session.dispatch({ type: 'send' })
    expect(session.playerModel()?.tableViewRect.square).toEqual({ col: 5, row: 6 })
  })

  it('keeps the rotation and snaps to whole Squares', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'rotateTableViewRect', rotation: 90 })

    session.dispatch({ type: 'centreTableViewRect', centre: { x: 1050, y: 1030 } })

    // Rotated 90°, the Table View rectangle is ~11.2 Squares across and ~19.9 down, so centred on (10.5, 10.3) it starts near (4.9, 0.35).
    expect(session.dmModel().tableViewRect).toMatchObject({ rotation: 90, square: { col: 5, row: 0 } })
  })
})

describe('Unsent Changes', () => {
  const unsent = (session: Session) => session.dmModel().unsent
  const hallRect = { kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 200, y: 200 } } as const

  it('has none without a Map', () => {
    expect(new Session().dmModel().unsent).toMatchObject({ count: 0, nothingSent: false })
  })

  it('counts the Map plus every Area before the first Send, but no Effect Markers', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] }).createdId!
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 300, y: 300 }, sizeFt: 20 } })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 300, y: 300 }, sizeFt: 10, hiddenFromPlayers: true } })

    expect(unsent(session)).toEqual({ ...unsent(session), count: 2, nothingSent: true, areaIds: [hall], removed: 0 })
  })

  it('has none right after a Send', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] })
    session.dispatch({ type: 'send' })

    expect(unsent(session)).toEqual({
      count: 0,
      nothingSent: false,
      otherMapShown: false,
      areaIds: [],
      removed: 0,
      tokenIds: [],
      removedTokens: 0,
      clearings: false,
      fogEdge: false,
      calibration: false,
      mapPieces: false,
      tableViewRect: false,
      gridOverlay: false,
      backdrop: false,
      handouts: false,
    })
  })

  it('tags Areas that are new, revealed, hidden or reshaped since the last Send, but not renamed ones', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] }).createdId!
    const crypt = session.dispatch({ type: 'addArea', name: 'Crypt', shapes: [hallRect] }).createdId!
    const vault = session.dispatch({ type: 'addArea', name: 'Vault', shapes: [hallRect] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [vault], revealed: true })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    const cryptShape = session.dmModel().areas[1].shapes[0].id
    session.dispatch({ type: 'moveShapeCorner', areaId: crypt, shapeId: cryptShape, cornerIndex: 2, to: { x: 300, y: 300 } })
    session.dispatch({ type: 'renameArea', areaId: vault, name: 'Treasury' })
    const tower = session.dispatch({ type: 'addArea', name: 'Tower', shapes: [] }).createdId!
    expect(unsent(session)).toMatchObject({ count: 3, areaIds: [hall, crypt, tower] })

    session.dispatch({ type: 'setRevealed', areaIds: [vault], revealed: false })
    expect(unsent(session)).toMatchObject({ count: 4, areaIds: [hall, crypt, vault, tower] })
  })

  it('stops counting a change that is undone back to what players see', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] }).createdId!
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    expect(unsent(session).count).toBe(1)
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: false })
    expect(unsent(session).count).toBe(0)

    session.dispatch({ type: 'addShape', areaId: hall, shape: hallRect })
    expect(unsent(session).count).toBe(1)
    session.dispatch({ type: 'undo' })
    expect(unsent(session).count).toBe(0)
  })

  it('counts deleted Areas without tagging them', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] }).createdId!
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'removeArea', areaId: hall })

    expect(unsent(session)).toMatchObject({ count: 1, removed: 1, areaIds: [] })
  })

  it('never counts Effect Marker changes, since players already see them', () => {
    const session = sessionWith100pxGrid()
    const fireball = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 300, y: 300 }, sizeFt: 20 } }).createdId!
    const trap = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 300, y: 300 }, sizeFt: 10, hiddenFromPlayers: true } }).createdId!
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'line', origin: { x: 0, y: 0 }, sizeFt: 30 } })
    session.dispatch({ type: 'updateEffectMarker', markerId: fireball, changes: { origin: { x: 500, y: 500 }, sizeFt: 40, rotation: 90, colour: '#00ff00', label: 'Big' } })
    session.dispatch({ type: 'updateEffectMarker', markerId: fireball, changes: { hiddenFromPlayers: true } })
    session.dispatch({ type: 'updateEffectMarker', markerId: trap, changes: { hiddenFromPlayers: false } })
    session.dispatch({ type: 'removeEffectMarker', markerId: trap })

    expect(unsent(session)).toMatchObject({ count: 0, removed: 0 })
  })

  it('counts Table View rectangle moves, rotation, the Table View window grid overlay and Calibration', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 300, y: 300 } })
    expect(unsent(session)).toMatchObject({ count: 1, tableViewRect: true })

    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'rotateTableViewRect', rotation: 90 })
    // Rotating also re-centres the Table View rectangle; together they are one change.
    expect(unsent(session)).toMatchObject({ count: 1, tableViewRect: true })

    session.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
    expect(unsent(session)).toMatchObject({ count: 3, tableViewRect: true, gridOverlay: true, calibration: true })
  })

  it('does not count the DM View grid overlay or the display settings', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })
    session.dispatch({ type: 'setDisplay', diagonalCm: 80 })

    expect(unsent(session).count).toBe(0)
  })
})

describe('Revert to what players see', () => {
  const hallRect = { kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 200, y: 200 } } as const

  it('discards every Unsent Change so the DM View matches the last Send', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] }).createdId!
    session.dispatch({ type: 'send' })
    const sentDm = session.dmModel()

    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    session.dispatch({ type: 'addArea', name: 'Crypt', shapes: [hallRect] })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 300, y: 300 } })
    session.dispatch({ type: 'rotateTableViewRect', rotation: 90 })
    session.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })

    session.dispatch({ type: 'revert' })

    const dm = session.dmModel()
    expect(dm.unsent.count).toBe(0)
    expect(dm.areas).toEqual([{ id: hall, name: 'Hall', revealed: false, inverse: false, shapes: sentDm.areas[0].shapes }])
    expect(dm.calibration).toEqual({ pixelsPerSquare: 100, offsetX: 0, offsetY: 0 })
    expect(dm.tableViewRect).toEqual(sentDm.tableViewRect)
    expect(dm.gridOverlay.player).toBe(false)
  })

  it('can be undone, restoring the discarded changes including reveals and the Table View rectangle, and redone', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    session.dispatch({ type: 'addArea', name: 'Crypt', shapes: [hallRect] })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 300, y: 300 } })
    session.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })
    const beforeRevert = session.dmModel()

    session.dispatch({ type: 'revert' })
    session.dispatch({ type: 'undo' })

    expect({ ...session.dmModel(), canRedo: false }).toEqual({ ...beforeRevert, canRedo: false })
    expect(session.dmModel().unsent.count).toBe(4)
    expect(session.dmModel().canRedo).toBe(true)

    session.dispatch({ type: 'redo' })
    expect(session.dmModel().unsent.count).toBe(0)

    // Undo before the Revert still steps back through ordinary prep edits.
    session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().areas.map((a) => a.name)).toEqual(['Hall'])
    expect(session.dmModel().areas[0].revealed).toBe(true)
  })

  it('does nothing, and adds no undo step, when there is nothing to revert', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'revert' })
    // The only undo step is still setting the Calibration.
    session.dispatch({ type: 'undo' })

    expect(session.dmModel().calibration.pixelsPerSquare).toBe(70)
    expect(session.dmModel().canUndo).toBe(false)
  })

  it('keeps Area names, which players never see', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'renameArea', areaId: hall, name: 'Great hall' })
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })

    session.dispatch({ type: 'revert' })

    expect(session.dmModel().areas).toEqual([expect.objectContaining({ id: hall, name: 'Great hall', revealed: false })])
  })

  it('leaves Effect Markers as they are: added, changed, shown and deleted since the Send', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] }).createdId!
    const fire = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 300, y: 300 }, sizeFt: 20 } }).createdId!
    const smoke = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 600, y: 600 }, sizeFt: 20 } }).createdId!
    const trap = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 300, y: 300 }, sizeFt: 10, hiddenFromPlayers: true } }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'removeEffectMarker', markerId: fire })
    session.dispatch({ type: 'updateEffectMarker', markerId: smoke, changes: { origin: { x: 800, y: 800 }, label: 'Cloud' } })
    session.dispatch({ type: 'updateEffectMarker', markerId: trap, changes: { hiddenFromPlayers: false } })
    const wall = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'line', origin: { x: 0, y: 0 }, sizeFt: 30 } }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    const markersBefore = session.dmModel().effectMarkers
    const playerBefore = session.playerModel()

    session.dispatch({ type: 'revert' })

    expect(session.dmModel().unsent.count).toBe(0)
    expect(session.dmModel().effectMarkers).toEqual(markersBefore)
    expect(session.dmModel().effectMarkers.map((m) => m.id)).toEqual([smoke, trap, wall])
    expect(session.playerModel()).toEqual(playerBefore)
  })

  it('brings back an Area deleted since the Send, keeping the Area names given since', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] }).createdId!
    const crypt = session.dispatch({ type: 'addArea', name: 'Crypt', shapes: [hallRect] }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'removeArea', areaId: hall })
    session.dispatch({ type: 'renameArea', areaId: crypt, name: 'Old crypt' })
    expect(session.dmModel().unsent.count).toBe(1)

    session.dispatch({ type: 'revert' })

    const dm = session.dmModel()
    expect(dm.unsent.count).toBe(0)
    expect(dm.areas.map((a) => [a.id, a.name])).toEqual([
      [hall, 'Hall'],
      [crypt, 'Old crypt'],
    ])
  })

  it('does nothing before the first Send', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] })

    session.dispatch({ type: 'revert' })

    expect(session.dmModel().areas).toHaveLength(1)
  })

  it('restores the saved last Send after loading a Project with Unsent Changes', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [hallRect] }).createdId!
    session.dispatch({ type: 'send' })
    const sentDm = session.dmModel()
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    session.dispatch({ type: 'addArea', name: 'Crypt', shapes: [hallRect] })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 300, y: 300 } })
    const loaded = Session.load(session.save())
    expect(loaded.dmModel().unsent.count).toBeGreaterThan(0)

    loaded.dispatch({ type: 'revert' })

    const dm = loaded.dmModel()
    expect(dm.unsent.count).toBe(0)
    expect(dm.areas).toEqual(sentDm.areas)
    expect(dm.tableViewRect).toEqual(sentDm.tableViewRect)
    expect(dm.calibration).toEqual(sentDm.calibration)
  })
})

describe('Inverse Areas', () => {
  const building = { kind: 'rectangle', from: { x: 200, y: 200 }, to: { x: 600, y: 600 } } as const

  function sessionWithOutside() {
    const session = sessionWith100pxGrid()
    const outside = session.dispatch({ type: 'addArea', name: 'Outside', shapes: [building], inverse: true }).createdId!
    return { session, outside }
  }

  it('creates an Inverse Area when asked, and a normal Area otherwise', () => {
    const { session } = sessionWithOutside()
    session.dispatch({ type: 'addArea', name: 'Tavern', shapes: [building] })

    expect(session.dmModel().areas.map((a) => [a.name, a.inverse])).toEqual([
      ['Outside', true],
      ['Tavern', false],
    ])
    expect(playerSees(session).areas.map((a) => a.inverse)).toEqual([true, false])
  })

  it('toggles Inverse on an existing Area, as an undoable prep edit', () => {
    const session = sessionWith100pxGrid()
    const area = session.dispatch({ type: 'addArea', name: 'Outside', shapes: [building] }).createdId!

    session.dispatch({ type: 'setAreaInverse', areaId: area, inverse: true })
    expect(session.dmModel().areas[0].inverse).toBe(true)

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().areas[0].inverse).toBe(false)
    session.dispatch({ type: 'redo' })
    expect(session.dmModel().areas[0].inverse).toBe(true)
  })

  it('refuses to toggle an Area that does not exist', () => {
    const session = sessionWith100pxGrid()
    expect(() => session.dispatch({ type: 'setAreaInverse', areaId: 'area-99', inverse: true })).toThrow(/No Area/)
  })

  it('is an Unsent Change: players see the Area inverted only after Send', () => {
    const session = sessionWith100pxGrid()
    const area = session.dispatch({ type: 'addArea', name: 'Outside', shapes: [building] }).createdId!
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'setAreaInverse', areaId: area, inverse: true })
    expect(session.dmModel().unsent).toMatchObject({ count: 1, areaIds: [area] })
    expect(session.playerModel()!.areas[0].inverse).toBe(false)

    session.dispatch({ type: 'setAreaInverse', areaId: area, inverse: false })
    expect(session.dmModel().unsent.count).toBe(0)
  })

  it('goes back to what players see on Revert', () => {
    const session = sessionWith100pxGrid()
    const area = session.dispatch({ type: 'addArea', name: 'Outside', shapes: [building] }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'setAreaInverse', areaId: area, inverse: true })

    session.dispatch({ type: 'revert' })

    expect(session.dmModel().areas[0].inverse).toBe(false)
  })

  it('is saved in the Project file', () => {
    const { session } = sessionWithOutside()
    session.dispatch({ type: 'send' })

    const loaded = Session.load(session.save())

    expect(loaded.dmModel().areas[0].inverse).toBe(true)
    expect(loaded.playerModel()!.areas[0].inverse).toBe(true)
    expect(loaded.dmModel().unsent.count).toBe(0)
  })

  it('opens Projects saved before Inverse Areas existed with normal Areas and nothing unsent', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'addArea', name: 'Hall', shapes: [building] })
    session.dispatch({ type: 'send' })
    const files = format11Files(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    for (const area of [...json.state.prep.areas, ...json.state.sent.areas]) delete area.inverse
    json.formatVersion = 3
    files['project.json'] = strToU8(JSON.stringify(json))

    const loaded = Session.load(zipSync(files))

    expect(loaded.dmModel().areas[0].inverse).toBe(false)
    expect(loaded.playerModel()!.areas[0].inverse).toBe(false)
    expect(loaded.dmModel().unsent.count).toBe(0)
  })
})

describe('Backdrop', () => {
  const RED = [200, 0, 0, 255]
  const GREEN = [0, 200, 0, 255]
  const BLUE = [0, 0, 200, 255]

  /** A 20 x 20 copy of a 2000 px Map: red outer ring, green second ring, blue inside. */
  function ringPixels() {
    const rgba = new Uint8Array(20 * 20 * 4)
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) {
        const ring = Math.min(x, y, 19 - x, 19 - y)
        rgba.set(ring === 0 ? RED : ring === 1 ? GREEN : BLUE, (y * 20 + x) * 4)
      }
    }
    return { width: 20, height: 20, rgba }
  }

  function provide(session: Session) {
    session.dispatch({ type: 'provideMapPixels', imageId: session.dmModel().map!.pieces[0].imageId, pixels: ringPixels() })
  }

  /** 100 px Squares, so the ring is the red one; Map pixels provided. */
  function sessionWithBackdrop() {
    const session = sessionWith100pxGrid()
    provide(session)
    return session
  }

  it('is sampled from the Map edge once the Map pixels arrive, without an undo step', () => {
    const session = sessionWith100pxGrid()
    expect(session.dmModel().backdrop).toEqual({ colour: null, custom: false })
    expect(session.dmModel().mapPixelsNeeded).toHaveLength(1)
    const canUndo = session.dmModel().canUndo

    provide(session)
    expect(session.dmModel().backdrop).toEqual({ colour: '#c80000', custom: false })
    expect(session.dmModel().mapPixelsNeeded).toEqual([])
    expect(session.dmModel().canUndo).toBe(canUndo)
    expect(playerSees(session).backdropColour).toBe('#c80000')
  })

  it('ignores pixels of another Map image', () => {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'provideMapPixels', imageId: 'map-other', pixels: ringPixels() })
    expect(session.dmModel().backdrop.colour).toBeNull()
    expect(session.dmModel().mapPixelsNeeded).toHaveLength(1)
  })

  it('is sampled again after Grid calibration, as part of that undo step', () => {
    const session = sessionWithBackdrop()
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 200, offsetX: 0, offsetY: 0 } })
    // The ring is now two copy pixels wide: red and green, by area.
    expect(session.dmModel().backdrop.colour).toBe('#6a5e00')
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().backdrop.colour).toBe('#c80000')
  })

  it('keeps a colour the DM picked through Grid calibration, until Reset samples it again', () => {
    const session = sessionWithBackdrop()
    session.dispatch({ type: 'setBackdropColour', colour: '#336699' })
    expect(session.dmModel().backdrop).toEqual({ colour: '#336699', custom: true })
    session.dispatch({ type: 'calibrateFromMapSize', a: 10, b: 10 })
    expect(session.dmModel().backdrop.colour).toBe('#336699')

    session.dispatch({ type: 'resetBackdropColour' })
    expect(session.dmModel().backdrop).toEqual({ colour: '#6a5e00', custom: false })
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().backdrop).toEqual({ colour: '#336699', custom: true })
    session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().backdrop).toEqual({ colour: '#c80000', custom: false })
  })

  it('refuses a colour that is not #rrggbb, and a Reset before the Map pixels arrive', () => {
    const session = sessionWith100pxGrid()
    expect(() => session.dispatch({ type: 'setBackdropColour', colour: 'red' })).toThrow(/#rrggbb/)
    expect(() => session.dispatch({ type: 'resetBackdropColour' })).toThrow(/loading/)
  })

  it('reaches players only on Send, as one Unsent Change, and Revert brings back the Sent colour', () => {
    const session = sessionWithBackdrop()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'setBackdropColour', colour: '#336699' })
    expect(session.dmModel().unsent).toMatchObject({ count: 1, backdrop: true })
    expect(session.playerModel()!.backdropColour).toBe('#c80000')

    session.dispatch({ type: 'revert' })
    expect(session.dmModel().backdrop).toEqual({ colour: '#c80000', custom: false })
    expect(session.dmModel().unsent.count).toBe(0)

    session.dispatch({ type: 'setBackdropColour', colour: '#336699' })
    expect(playerSees(session).backdropColour).toBe('#336699')
    expect(session.dmModel().unsent.count).toBe(0)
  })

  it('is saved with the Project; the pixels are not, so a loaded Project asks for them again', () => {
    const session = sessionWithBackdrop()
    session.dispatch({ type: 'setBackdropColour', colour: '#336699' })
    session.dispatch({ type: 'send' })

    const loaded = Session.load(session.save())
    expect(loaded.dmModel().backdrop).toEqual({ colour: '#336699', custom: true })
    expect(loaded.playerModel()!.backdropColour).toBe('#336699')
    expect(loaded.dmModel().mapPixelsNeeded).toHaveLength(1)
    provide(loaded)
    expect(loaded.dmModel().backdrop.colour).toBe('#336699')
  })

  /** A format 5 Project (no Backdrop saved), Sent, then optionally recalibrated, as it reads back. */
  function format5Project(recalibrate: boolean) {
    const session = sessionWith100pxGrid()
    session.dispatch({ type: 'send' })
    if (recalibrate) session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 200, offsetX: 0, offsetY: 0 } })
    const files = format11Files(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    expect(json.state.prep.backdrop).toBeUndefined()
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 5 }))
    return Session.load(zipSync(files))
  }

  it('samples one for a format 5 Project on load, for the DM View and the last Send, with nothing unsent', () => {
    const loaded = format5Project(false)
    provide(loaded)
    expect(loaded.dmModel().backdrop.colour).toBe('#c80000')
    expect(loaded.playerModel()!.backdropColour).toBe('#c80000')
    expect(loaded.dmModel().unsent.count).toBe(0)
  })

  it('samples the last Send of a format 5 Project with the Calibration players saw', () => {
    const loaded = format5Project(true)
    provide(loaded)
    expect(loaded.dmModel().backdrop.colour).toBe('#6a5e00')
    expect(loaded.playerModel()!.backdropColour).toBe('#c80000')
  })

  it('starts unsampled for a new Map image, and keeps the pixels when the same image is imported again', () => {
    const session = sessionWithBackdrop()
    session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000) })
    expect(session.dmModel().mapPixelsNeeded).toEqual([])
    expect(session.dmModel().backdrop).toEqual({ colour: '#c80000', custom: false })

    session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000) })
    expect(session.dmModel().mapPixelsNeeded).toHaveLength(1)
    expect(session.dmModel().backdrop.colour).toBeNull()
  })
})

describe('starting a new Project', () => {
  it('is empty and keeps the Table Display settings', () => {
    const old = sessionWithMap()
    old.dispatch({ type: 'setDisplay', diagonalCm: 81, widthPx: 3840, heightPx: 2160 })
    old.dispatch({ type: 'send' })

    const fresh = old.emptyProject()

    expect(fresh.dmModel().maps).toEqual([])
    expect(fresh.dmModel().projectName).toBe('Untitled')
    expect(fresh.dmModel().display).toMatchObject({ diagonalCm: 81, widthPx: 3840, heightPx: 2160 })
    expect(fresh.playerModel()).toBeNull()
  })
})
