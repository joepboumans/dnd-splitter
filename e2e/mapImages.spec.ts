// The images of the Map on the DM View: when they are asked for, and that the Backdrop's colour comes from them (#513).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { Session } from '../src/core'
import { mapImageId } from '../src/core/contentId'
import { dispatch, is, onScreen, pixelsAt, rgb } from './pixels'
import { mapFollowed, panClear, withApp } from './electronApp'
import { solidPng } from './pngFixture'

type Rgb = [number, number, number]

/** A Map image of 1400 x 1050 whose edges differ from pixel to pixel, so that shrinking it blends colours, with a middle of one colour. */
const image = (middle: Rgb, edge: (x: number, y: number) => Rgb) =>
  new Uint8Array(solidPng(1400, 1050, middle, (x, y) => (x < 300 || x >= 1100 || y < 300 || y >= 750 ? edge(x, y) : undefined)))
const MIDDLE: Record<'cave' | 'hall' | 'tower', Rgb> = { cave: [30, 120, 200], hall: [200, 60, 40], tower: [60, 180, 70] }
const CAVE = image(MIDDLE.cave, (x, y) => [(x * 5 + y * 3) % 200, 40 + ((x ^ y) % 120), (x * y) % 251])
const HALL = image(MIDDLE.hall, (x, y) => [180 - (x % 90), (y * 7) % 130, x > 700 ? 220 : 30])
const TOWER = image(MIDDLE.tower, (x, y) => [(x + y) % 2 ? 250 : 10, (x * 3) % 240, 90 + ((y * y) % 100)])
const GRID = { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 }

/** The Map images the DM View asked main for, in order, and whether the first was before its drawing had started (mapImageAsks.cjs). */
const asks = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { mapImageAsks: { imageIds: string[]; whileStarting: boolean } }).mapImageAsks)

/**
 * Waits for the Backdrop's colour in the DM View's latest model. What the tests expect is what v1.5.0 gave, which decoded each image
 * once more for it. One off in a channel is the processor's rounding.
 */
const backdropIs = (dm: Page, want: string) =>
  expect
    .poll(async () => {
      const colour = await dm.evaluate(
        () =>
          new Promise<string | null>((done) => {
            const stop = window.dndSplitter.onDmModel((m) => (stop(), done(m.backdrop.colour)))
            window.dndSplitter.ready()
          }),
      )
      return colour && is(rgb(colour), want, 1) ? want : colour
    })
    .toBe(want)

/** Waits until the DM View shows these colours at these points of the Map. */
async function shows(dm: Page, want: { x: number; y: number; rgb: Rgb }[]) {
  await expect
    .poll(async () => {
      await mapFollowed(dm)
      const pixels = await pixelsAt(dm, dm, await onScreen(dm, want))
      return pixels.every((pixel, i) => pixel.every((v, c) => Math.abs(v - want[i].rgb[c]) <= 4))
    }, { timeout: 15_000 })
    .toBe(true)
}

let folder: string
test.beforeEach(() => (folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-images-'))))
test.afterEach(() => rmSync(folder, { recursive: true, force: true }))

test('at a start the DM View asks for each image of its Map once, while the drawing still starts, and takes the Backdrop’s colour from it (#513)', async () => {
  // The last Project: a Map of two Map Pieces side by side, saved before its Backdrop's colour was sampled.
  const project = new Session()
  project.dispatch({ type: 'importImageMap', bytes: CAVE, name: 'Cave' })
  project.dispatch({ type: 'setCalibration', calibration: GRID })
  project.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })
  const { createdId } = project.dispatch({ type: 'addMapPiece', bytes: HALL, format: 'image', name: 'Hall' })
  project.dispatch({ type: 'moveMapPiece', mapPieceId: createdId!, col: 20, row: 0 })
  const lastProjectPath = join(folder, 'dungeon.dndsplit')
  writeFileSync(lastProjectPath, project.save())
  writeFileSync(join(folder, 'settings.json'), JSON.stringify({ tourSeen: true, lastProjectPath }))

  await withApp(async (app, dm) => {
    await backdropIs(dm, '#77517c')
    const { imageIds, whileStarting } = await asks(app)
    expect.soft([...imageIds].sort()).toEqual([mapImageId(CAVE), mapImageId(HALL)].sort())
    expect(whileStarting).toBe(true)
  }, folder, { before: 'e2e/mapImageAsks.cjs' })
})

test('another Map, a Map Piece added and its Undo show the right images, each asked for once, and give the Backdrop its colour (#513)', () =>
  withApp(async (app, dm) => {
    const add = (type: 'importImageMap' | 'addMap' | 'addMapPiece', bytes: Uint8Array, name: string) =>
      dm.evaluate(async ({ type, bytes, name }) => {
        const command = { bytes: new Uint8Array(bytes), name }
        const r = await window.dndSplitter.dispatch(type === 'importImageMap' ? { type, ...command } : { type, format: 'image', ...command })
        if (!r.ok) throw new Error(r.error)
        return r.result.createdId!
      }, { type, bytes: [...bytes], name })
    /** Sets the open Map's Grid, and takes the Fog and the Grid off what the DM sees of it. */
    const clear = async () => {
      await dispatch(dm, { type: 'setCalibration', calibration: GRID })
      await dispatch(dm, { type: 'setGridOverlay', screen: 'dm', visible: false })
      const all = await dispatch(dm, { type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: -700, y: -700 }, to: { x: 3500, y: 2100 } }] })
      await dispatch(dm, { type: 'setRevealed', areaIds: [all], revealed: true })
    }
    /** In the middle of the first Map Piece and of one right of it, near enough to see both. */
    const [first, second] = [{ x: 1000, y: 525 }, { x: 1800, y: 525 }]
    const asked = async () => (await asks(app)).imageIds
    const [cave, hall, tower] = [CAVE, HALL, TOWER].map(mapImageId)

    await add('importImageMap', CAVE, 'Cave')
    await clear()
    await shows(dm, [{ ...first, rgb: MIDDLE.cave }])
    await backdropIs(dm, '#64637b')
    expect.soft(await asked()).toEqual([cave])

    await add('addMap', HALL, 'Hall')
    await clear()
    await shows(dm, [{ ...first, rgb: MIDDLE.hall }])
    await backdropIs(dm, '#8a3f7d')
    expect.soft(await asked()).toEqual([cave, hall])

    const piece = await add('addMapPiece', TOWER, 'Tower')
    await dispatch(dm, { type: 'moveMapPiece', mapPieceId: piece, col: 20, row: 0 })
    await panClear(dm, 1400, 525)
    await shows(dm, [{ ...first, rgb: MIDDLE.hall }, { ...second, rgb: MIDDLE.tower }])
    await backdropIs(dm, '#86587f')
    expect.soft(await asked()).toEqual([cave, hall, tower])

    // Undo takes the Map Piece off again, and Redo brings its image back.
    await dispatch(dm, { type: 'undo' })
    await dispatch(dm, { type: 'undo' })
    await backdropIs(dm, '#8a3f7d')
    await shows(dm, [{ ...first, rgb: MIDDLE.hall }])
    await dispatch(dm, { type: 'redo' })
    await dispatch(dm, { type: 'redo' })
    await shows(dm, [{ ...first, rgb: MIDDLE.hall }, { ...second, rgb: MIDDLE.tower }])

    await dm.getByRole('tablist', { name: 'Maps' }).getByRole('tab', { name: 'Cave', exact: true }).click()
    await shows(dm, [{ ...first, rgb: MIDDLE.cave }])
    await backdropIs(dm, '#64637b')
  }, undefined, { before: 'e2e/mapImageAsks.cjs' }))
