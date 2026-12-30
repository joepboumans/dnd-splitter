import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type ElectronApplication, type Page } from '@playwright/test'
import type { Command, Point } from '../src/core/types'
import { browserWindowShowing, openNarrowCombatTracker, resizeDm, showTableViewWindow, tableViewBrowserWindow, windowFor } from './electronApp'
import { dispatch as sendCommand } from './pixels'

// What the specs share that make pictures for the DM to judge by eye: a drawn Map, both windows at a size, and contact sheets.

export const SIZES = [[1280, 800], [1920, 1080]] as const
export const MAPS = ['light', 'dark'] as const
/** Map pixels to a Square. The scenes give places and sizes in Squares. */
export const SQUARE = 100
export const [COLS, ROWS] = [22, 14]
/** How many Squares the Table View rectangle is wide at Table Scale. */
export const TABLE_SQUARES = 20
export const px = (x: number, y: number): Point => ({ x: x * SQUARE, y: y * SQUARE })
export const slug = (name: string) => name.toLowerCase().replaceAll(' ', '-')

/** A drawn Map and a Token Image, the same each time: made in a page, as PNG and WebP bytes. */
export const drawArt = (page: Page, map: (typeof MAPS)[number]) =>
  page.evaluate(
    async ({ dark, SQUARE, COLS, ROWS }) => {
      // Its own dice, so each run draws the same.
      let seed = 7
      const random = () => {
        seed = (seed + 0x6d2b79f5) | 0
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      const pick = (all: string[]) => all[Math.floor(random() * all.length)]
      const look = dark
        ? { floor: ['#2b2d35', '#30323b', '#26282f', '#33353c'], joint: '#1b1c21', grass: ['#26402a', '#2d4a2d', '#1f3524'], water: '#1d3a52', wave: '#2d5573', wall: '#121317', top: '#44464f', wood: '#4a3324', rug: '#5a1f28', trim: '#8a6a32', stone: '#5a5c66' }
        : { floor: ['#e9dfc6', '#e2d6ba', '#efe7d2', '#ddd0b2'], joint: '#c4b594', grass: ['#b9cf94', '#a9c383', '#c6d8a5'], water: '#a5d0e0', wave: '#d3eaf2', wall: '#8c7f68', top: '#d8ccb2', wood: '#c69a6b', rug: '#c9756a', trim: '#ecd08a', stone: '#b9b0a0' }
      const canvas = Object.assign(document.createElement('canvas'), { width: COLS * SQUARE, height: ROWS * SQUARE })
      const g = canvas.getContext('2d')!
      g.scale(SQUARE, SQUARE)
      const disc = (x: number, y: number, r: number, colour: string) => {
        g.fillStyle = colour
        g.beginPath()
        g.arc(x, y, r, 0, 2 * Math.PI)
        g.fill()
      }
      // Flagstones, two to four to a Square.
      g.fillStyle = look.joint
      g.fillRect(0, 0, COLS, ROWS)
      for (let y = 0; y < ROWS; y += 0.5)
        for (let x = -random(); x < COLS; ) {
          const width = 0.5 + random() * 0.7
          g.fillStyle = pick(look.floor)
          g.fillRect(x + 0.02, y + 0.02, width - 0.04, 0.46)
          x += width
        }
      // Grass creeping in at the right and the bottom left, and a pool.
      for (let i = 0; i < 260; i++) {
        const right = random() < 0.6
        const [x, y] = right ? [COLS - random() ** 1.6 * 7, random() * ROWS] : [random() ** 1.6 * 8, ROWS - random() ** 1.6 * 5]
        disc(x, y, 0.2 + random() * 0.6, pick(look.grass))
      }
      g.fillStyle = look.water
      g.beginPath()
      g.ellipse(17.5, 6, 3, 1.6, 0.2, 0, 2 * Math.PI)
      g.fill()
      g.strokeStyle = look.wave
      g.lineWidth = 0.05
      for (let i = 0; i < 14; i++) {
        const [x, y] = [15.4 + random() * 4, 5 + random() * 2]
        g.beginPath()
        g.arc(x, y, 0.3, Math.PI * 1.2, Math.PI * 1.8)
        g.stroke()
      }
      // A rug, tables and walls.
      g.fillStyle = look.trim
      g.fillRect(8, 2.4, 5, 3.4)
      g.fillStyle = look.rug
      g.fillRect(8.2, 2.6, 4.6, 3)
      for (const [x, y, w, h] of [[2.2, 8.2, 2.4, 1], [12.4, 10.4, 1, 2.2], [7.2, 11.6, 2.6, 0.9]]) {
        g.fillStyle = look.wood
        g.fillRect(x, y, w, h)
        g.strokeStyle = look.wall
        g.lineWidth = 0.04
        for (let line = 0.25; line < h; line += 0.25) g.strokeRect(x, y + line, w, 0)
        g.strokeRect(x, y, w, h)
      }
      for (const [x, y, w, h] of [[0, 0, COLS, 0.5], [0, ROWS - 0.5, COLS, 0.5], [0, 0, 0.5, ROWS], [COLS - 0.5, 0, 0.5, ROWS], [7.2, 0, 0.35, 5.5], [7.2, 7.5, 0.35, 3], [14.8, 7.6, 7.2, 0.35]]) {
        g.fillStyle = look.wall
        g.fillRect(x, y, w, h)
        g.fillStyle = look.top
        g.fillRect(x + 0.07, y + 0.07, w - 0.14, h - 0.14)
      }
      for (let i = 0; i < 40; i++) disc(random() * COLS, random() * ROWS, 0.05 + random() * 0.16, look.stone)

      // A face, for the Tokens with an image.
      const face = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
      const f = face.getContext('2d')!
      const blob = (x: number, y: number, rx: number, ry: number, colour: string) => {
        f.fillStyle = colour
        f.beginPath()
        f.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI)
        f.fill()
      }
      const sky = f.createLinearGradient(0, 0, 0, 256)
      sky.addColorStop(0, '#7d9ab8')
      sky.addColorStop(1, '#33475e')
      f.fillStyle = sky
      f.fillRect(0, 0, 256, 256)
      blob(128, 250, 100, 75, '#6b3f2a')
      blob(128, 118, 62, 74, '#3b2418')
      blob(128, 128, 48, 60, '#d9a981')
      for (const x of [108, 148]) blob(x, 120, 7, 5, '#1d1a18')
      blob(128, 160, 18, 5, '#8c4a3c')
      const bytes = async (from: HTMLCanvasElement, type: string) => [...new Uint8Array(await (await new Promise<Blob>((done) => from.toBlob((b) => done(b!), type, 0.95))).arrayBuffer())]
      return { map: await bytes(canvas, 'image/png'), face: await bytes(face, 'image/webp') }
    },
    { dark: map === 'dark', SQUARE, COLS, ROWS },
  )

