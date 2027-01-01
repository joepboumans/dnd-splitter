// A Map the DM Sends replaces the one on the table in one go (#516), and at once when it was loaded ahead (#517). What players see is
// read from every picture the Table View window shows, from just before the Send until after the change.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mapImageId } from '../src/core/contentId'
import type { StatBlock } from '../src/core/library'
import { IPC } from '../src/shared/api'
import { followSends, showTableViewWindow, tableViewBrowserWindow, windowFor, withApp } from './electronApp'
import { failMapImages, holdMapImages, imagesKept, tableViewAsks } from './heldImages'
import { dispatch, hex, is, onScreen } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

type Rgb = [number, number, number]
type Point = { x: number; y: number }

/**
 * Maps with other colours on the same places of the table: where one is revealed the other has Fog, and where one has a Token the other has
 * none. `middle` is the place, in Squares, in the middle of the table.
 */
interface SentMap {
  name: string
  rgb: Rgb
  width: number
  height: number
  pixelsPerSquare: number
  middle: [number, number]
  revealed: 'left' | 'right'
}
const DUNGEON: SentMap = { name: 'Dungeon', rgb: [60, 160, 60], width: 700, height: 700, pixelsPerSquare: 70, middle: [5, 5], revealed: 'left' }
/** As large as a real one (17 MB as a drawing), so that it takes a moment to load. */
const TOWER: SentMap = { name: 'Tower', rgb: [200, 190, 40], width: 5504, height: 3072, pixelsPerSquare: 128, middle: [20, 12], revealed: 'right' }
const CAVE: SentMap = { name: 'Cave', rgb: [200, 80, 60], width: 1000, height: 1000, pixelsPerSquare: 50, middle: [10, 10], revealed: 'right' }
const BACKDROP = '#a03070'
const TOKEN = '#2060ff'
const ogre: StatBlock = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 59, speed: '40 ft.', colour: TOKEN }

/** Places on the table, in Squares from its middle: the floor and the band of a Token, on the left and on the right. */
const PLACES = [[-2, -2], [-2 - 0.66, 2 - 0.66], [2, -2], [2 + 0.66, 2 - 0.66]]
/** What players see there of each Map. */
const SEEN = { dungeon: 'Dungeon, Token, Fog, Fog', tower: 'Fog, Fog, Tower, Token', cave: 'Fog, Fog, Cave, Token' }

const square = ({ pixelsPerSquare, middle }: SentMap, x: number, y: number): Point => ({ x: (middle[0] + x) * pixelsPerSquare, y: (middle[1] + y) * pixelsPerSquare })

const add = (dm: Page, type: 'importImageMap' | 'addMap' | 'addMapPiece', { name, rgb, width, height }: Pick<SentMap, 'name' | 'rgb' | 'width' | 'height'>) =>
  dm.evaluate(
    async ({ type, bytes, name }) => {
      const command = { bytes: new Uint8Array(bytes), name }
      const r = await window.dndSplitter.dispatch(type === 'addMapPiece' ? { type, format: 'image', ...command } : { type, ...command })
      if (!r.ok) throw new Error(r.error)
      return r.result.createdId!
    },
    { type, bytes: [...solidPng(width, height, rgb)], name },
  )

/** Adds a Map, which opens it: its left and right half are Areas, the one revealed and with a Token. `first`: of the Project. */
async function addMap(dm: Page, map: SentMap, { first = false } = {}) {
  const mapId = await add(dm, first ? 'importImageMap' : 'addMap', map)
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: map.pixelsPerSquare, offsetX: 0, offsetY: 0 } })
  await dispatch(dm, { type: 'setBackdropColour', colour: BACKDROP })
  const middle = square(map, 0, 0)
  const left = await dispatch(dm, { type: 'addArea', name: 'Left', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: middle.x, y: map.height } }] })
  const right = await dispatch(dm, { type: 'addArea', name: 'Right', shapes: [{ kind: 'rectangle', from: { x: middle.x, y: 0 }, to: { x: map.width, y: map.height } }] })
  await dispatch(dm, { type: 'setRevealed', areaIds: [map.revealed === 'left' ? left : right], revealed: true })
  const token = await dispatch(dm, { type: 'addToken', statBlock: ogre, at: square(map, map.revealed === 'left' ? -2 : 2, 2) })
  await dispatch(dm, { type: 'centreTableViewRect', centre: middle })
  return { mapId, left, right, token }
}

