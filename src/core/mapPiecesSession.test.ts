import { zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Session } from './session'
import type { MapInfo, TableViewWindowModel } from './types'
import type { StatBlock } from './library'
import { fakeDd2vtt, fakePng, fakeWebp, format11Files } from './testing'

/** Sends, then returns what the Table View window shows. */
function playerSees(session: Session): TableViewWindowModel {
  session.dispatch({ type: 'send' })
  return session.playerModel()!
}

/** A 2000 x 2000 px Map, "Crypt", with 100 px Squares from its top-left corner. */
function cryptWith100pxGrid() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  return session
}

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }

/** A 500 x 1000 px Dungeondraft export with 50 px Squares: 10 x 20 Squares. */
const towerDd2vtt = () => fakeDd2vtt({ width: 500, height: 1000, pixelsPerGrid: 50 })

describe('Map Pieces (ADR-0017)', () => {
  it('lines up a Map Piece with other pixels per Square on the one Grid, and players see both at Table Scale', () => {
    const session = cryptWith100pxGrid()
    const tower = session.dispatch({ type: 'addMapPiece', format: 'dd2vtt', bytes: towerDd2vtt(), name: 'Tower' }).createdId

    const player = playerSees(session)
    const [crypt, added] = player.map!.pieces
    expect(player.map!.pieces.map((p) => p.name)).toEqual(['Crypt', 'Tower'])
    // Its 50 px Squares are drawn at the Grid's 100 px, just right of the Map and level with its top.
    expect(added).toMatchObject({ id: tower, scale: 2, bounds: { x: 2000, y: 0, width: 1000, height: 2000 } })
    expect(player.map).toMatchObject({ x: 0, y: 0, width: 3000, height: 2000 })
    // One Square of either image is one inch on the glass.
    expect(player.display.scale * added.scale * 50).toBeCloseTo(player.display.squarePx)
    expect(player.display.scale * crypt.scale * 100).toBeCloseTo(player.display.squarePx)
  })
  it('puts a new Map Piece’s top edge level with the Map’s top, or as little above it as whole Squares allow, never below', () => {
    const session = new Session()
    session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
    // Grid lines 40 px below the Map top: the nearest one is below it, the next is 60 px above.
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 40, offsetY: 40 } })
    session.dispatch({ type: 'addMapPiece', format: 'image', bytes: fakeWebp(1000, 1000), name: 'Yard' })

    const yard = session.dmModel().map!.pieces[1]
    expect(yard.bounds).toMatchObject({ x: 2040, y: -60 })
  })
  it('names the images of the open Map for the Table View window to load ahead, and nothing else of it (#517)', () => {
    const session = new Session()
    expect(session.openMapImages()).toEqual([])
    session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addMap', bytes: fakePng(600, 400), name: 'Cave' })
    session.dispatch({ type: 'addMapPiece', format: 'image', bytes: fakeWebp(500, 1000), name: 'Yard' })

    const [cave, yard] = session.dmModel().map!.pieces
    expect(session.openMapImages()).toEqual([{ imageId: cave.imageId, mime: 'image/png' }, { imageId: yard.imageId, mime: 'image/webp' }])
  })
  it('keeps a new Map Piece from players until Send, as one Unsent Change, and Revert takes it away', () => {
    const session = cryptWith100pxGrid()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addMapPiece', format: 'dd2vtt', bytes: towerDd2vtt(), name: 'Tower' })

    expect(session.playerModel()!.map!.pieces.map((p) => p.name)).toEqual(['Crypt'])
    expect(session.playerModel()!.map!.width).toBe(2000)
    expect(session.dmModel().unsent).toMatchObject({ count: 1, mapPieces: true })

    session.dispatch({ type: 'revert' })
    expect(session.dmModel().map!.pieces.map((p) => p.name)).toEqual(['Crypt'])
    expect(session.dmModel().unsent.count).toBe(0)
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().map!.pieces.map((p) => p.name)).toEqual(['Crypt', 'Tower'])

    expect(playerSees(session).map!.pieces.map((p) => p.name)).toEqual(['Crypt', 'Tower'])
    expect(session.dmModel().unsent.count).toBe(0)
  })
  it('moves a Map Piece in whole Squares, leaving Areas, Tokens and Effect Markers where they are on the Grid', () => {
    const session = cryptWith100pxGrid()
    const tower = session.dispatch({ type: 'addMapPiece', format: 'dd2vtt', bytes: towerDd2vtt(), name: 'Tower' }).createdId!
    session.dispatch({ type: 'addArea', name: 'Stairs', shapes: [{ kind: 'rectangle', from: { x: 2000, y: 0 }, to: { x: 2300, y: 300 } }] })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 2150, y: 150 } })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 2100, y: 100 }, sizeFt: 10 } })
    const before = session.dmModel()

    session.dispatch({ type: 'moveMapPiece', mapPieceId: tower, col: 22.4, row: -3 })
    const moved = session.dmModel()
    expect(moved.map!.pieces[1]).toMatchObject({ col: 22, row: -3, bounds: { x: 2200, y: -300, width: 1000, height: 2000 } })
    // The Map edge takes in the moved piece; the gap between the two shows the Backdrop.
    expect(moved.map).toMatchObject({ x: 0, y: -300, width: 3200, height: 2300 })
    expect(moved.areas).toEqual(before.areas)
    expect(moved.tokens).toEqual(before.tokens)
    expect(moved.effectMarkers).toEqual(before.effectMarkers)

    session.dispatch({ type: 'removeMapPiece', mapPieceId: tower })
    const removed = session.dmModel()
    expect(removed.map).toMatchObject({ x: 0, y: 0, width: 2000, height: 2000 })
    expect(removed.areas).toEqual(before.areas)
    expect(removed.tokens).toEqual(before.tokens)
    expect(removed.effectMarkers).toEqual(before.effectMarkers)

    session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().map!.pieces[1]).toMatchObject({ col: 20, row: 0 })
  })

  it('keeps at least one Map Piece', () => {
    const session = cryptWith100pxGrid()
    const crypt = session.dmModel().map!.pieces[0].id
    expect(() => session.dispatch({ type: 'removeMapPiece', mapPieceId: crypt })).toThrow(/at least one/)
  })
  it('turns a Map Piece in steps of 90° about its middle, staying on whole Squares', () => {
    const session = cryptWith100pxGrid()
    const tower = session.dispatch({ type: 'addMapPiece', format: 'dd2vtt', bytes: towerDd2vtt(), name: 'Tower' }).createdId!
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'turnMapPiece', mapPieceId: tower, rotation: 90 })
    expect(session.dmModel().map!.pieces[1]).toMatchObject({ rotation: 90, col: 35, row: 5, bounds: { x: 1500, y: 500, width: 2000, height: 1000 } })
    expect(session.dmModel().unsent).toMatchObject({ mapPieces: true })

    session.dispatch({ type: 'turnMapPiece', mapPieceId: tower, rotation: 180 })
    expect(session.dmModel().map!.pieces[1].bounds).toEqual({ x: 2000, y: 0, width: 1000, height: 2000 })
    expect(() => session.dispatch({ type: 'turnMapPiece', mapPieceId: tower, rotation: 45 as 90 })).toThrow(/90°/)
  })

  it('moves and turns a Map Piece in one undo step, landing where it is told', () => {
    const session = cryptWith100pxGrid()
    const tower = session.dispatch({ type: 'addMapPiece', format: 'dd2vtt', bytes: towerDd2vtt(), name: 'Tower' }).createdId!

    session.dispatch({ type: 'moveMapPiece', mapPieceId: tower, col: 40, row: 6, rotation: 90 })
    expect(session.dmModel().map!.pieces[1]).toMatchObject({ rotation: 90, col: 40, row: 6, bounds: { x: 2000, y: 600, width: 2000, height: 1000 } })

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().map!.pieces[1]).toMatchObject({ rotation: 0, col: 20, row: 0 })
    expect(() => session.dispatch({ type: 'moveMapPiece', mapPieceId: tower, col: 0, row: 0, rotation: 45 as 90 })).toThrow(/90°/)
  })

  it('draws the newest Map Piece on top until the DM brings another to the front or sends it to the back', () => {
    const session = cryptWith100pxGrid()
    session.dispatch({ type: 'send' })
    const crypt = session.dmModel().map!.pieces[0].id
    const tower = session.dispatch({ type: 'addMapPiece', format: 'dd2vtt', bytes: towerDd2vtt(), name: 'Tower' }).createdId!
    const names = () => session.dmModel().map!.pieces.map((p) => p.name)
    expect(names()).toEqual(['Crypt', 'Tower'])

    session.dispatch({ type: 'reorderMapPiece', mapPieceId: crypt, to: 'front' })
    expect(names()).toEqual(['Tower', 'Crypt'])
    session.dispatch({ type: 'reorderMapPiece', mapPieceId: crypt, to: 'back' })
    expect(names()).toEqual(['Crypt', 'Tower'])
    session.dispatch({ type: 'reorderMapPiece', mapPieceId: tower, to: 'back' })
    expect(names()).toEqual(['Tower', 'Crypt'])
    session.dispatch({ type: 'undo' })
    expect(names()).toEqual(['Crypt', 'Tower'])
  })
  it('saves every Map Piece with its image, Calibration, position, turn and order, and reopens them', () => {
    const session = cryptWith100pxGrid()
    const tower = session.dispatch({ type: 'addMapPiece', format: 'dd2vtt', bytes: towerDd2vtt(), name: 'Tower' }).createdId!
    const yard = session.dispatch({ type: 'addMapPiece', format: 'image', bytes: fakeWebp(600, 400, 7), name: 'Yard' }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'turnMapPiece', mapPieceId: tower, rotation: 270 })
    session.dispatch({ type: 'moveMapPiece', mapPieceId: yard, col: -6, row: 4 })
    session.dispatch({ type: 'setCalibration', mapPieceId: yard, calibration: { pixelsPerSquare: 60, offsetX: 10, offsetY: 20 } })
    session.dispatch({ type: 'reorderMapPiece', mapPieceId: yard, to: 'back' })

    const loaded = Session.load(session.save())

    expect(loaded.dmModel().map).toEqual(session.dmModel().map)
    expect(loaded.playerModel()).toEqual(session.playerModel())
    expect(loaded.dmModel().unsent).toEqual(session.dmModel().unsent)
    expect(loaded.dmModel().map!.pieces.map((p) => [p.name, p.rotation, p.calibration.pixelsPerSquare])).toEqual([
      ['Yard', 0, 60],
      ['Crypt', 0, 100],
      ['Tower', 270, 50],
    ])
    for (const piece of loaded.dmModel().map!.pieces) expect(loaded.mapImageBytes(piece.imageId)).toEqual(session.mapImageBytes(piece.imageId))
  })

  it('opens a Project saved with one Map image as a Map of one Map Piece, with nothing moved and nothing unsent', () => {
    const session = cryptWith100pxGrid()
    session.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 300, y: 200 } }] })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 25, offsetY: 0 } })
    const files = format11Files(session.save())
    expect(Object.keys(files)).toContain('map.png')

    const loaded = Session.load(zipSync(files))

    // An old file has no Map Piece ids, so the one Map Piece gets a new id; everything else reads back as it was.
    const withoutPieceIds = <M extends { map: MapInfo | null }>(model: M) => ({ ...model, map: { ...model.map!, pieces: model.map!.pieces.map(({ id: _id, ...p }) => p) } })
    expect(withoutPieceIds(loaded.dmModel())).toEqual(withoutPieceIds({ ...session.dmModel(), canUndo: false }))
    expect(withoutPieceIds(loaded.playerModel()!)).toEqual(withoutPieceIds(session.playerModel()!))
    expect(loaded.dmModel().map).toMatchObject({ x: 0, y: 0, width: 2000, height: 2000 })
    expect(loaded.dmModel().map!.pieces).toEqual([
      expect.objectContaining({ name: 'Crypt', col: 0, row: 0, rotation: 0, scale: 1, calibration: { pixelsPerSquare: 50, offsetX: 25, offsetY: 0 } }),
    ])
    expect(loaded.playerModel()!.map!.pieces[0].calibration).toEqual({ pixelsPerSquare: 100, offsetX: 0, offsetY: 0 })
    expect(loaded.dmModel().unsent).toMatchObject({ count: 1, calibration: true, mapPieces: false })
  })
  it('gives an added image the Grid’s pixels per Square, and calibrating it scales it to the Grid while the Grid stays', () => {
    const session = cryptWith100pxGrid()
    const yard = session.dispatch({ type: 'addMapPiece', format: 'image', bytes: fakeWebp(600, 400), name: 'Yard' }).createdId!
    expect(session.dmModel().map!.pieces[1]).toMatchObject({ scale: 1, bounds: { x: 2000, y: 0, width: 600, height: 400 } })

    // Two Grid corners of the yard's own 50 px Squares, three Squares apart, clicked on the Map: the first is on the yard.
    session.dispatch({ type: 'calibrateFromCorners', a: { x: 2010, y: 20 }, b: { x: 2160, y: 170 }, squares: 3 })

    const dm = session.dmModel()
    expect(dm.calibration).toEqual({ pixelsPerSquare: 100, offsetX: 0, offsetY: 0 })
    expect(dm.map!.pieces[0]).toMatchObject({ scale: 1, bounds: { x: 0, y: 0, width: 2000, height: 2000 } })
    // Twice the size now, its middle kept as near as whole Squares allow, a corner of its Squares on a Grid intersection.
    expect(dm.map!.pieces[1]).toMatchObject({ id: yard, calibration: { pixelsPerSquare: 50, offsetX: 10, offsetY: 20 }, scale: 2, col: 17, row: -2 })
    expect(dm.map!.pieces[1].bounds).toEqual({ x: 1680, y: -240, width: 1200, height: 800 })

    session.dispatch({ type: 'calibrateFromMapSize', mapPieceId: yard, a: 12, b: 8 })
    expect(session.dmModel().map!.pieces[1]).toMatchObject({ calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 }, scale: 2 })
  })

  it('asks which Map Piece to calibrate when the Map has several and none is named or clicked', () => {
    const session = cryptWith100pxGrid()
    session.dispatch({ type: 'addMapPiece', format: 'image', bytes: fakeWebp(600, 400), name: 'Yard' })

    expect(() => session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })).toThrow(/Pick the Map Piece/)
    expect(() => session.dispatch({ type: 'calibrateFromCorners', a: { x: 5000, y: 20 }, b: { x: 5150, y: 170 }, squares: 3 })).toThrow(/Pick the Map Piece/)
  })
  describe('Backdrop', () => {
    /** A `size` x `size` copy of an image: a ring of `ring` one copy pixel wide around `inside`. */
    function ringPixels(size: number, ring: number[], inside: number[]) {
      const rgba = new Uint8Array(size * size * 4)
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rgba.set(Math.min(x, y, size - 1 - x, size - 1 - y) === 0 ? ring : inside, (y * size + x) * 4)
      return { width: size, height: size, rgba }
    }
    const RED = [200, 0, 0, 255]
    const BLUE = [0, 0, 200, 255]
    const GREY = [90, 90, 90, 255]

    function provide(session: Session, name: string, pixels: ReturnType<typeof ringPixels>) {
      const piece = session.dmModel().map!.pieces.find((p) => p.name === name)!
      session.dispatch({ type: 'provideMapPixels', imageId: piece.imageId, pixels })
    }

    /** The Crypt's outer Squares are red; a 1000 px Yard with the Grid's 100 px Squares, outer Squares blue, is added. */
    function cryptAndYard() {
      const session = cryptWith100pxGrid()
      provide(session, 'Crypt', ringPixels(20, RED, GREY))
      expect(session.dmModel().backdrop.colour).toBe('#c80000')
      session.dispatch({ type: 'addMapPiece', format: 'image', bytes: fakeWebp(1000, 1000), name: 'Yard' })
      return session
    }

    it('averages the outermost Squares of every Map Piece, by area, once the new Map Piece’s pixels arrive', () => {
      const session = cryptAndYard()
      const yardImage = session.dmModel().map!.pieces[1].imageId
      expect(session.dmModel().mapPixelsNeeded).toEqual([yardImage])
      expect(session.dmModel().backdrop.colour).toBe('#c80000')

      provide(session, 'Yard', ringPixels(10, BLUE, GREY))
      // 760,000 px of red ring on the Crypt and 360,000 px of blue on the Yard.
      expect(session.dmModel().backdrop).toEqual({ colour: '#880040', custom: false })
      expect(session.dmModel().mapPixelsNeeded).toEqual([])

      session.dispatch({ type: 'undo' })
      expect(session.dmModel().backdrop.colour).toBe('#c80000')
    })

    it('follows the Map Pieces present through undo and redo, though the new Map Piece’s pixels arrive steps later', () => {
      const session = cryptAndYard()
      const yard = session.dmModel().map!.pieces[1]
      session.dispatch({ type: 'moveMapPiece', mapPieceId: yard.id, col: yard.col + 1, row: yard.row })
      provide(session, 'Yard', ringPixels(10, BLUE, GREY))
      expect(session.dmModel().backdrop.colour).toBe('#880040')

      // Undoing the move leaves the Yard on the Map, so its blue still counts.
      session.dispatch({ type: 'undo' })
      expect(session.dmModel().backdrop.colour).toBe('#880040')
      session.dispatch({ type: 'undo' })
      expect(session.dmModel().backdrop.colour).toBe('#c80000')
      session.dispatch({ type: 'redo' })
      expect(session.dmModel().backdrop.colour).toBe('#880040')
      session.dispatch({ type: 'redo' })
      expect(session.dmModel().backdrop.colour).toBe('#880040')

      session.dispatch({ type: 'removeMapPiece', mapPieceId: yard.id })
      expect(session.dmModel().backdrop.colour).toBe('#c80000')
      session.dispatch({ type: 'undo' })
      expect(session.dmModel().backdrop.colour).toBe('#880040')
      session.dispatch({ type: 'redo' })
      expect(session.dmModel().backdrop.colour).toBe('#c80000')
    })

    it('keeps a colour the DM picked when a Map Piece is added', () => {
      const session = cryptWith100pxGrid()
      provide(session, 'Crypt', ringPixels(20, RED, GREY))
      session.dispatch({ type: 'setBackdropColour', colour: '#336699' })
      session.dispatch({ type: 'addMapPiece', format: 'image', bytes: fakeWebp(1000, 1000), name: 'Yard' })
      provide(session, 'Yard', ringPixels(10, BLUE, GREY))

      expect(session.dmModel().backdrop).toEqual({ colour: '#336699', custom: true })
    })
  })
  it('adds a Map of one Map Piece on Import Map, while players keep seeing the Map Sent until the next Send (ADR-0029)', () => {
    const session = cryptWith100pxGrid()
    session.dispatch({ type: 'addMapPiece', format: 'dd2vtt', bytes: towerDd2vtt(), name: 'Tower' })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'importImageMap', bytes: fakePng(800, 600), name: 'Inn' })

    expect(session.dmModel().map!.pieces.map((p) => p.name)).toEqual(['Inn'])
    expect(session.playerModel()!.map!.pieces.map((p) => p.name)).toEqual(['Crypt', 'Tower'])
  })

  it('refuses a Map Piece before there is a Map', () => {
    expect(() => new Session().dispatch({ type: 'addMapPiece', format: 'image', bytes: fakePng(10, 10) })).toThrow(/Import a Map first/)
  })

  it('fits the whole Map, every Map Piece, on the Table Display with Fit Map', () => {
    const session = cryptWith100pxGrid()
    session.dispatch({ type: 'addMapPiece', format: 'dd2vtt', bytes: towerDd2vtt(), name: 'Tower' })

    session.dispatch({ type: 'fitTableViewRectToMap' })

    const r = session.dmModel().tableViewRect.mapRect
    expect(r.x + r.width / 2).toBeCloseTo(1500)
    expect(r.y + r.height / 2).toBeCloseTo(1000)
    expect(r.width).toBeGreaterThanOrEqual(3000)
  })
  it('reads Grid corners clicked on a turned Map Piece in its own image’s pixels', () => {
    const session = cryptWith100pxGrid()
    const yard = session.dispatch({ type: 'addMapPiece', format: 'image', bytes: fakeWebp(600, 400), name: 'Yard' }).createdId!
    session.dispatch({ type: 'turnMapPiece', mapPieceId: yard, rotation: 90 })
    expect(session.dmModel().map!.pieces[1]).toMatchObject({ col: 25, row: -1 })

    // Image pixels (10, 20) and (160, 170), turned a quarter clockwise about Map point (2500, -100).
    session.dispatch({ type: 'calibrateFromCorners', mapPieceId: yard, a: { x: 2480, y: -90 }, b: { x: 2330, y: 60 }, squares: 3 })

    expect(session.dmModel().map!.pieces[1].calibration).toEqual({ pixelsPerSquare: 50, offsetX: 10, offsetY: 20 })
  })
})