/** Makes the DM View `width`×`height`, frame included, as it starts. The app maximises its window then, which would undo a size set before that. */
export async function startAtSize(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number]): Promise<void> {
  const win = await browserWindowShowing(app, 'dm.html')
  await expect.poll(() => win.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
  await resizeDm(app, dm, width, height)
}

/**
 * Puts the drawn `map` in the Project, with nothing on it, and both windows at the pictures' size; gives the Table View
 * window. Its Table Display is as big as the window, and one Square on it is an inch.
 */
export async function openWindows(app: ElectronApplication, dm: Page, map: number[], width: number, height: number): Promise<Page> {
  await startAtSize(app, dm, [width, height])
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await openNarrowCombatTracker(dm)
  const dispatch = (command: Command) => sendCommand(dm, command)
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Ruined hall' }), map)
  await dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: SQUARE, offsetX: 0, offsetY: 0 } })
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await (await tableViewBrowserWindow(app)).evaluate((win, [width, height]) => win!.setContentSize(width, height), [width, height])
  await expect.poll(() => player.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([width, height])
  // A Table Display as big as the window, on which one Square is an inch.
  await dispatch({ type: 'setDisplay', widthPx: width, heightPx: height, diagonalCm: ((Math.hypot(width, height) * TABLE_SQUARES) / width) * 2.54 })
  await dispatch({ type: 'moveTableViewRect', topLeft: px(1, 1) })
  return player
}