/** Shows the Table View window with the Dungeon Sent. `sent` waits until players see all of the last Send. */
async function withDungeonSent(app: ElectronApplication, dm: Page) {
  const dungeon = await addMap(dm, DUNGEON, { first: true })
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  const sent = await followSends(app, player)
  await dispatch(dm, { type: 'send' })
  await sent()
  // The first Map of a Project comes without its id.
  const mapId = await player.evaluate(() => window.__playerModel!.map!.id)
  return { dungeon: { ...dungeon, mapId }, player, sent }
}

/** Brighter than any Fog, mist wisps included, and far darker than the colours of the Maps, the Token and the Backdrop here. */
const FOG_AT_MOST = 80

/** A short word for a colour, so that a failure reads as what players saw. */
function word(rgb: number[]) {
  for (const { name, rgb: own } of [DUNGEON, TOWER, CAVE]) if (is(rgb, hex(own), 14)) return name
  if (is(rgb, BACKDROP, 14)) return 'Backdrop'
  if (is(rgb, TOKEN, 14)) return 'Token'
  return Math.max(...rgb) < 3 ? 'black' : Math.max(...rgb) <= FOG_AT_MOST ? 'Fog' : hex(rgb)
}

/** Long enough for an image that is there to be drawn. */
const A_MOMENT = 400

/** A picture the Table View window showed: when, in ms of main's clock, and the colour at each place. */
interface Picture {
  at: number
  colours: number[][]
}

/**
 * Keeps what every picture of the Table View window from now on has at `places` of the table. Don't take a screenshot of it meanwhile: of a
 * part of the window, that makes the pictures as small as that part.
 */
async function watchTable(app: ElectronApplication, player: Page, places = PLACES) {
  const points = await onScreen(player, places.map(([x, y]) => square(DUNGEON, x, y)))
  // Main writes them down: between pictures, which are large, it now and then loses its answer to a test that keeps asking.
  const file = test.info().outputPath('pictures')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, '')
  await (await tableViewBrowserWindow(app)).evaluate((w, { file, points }) => {
    const { appendFileSync } = process.getBuiltinModule('fs')
    const width = w!.getContentSize()[0]
    // Each picture that reaches the screen, and not only those that a test asks for in time.
    w!.webContents.beginFrameSubscription((image) => {
      const scale = image.getSize().width / width
      const colours = points.map((p) => {
        const [blue, green, red] = image.crop({ x: Math.floor(p.x * scale), y: Math.floor(p.y * scale), width: 1, height: 1 }).toBitmap()
        return [red, green, blue]
      })
      appendFileSync(file, `${JSON.stringify({ at: performance.now(), colours })}\n`)
    })
  }, { file, points })
  const all = () => readFileSync(file, 'utf8').split('\n').slice(0, -1).map((line) => JSON.parse(line) as Picture)
  await expect.poll(() => all().length).toBeGreaterThan(0)
  /** What players saw so far at the first `count` places: each picture that differs from the one before it once, and when it came. */
  const pictures = (count = places.length) => {
    const seen = all().map(({ at, colours }) => ({ at, seen: colours.slice(0, count).map(word).join(', ') }))
    return seen.filter((picture, i) => picture.seen !== seen[i - 1]?.seen)
  }
  return {
    pictures,
    seen: (count?: number) => pictures(count).map((p) => p.seen),
    /** Waits until players see this, and a moment for what would come after it. */
    until: async (seen: string, count?: number) => {
      await expect.poll(() => pictures(count).at(-1)!.seen, { timeout: 20_000 }).toBe(seen)
      await player.waitForTimeout(A_MOMENT)
    },
    /** The time a picture of this moment gets. The time of day can jump, this can't. */
    clock: () => app.evaluate(() => performance.now()),
    /** What players see now at the place with this index. */
    now: (place: number) => word(all().at(-1)!.colours[place]),
  }
}

/** Saves what the Table View window shows now, for the DM to judge. */
async function save(app: ElectronApplication, name: string) {
  if (!shots) return
  const picture = await (await tableViewBrowserWindow(app)).evaluate(async (w) => (await w!.webContents.capturePage()).toPNG().toString('base64'))
  mkdirSync(shots, { recursive: true })
  writeFileSync(join(shots, `${name}.png`), Buffer.from(picture, 'base64'))
}