/** Each monster Combatant's id by its Token's id, and any other's by its name. */
export const combatantIds = (dm: Page): Promise<Record<string, string>> =>
  dm.evaluate(() => new Promise<Record<string, string>>((done) => {
    const stop = window.dndSplitter.onDmModel((m) => (stop(), done(Object.fromEntries(m.combat!.combatants.map((c) => [c.tokenId ?? c.name, c.id])))))
    window.dndSplitter.ready()
  }))

export interface Sheet {
  title: string
  /** How wide each picture is drawn. */
  width: number
  /** Rows of pictures: the caption, and the file in `E2E_SHOTS`. */
  rows: [string, string][][]
}

/** A contact sheet with a row for each picture, which is there at both `SIZES`: `all` has their names and captions. */
export const sheet = (title: string, all: [name: string, caption: string][]): Sheet => ({
  title,
  width: 1200,
  rows: all.map(([name, caption]) => SIZES.map((s): [string, string] => [`${caption}, ${s.join('x')}`, `${s.join('x')}/${name}.png`])),
})

/** The pictures in the `shots` folder that are on none of `sheets`, where nobody would see them. */
export function onNoSheet(shots: string, sheets: Record<string, Sheet>): string[] {
  const shown = new Set(Object.values(sheets).flatMap(({ rows }) => rows.flat().map(([, file]) => file)))
  return SIZES.map((s) => s.join('x')).flatMap((at) => readdirSync(join(shots, at)).map((file) => `${at}/${file}`)).filter((file) => !shown.has(file))
}

/** Draws each of `sheets` from the pictures in the `shots` folder, as `<shots>/sheets/<name>.png`; gives the pictures that are missing. */
export async function drawSheets(dm: Page, shots: string, sheets: Record<string, Sheet>): Promise<string[]> {
  const folder = join(shots, 'sheets')
  mkdirSync(folder, { recursive: true })
  const missing: string[] = []
  for (const [name, { title, width, rows }] of Object.entries(sheets)) {
    const cells = rows.map((row) =>
      row.map(([caption, file]) => {
        const path = join(shots, file)
        if (!existsSync(path)) missing.push(file)
        return { caption, png: existsSync(path) ? readFileSync(path).toString('base64') : null }
      }),
    )
    const drawn = await dm.evaluate(
      async ({ title, width, cells }) => {
        const [gap, line] = [16, 44]
        // A canvas does not wait for its font: the first sheet's title and captions would be in another one.
        await Promise.all([700, 500].map((weight) => document.fonts.load(`${weight} 22px "Space Grotesk"`)))
        const loaded = await Promise.all(
          cells.map((row) =>
            Promise.all(
              row.map(async ({ caption, png }) => {
                const image = new Image()
                if (png) image.src = `data:image/png;base64,${png}`
                if (png) await image.decode()
                return { caption, image, height: png ? (image.height * width) / image.width : 0 }
              }),
            ),
          ),
        )
        const heights = loaded.map((row) => Math.max(...row.map((c) => c.height)))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(...cells.map((row) => row.length)) * (width + gap) + gap
        canvas.height = heights.reduce((sum, h) => sum + h + line, line + gap * 2)
        const g = canvas.getContext('2d')!
        g.fillStyle = '#6b6f78'
        g.fillRect(0, 0, canvas.width, canvas.height)
        g.fillStyle = '#ffffff'
        g.imageSmoothingQuality = 'high'
        g.textBaseline = 'middle'
        g.font = '700 28px "Space Grotesk"'
        g.fillText(title, gap, gap + line / 2)
        g.font = '500 22px "Space Grotesk"'
        let y = gap + line
        loaded.forEach((row, i) => {
          row.forEach(({ caption, image, height }, k) => {
            const x = gap + k * (width + gap)
            g.fillText(caption, x, y + line / 2, width)
            if (height) g.drawImage(image, x, y + line, width, height)
          })
          y += line + heights[i]
        })
        return canvas.toDataURL('image/png').split(',')[1]
      },
      { title, width, cells },
    )
    writeFileSync(join(folder, `${name}.png`), Buffer.from(drawn, 'base64'))
  }
  return missing
}