test('a large Map the DM Sends replaces the old one, or the black of another Project, in one go, with its own Fog and Tokens (#516)', () =>
  withApp(async (app, dm) => {
    const { player } = await withDungeonSent(app, dm)
    await addMap(dm, TOWER)
    const watched = await watchTable(app, player)
    await dispatch(dm, { type: 'send' })
    await watched.until(SEEN.tower)
    await save(app, 'a large Map Sent')
    expect(watched.seen()).toEqual([SEEN.dungeon, SEEN.tower])

    await dm.evaluate(() => window.dndSplitter.newProject())
    await addMap(dm, TOWER, { first: true })
    await watched.until('black, black, black, black')
    await dispatch(dm, { type: 'send' })
    await watched.until(SEEN.tower)
    expect(watched.seen().slice(2)).toEqual(['black, black, black, black', SEEN.tower])
  }))

test('while a Sent Map loads, Combat goes on live and the last of several Sends is the one that shows (#516)', () =>
  withApp(async (app, dm) => {
    const { dungeon, player } = await withDungeonSent(app, dm)
    const tower = await addMap(dm, TOWER)
    const cave = await addMap(dm, CAVE)
    await dispatch(dm, { type: 'addPc', name: 'Brannor' })
    await dispatch(dm, { type: 'startCombat', tokenIds: [dungeon.token], initiatives: { [dungeon.token]: 20 } })
    const turn = player.locator('.turn-order-strip [aria-current="step"]')
    await expect(turn).toHaveAttribute('aria-label', 'O1')
    const watched = await watchTable(app, player)
    const letThrough = await holdMapImages(app)
    const sendMap = async (mapId: string) => {
      await dispatch(dm, { type: 'openMap', mapId })
      await dispatch(dm, { type: 'send' })
    }

    await sendMap(tower.mapId)
    await dispatch(dm, { type: 'nextTurn' })
    await expect(turn).toHaveAttribute('aria-label', 'Brannor')
    await save(app, 'while the Tower loads')
    // The Tower's image comes in once the DM Sent the Cave, and the Cave's once they Sent the Dungeon again.
    await sendMap(cave.mapId)
    await letThrough(1)
    await player.waitForTimeout(A_MOMENT)
    await sendMap(dungeon.mapId)
    await letThrough(2)
    await player.waitForTimeout(A_MOMENT)
    expect(watched.seen()).toEqual([SEEN.dungeon])

    await sendMap(cave.mapId)
    await watched.until(SEEN.cave)
    expect(watched.seen()).toEqual([SEEN.dungeon, SEEN.cave])
    await expect(turn).toHaveAttribute('aria-label', 'Brannor')
  }))

/** Two Squares right of the Dungeon, where a Map Piece of 5 x 10 Squares comes: its floor and the band of a Token. */
const BESIDE = [[7, -2], [7 + 0.66, 2 - 0.66]]
/** On the Dungeon: the ring of the Token there when it is its turn, and the floor where an Effect Marker comes. */
const LIVE = [[-2 - 1.13, 2], [-3.3, -3.5]]

test('a new Map Piece and the Tokens Sent with it appear together, and the Map goes on live until then (#516)', () =>
  withApp(async (app, dm) => {
    const { dungeon, player, sent } = await withDungeonSent(app, dm)
    await dispatch(dm, { type: 'addPc', name: 'Brannor' })
    await dispatch(dm, { type: 'startCombat', tokenIds: [dungeon.token], initiatives: { [dungeon.token]: 20 } })
    await sent()
    const watched = await watchTable(app, player, [...PLACES, ...BESIDE, ...LIVE])
    const [map, ring, marker] = [6, 6, 7]
    const letThrough = await holdMapImages(app)
    await add(dm, 'addMapPiece', { name: 'Cellar', rgb: CAVE.rgb, width: 350, height: 700 })
    const cellar = await dispatch(dm, { type: 'addArea', name: 'Cellar', shapes: [{ kind: 'rectangle', from: { x: 700, y: 0 }, to: { x: 1050, y: 700 } }] })
    await dispatch(dm, { type: 'setRevealed', areaIds: [cellar], revealed: true })
    await dispatch(dm, { type: 'addToken', statBlock: ogre, at: square(DUNGEON, 7, 2) })
    await dispatch(dm, { type: 'send' })

    await expect.poll(() => watched.now(ring)).not.toBe('Dungeon')
    await dispatch(dm, { type: 'nextTurn' })
    await expect.poll(() => watched.now(ring)).toBe('Dungeon')
    expect(watched.now(marker)).toBe('Dungeon')
    await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'sphere', origin: square(DUNGEON, -3, -3.5), sizeFt: 5, colour: '#ffffff' } })
    await expect.poll(() => watched.now(marker)).not.toBe('Dungeon')
    // Of two Pings, one where the new Map Piece will be: players still see nothing there.
    await dispatch(dm, { type: 'ping', target: { point: square(DUNGEON, 7, -4) } })
    await dispatch(dm, { type: 'ping', target: { point: square(DUNGEON, -4, 0) } })
    await expect.poll(() => player.evaluate(() => window.__playerPingsDrawn)).toHaveLength(1)
    await save(app, 'while the Map Piece loads')
    expect(watched.seen(map)).toEqual([`${SEEN.dungeon}, black, black`])

    await letThrough(1)
    await watched.until(`${SEEN.dungeon}, Cave, Token`, map)
    await save(app, 'the new Map Piece')
    expect(watched.seen(map)).toEqual([`${SEEN.dungeon}, black, black`, `${SEEN.dungeon}, Cave, Token`])
  }))

test('an image that never comes holds the picture for 5 seconds at most, and one that can’t be loaded not at all (#516)', () =>
  withApp(async (app, dm) => {
    const { player } = await withDungeonSent(app, dm)
    // Held from before the Map opens, as it is loaded ahead (#517).
    const letThrough = await holdMapImages(app)
    const tower = await addMap(dm, TOWER)
    const watched = await watchTable(app, player)
    const start = await watched.clock()
    await dispatch(dm, { type: 'send' })
    // What the DM Sends meanwhile doesn't make players wait longer.
    await player.waitForTimeout(2500)
    await dispatch(dm, { type: 'setRevealed', areaIds: [tower.left], revealed: true })
    await dispatch(dm, { type: 'send' })
    const bare = 'Backdrop, Backdrop, Backdrop, Token'
    await expect.poll(() => watched.pictures().length, { timeout: 8000 }).toBe(2)
    const [, second] = watched.pictures()
    expect(second.seen).toBe(bare)
    expect(second.at - start).toBeGreaterThan(4500)
    expect(second.at - start).toBeLessThan(6500)
    await save(app, 'an image that never comes')
    // The Map is on the table now, so what is Sent on it shows at once, and the image as soon as it comes.
    await dispatch(dm, { type: 'setRevealed', areaIds: [tower.left], revealed: false })
    await dispatch(dm, { type: 'send' })
    await watched.until('Fog, Fog, Backdrop, Token')
    await letThrough(1)
    await watched.until(SEEN.tower)
    expect(watched.seen().slice(2)).toEqual(['Fog, Fog, Backdrop, Token', SEEN.tower])

    await failMapImages(app)
    await addMap(dm, CAVE)
    const failing = await watched.clock()
    await dispatch(dm, { type: 'send' })
    await watched.until('Fog, Fog, Backdrop, Token')
    expect(watched.seen().slice(4)).toEqual(['Fog, Fog, Backdrop, Token'])
    expect(watched.pictures()[4].at - failing).toBeLessThan(2000)
  }))

/** A Map Piece of 5 x 10 Squares on any Grid, in the Cave's colour. */
const CELLAR = { name: 'Cellar', rgb: CAVE.rgb, width: 350, height: 700 }
const size = ({ width, height }: Pick<SentMap, 'width' | 'height'>) => `${width}x${height}`
const imageOf = ({ width, height, rgb }: Pick<SentMap, 'width' | 'height' | 'rgb'>) => ({ imageId: mapImageId(new Uint8Array(solidPng(width, height, rgb))), mime: 'image/png' })

/** Returns all that main tells the Table View window from now on, each thing once: the values by channel. */
async function toldTableView(app: ElectronApplication) {
  const told = await (await tableViewBrowserWindow(app)).evaluateHandle((w) => {
    const told: Record<string, string[]> = {}
    const { webContents } = w!
    const send = webContents.send.bind(webContents)
    webContents.send = (channel: string, ...values: unknown[]) => {
      const known = (told[channel] ??= [])
      const value = JSON.stringify(values)
      if (!known.includes(value)) known.push(value)
      send(channel, ...values)
    }
    return told
  })
  return async () => Object.fromEntries(Object.entries(await told.jsonValue()).map(([channel, values]) => [channel, values.map((v) => JSON.parse(v) as unknown[])]))
}

test('the open Map is loaded ahead, which players see nothing of, so a Send shows it without loading anything (#517)', () =>
  withApp(async (app, dm) => {
    const { player } = await withDungeonSent(app, dm)
    const watched = await watchTable(app, player)
    await watched.until(SEEN.dungeon)
    const seenBefore = watched.seen()
    const kept = await imagesKept(player)
    const before = await player.evaluate(() => window.__playerModel)
    const told = await toldTableView(app)

    // Of several Maps opened in a row it keeps only the last.
    const tower = await addMap(dm, TOWER)
    await expect.poll(kept).toEqual([size(TOWER)])
    const cave = await addMap(dm, CAVE)
    await expect.poll(kept).toEqual([size(CAVE)])
    await dispatch(dm, { type: 'openMap', mapId: tower.mapId })
    await expect.poll(kept).toEqual([size(TOWER)])
    const cellar = await add(dm, 'addMapPiece', CELLAR)
    await dispatch(dm, { type: 'moveMapPiece', mapPieceId: cellar, col: TOWER.middle[0] + 1, row: TOWER.middle[1] - 6 })
    await expect.poll(kept).toEqual([size(TOWER), size(CELLAR)])

    // All the window was told of them: which images to load. What players see stayed the same.
    const { [IPC.loadAhead]: images, [IPC.playerModel]: models, ...rest } = await told()
    expect(images).toEqual([[[imageOf(TOWER)]], [[imageOf(CAVE)]], [[imageOf(TOWER), imageOf(CELLAR)]]])
    for (const [model] of models) expect(model).toEqual(before)
    expect(rest).toEqual({})
    expect(watched.seen()).toEqual(seenBefore)

    // Nothing more can be loaded from here on, and nothing has to be.
    const letThrough = await holdMapImages(app)
    await dispatch(dm, { type: 'send' })
    await watched.until('Fog, Fog, Cave, Token')
    expect(watched.seen()).toEqual([...seenBefore, 'Fog, Fog, Cave, Token'])
    await save(app, 'a Map that was loaded ahead')

    await letThrough(9)
    await dispatch(dm, { type: 'openMap', mapId: cave.mapId })
    await expect.poll(kept).toEqual([size(TOWER), size(CELLAR), size(CAVE)])
    await dm.evaluate(() => window.dndSplitter.newProject())
    await expect.poll(kept).toEqual([])
  }))

test('while the window is Hidden nothing is loaded ahead, and a window that opens, also by a switch, loads its own Map first and then the open one (#517)', () =>
  withApp(async (app, dm) => {
    await withDungeonSent(app, dm)
    await dm.evaluate(() => window.dndSplitter.hideTableViewWindow())
    const letThrough = await holdMapImages(app)
    const asked = await tableViewAsks(app)
    await addMap(dm, TOWER)
    await letThrough(1)
    await dm.waitForTimeout(A_MOMENT)
    expect(await asked()).toEqual([])

    await showTableViewWindow(dm)
    const [dungeon, tower] = [DUNGEON, TOWER].map((map) => imageOf(map).imageId)
    await expect.poll(asked).toEqual([dungeon])
    await dm.waitForTimeout(2 * A_MOMENT)
    expect(await asked()).toEqual([dungeon])
    await letThrough(2)
    await windowFor(app, 'player.html')
    await expect.poll(asked).toEqual([dungeon, tower])

    // So does the window after a switch.
    const monitor = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().id)
    await dm.evaluate((id) => window.dndSplitter.chooseTableDisplay(id), monitor)
    await expect.poll(asked).toEqual([dungeon, tower, dungeon, tower])
    await expect.poll(() => app.windows().filter((w) => w.url().includes('player.html')).length).toBe(1)
    const watched = await watchTable(app, await windowFor(app, 'player.html'))
    expect(watched.seen()).toEqual([SEEN.dungeon])
    await dispatch(dm, { type: 'send' })
    await watched.until(SEEN.tower)
    expect(watched.seen()).toEqual([SEEN.dungeon, SEEN.tower])
  }))
