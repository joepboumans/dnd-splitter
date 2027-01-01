// The fonts of what is written on the Map (#425), read from the pixels of both screens.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mapFollowed, openNarrowCombatTracker, showTableViewWindow, startCombat, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** The screens' scaling, so small letters have pixels enough to tell their font. */
const SCALE = 2

interface Clip { x: number; y: number; width: number; height: number }

/**
 * A window as it is painted now, with every change made so far, as a PNG, in device pixels. Playwright's own screenshots wait
 * for the fonts, which these tests hold back; but `capturePage` gives the last frame painted, which can be from before a zoom.
 */
async function painted(app: ElectronApplication, page: 'dm.html' | 'player.html'): Promise<string> {
  // Drawn, and that frame handed over to be painted: the second frame after it starts once it was.
  await app.windows().find((w) => w.url().includes(page))!.evaluate(async () => {
    await window.__changesDrawn!()
    for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done))
  })
  return app.evaluate(async ({ BrowserWindow }, page) => {
    const window = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes(page))!
    return (await window.webContents.capturePage()).toPNG().toString('base64')
  }, page)
}

/**
 * Compares the letters in `clip` of a screenshot with `text` drawn in each font at the same height: how much of the
 * ink differs, by font, with the letters' own box, in page pixels like `clip`. `light` letters are white, others the badge's near-black;
 * `round` reads only the disc or pill that fills `clip`.
 */
async function ink(decoder: Page, shot: string, clip: Clip, text: string, { light = true, weight = 700, round = false } = {}) {
  return decoder.evaluate(
    async ({ shot, clip, text, light, weight, round, scale }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${shot}`
      await image.decode()
      const canvas = (width: number, height: number) => {
        const c = Object.assign(document.createElement('canvas'), { width, height })
        return c.getContext('2d', { willReadFrequently: true })!
      }
      type Ink = { box: { x: number; y: number; width: number; height: number }; at: (x: number, y: number) => number }
      /** The ink of a picture, 0 to 1 per pixel, and the box round it. */
      const inkOf = (c: CanvasRenderingContext2D, isLight: boolean): Ink => {
        const { width, height } = c.canvas
        const { data } = c.getImageData(0, 0, width, height)
        const at = (x: number, y: number) => {
          if (x < 0 || y < 0 || x >= width || y >= height) return 0
          const i = (y * width + x) * 4
          const v = Math.min(data[i], data[i + 1], data[i + 2]) / 255
          return isLight ? v : 1 - v
        }
        let [left, top, right, bottom] = [width, height, -1, -1]
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (at(x, y) > 0.6) [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)]
        return { box: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }, at }
      }
      const [x0, y0, width, height] = [clip.x, clip.y, clip.width, clip.height].map((v) => Math.round(v * scale))
      const part = canvas(width, height)
      part.fillStyle = light ? '#000' : '#fff'
      part.fillRect(0, 0, width, height)
      if (round) {
        part.roundRect(0, 0, width, height, height / 2)
        part.clip()
      }
      part.drawImage(image, -x0, -y0)
      const seen = inkOf(part, light)
      if (seen.box.width < 1) return { box: { x: 0, y: 0, width: 0, height: 0 }, differs: {}, font: 'nothing written' }
      const differs: Record<string, number> = {}
      for (const font of ["'Space Grotesk'", "'Space Mono'", 'system-ui']) {
        await document.fonts.load(`${weight} 20px ${font}`)
        // Drawn large, then fitted to the height of the letters seen.
        const big = canvas(200 * text.length + 200, 400)
        big.fillRect(0, 0, big.canvas.width, 400)
        Object.assign(big, { font: `${weight} 200px ${font}`, fillStyle: '#fff', textBaseline: 'middle' })
        big.fillText(text, 100, 200)
        const from = inkOf(big, true).box
        const height = Math.max(1, seen.box.height)
        const width = Math.max(1, Math.round((from.width / from.height) * height))
        const small = canvas(width, height)
        small.imageSmoothingQuality = 'high'
        small.drawImage(big.canvas, from.x, from.y, from.width, from.height, 0, 0, width, height)
        const wanted = inkOf(small, true)
        const shift = Math.round((seen.box.width - width) / 2)
        let [off, all] = [0, 0]
        for (let y = 0; y < height; y++)
          for (let x = Math.min(0, shift); x < Math.max(seen.box.width, shift + width); x++) {
            const [a, b] = [seen.at(seen.box.x + x, seen.box.y + y), wanted.at(x - shift, y)]
            off += Math.abs(a - b)
            all += Math.max(a, b)
          }
        differs[font.replaceAll("'", '')] = Math.round((off / all) * 100) / 100
      }
      return { box: { x: (x0 + seen.box.x) / scale, y: (y0 + seen.box.y) / scale, width: seen.box.width / scale, height: seen.box.height / scale }, differs, font: Object.entries(differs).sort((a, b) => a[1] - b[1])[0][0] }
    },
    { shot, clip, text, light, weight, round, scale: SCALE },
  )
}

/** The part of a screen between two Map points, in page pixels. */
const between = (page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<Clip> =>
  page.evaluate(
    ({ from, to }) => {
      const { left, top } = document.querySelector('canvas')!.getBoundingClientRect()
      const [a, b] = [from, to].map((p) => window.__tokenLayer!.view.toGlobal(p))
      return { x: left + a.x, y: top + a.y, width: b.x - a.x, height: b.y - a.y }
    },
    { from, to },
  )

/** The Map: Tokens labelled `labels`, 210 px across, down from (175, 175) to the right, all revealed and fitted to the Table View. */
async function tokensNamed(dm: Page, labels: string[]) {
  await dm.evaluate(
    async ({ bytes, labels }) => {
      const api = window.dndSplitter
      const ogre = { id: 'ogre', name: 'Ogre', size: 'huge', ac: 11, hp: 59, speed: '40 ft.', colour: '#5b2c2c', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      for (const [i, label] of labels.entries()) {
        const token = await api.dispatch({ type: 'addToken', statBlock: ogre, at: { x: 175 + 280 * i, y: 175 + 280 * i } })
        if (token.ok) await api.dispatch({ type: 'updateToken', tokenId: token.result.createdId!, changes: { label } })
      }
      await api.dispatch({ type: 'fitTableViewRectToMap' })
    },
    { bytes: [...solidPng(700, 700, [60, 90, 60])], labels },
  )
}

test('Token Labels, names, distances and turns left are in the app’s fonts on both screens, and long ones fit (#425)', { tag: '@local' }, () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await openNarrowCombatTracker(dm)
    await tokensNamed(dm, ['Rag', 'WMWMWM'])
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      const { combatants, mapId } = await new Promise<{ combatants: string[]; mapId: string }>((done) => {
        const stop = api.onDmModel((m) => (stop(), done({ combatants: m.tokens.map((t) => m.combat!.combatants.find((c) => c.tokenId === t.id)!.id), mapId: m.map!.id })))
        api.ready()
      })
      for (const [i, combatantId] of combatants.entries()) await api.dispatch({ type: 'addCondition', combatantId, condition: 'restrained', ends: { combatantId, at: 'end', rounds: [27, 274][i] } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 175, y: 525 }, sizeFt: 10, label: 'Grease' } })
      await api.dispatch({ type: 'setRuler', mapId, ruler: { a: { x: 385, y: 665 }, b: { x: 665, y: 665 } } })
    })
    await mapFollowed(dm)
    for (const [page, url] of [[dm, 'dm.html'], [player, 'player.html']] as const) {
      await expect.poll(async () => (await page.evaluate(() => window.__tokenLayer!.inspect().icons)).length).toBe(2)
      await expect.poll(() => page.evaluate(() => window.__tokenLayer!.inspect().icons.flat().length)).toBe(2)
      if (shots) await page.screenshot({ path: `${shots}/map-fonts-${url.replace('.html', '')}.png` })
      const read = async (text: string, from: [number, number], to: [number, number], options?: Parameters<typeof ink>[4]) =>
        ink(dm, await painted(app, url), await between(page, { x: from[0], y: from[1] }, { x: to[0], y: to[1] }), text, options)

      const label = await read('Rag', [100, 125], [250, 225])
      expect(label, `Token Label on ${url}`).toMatchObject({ font: 'Space Grotesk' })
      // In the middle of its Token, and as tall as before: about half the radius from the top of R to the tail of g.
      const token = await between(page, { x: 70, y: 70 }, { x: 280, y: 280 })
      expect(Math.abs(label.box.x + label.box.width / 2 - (token.x + token.width / 2))).toBeLessThan(token.width * 0.03)
      expect(Math.abs(label.box.y + label.box.height / 2 - (token.y + token.height / 2))).toBeLessThan(token.height * 0.06)

      // Once it has grown to its full size.
      await expect(async () => expect(await read('Grease', [110, 430], [240, 480], { weight: 600 }), `Effect Marker name on ${url}`).toMatchObject({ font: 'Space Grotesk' })).toPass({ timeout: 5_000 })
      // From below the turn ring of the Token above it, which has the turn when it rolls the higher initiative.
      expect(await read('20 ft', [440, 602], [610, 640], { weight: 600 }), `Ruler distance on ${url}`).toMatchObject({ font: 'Space Grotesk' })

      // The widest label still stands inside its Token's edge.
      const wide = await read('WMWMWM', [360, 435], [550, 475])
      const wideToken = await between(page, { x: 350, y: 350 }, { x: 560, y: 560 })
      expect(wide.box.x, `a wide label on ${url}`).toBeGreaterThan(wideToken.x + wideToken.width * 0.06)
      expect(wide.box.x + wide.box.width).toBeLessThan(wideToken.x + wideToken.width * 0.94)

      // The turns left stand inside their badge's outline. The DM zooms in on them first: at the fitted zoom their figures can
      // be too small to tell the fonts apart.
      if (page === dm) {
        const badges = await between(dm, { x: 175, y: 70 }, { x: 455, y: 350 })
        await dm.mouse.move(badges.x + badges.width / 2, badges.y + badges.height / 2)
        await dm.mouse.wheel(0, -300)
        await expect.poll(async () => (await between(dm, { x: 175, y: 70 }, { x: 455, y: 350 })).width).toBeGreaterThan(badges.width * 1.2)
        await mapFollowed(dm)
      }
      for (const [i, turns] of ['27', '274'].entries()) {
        const inside = await page.evaluate((i) => {
          const { left, top } = document.querySelector('canvas')!.getBoundingClientRect()
          const badge = window.__tokenLayer!.view.children[i].getChildByLabel('turnsLeft', true)!.children[0].getBounds()
          // Half a pixel more, so none of the outline is read where the badge falls between pixels.
          const line = badge.height * 0.08 + 0.5
          return { x: left + badge.x + line, y: top + badge.y + line, width: badge.width - 2 * line, height: badge.height - 2 * line }
        }, i)
        const number = await ink(dm, await painted(app, url), inside, turns, { light: false, round: true })
        expect(number, `turns left on ${url}`).toMatchObject({ font: 'Space Mono' })
        expect(number.box.width, `${turns} turns left on ${url}`).toBeLessThan(inside.width * 0.92)
      }
    }

    // The Turn Order Strip's cards still hold their text.
    const written = player.locator('.turn-order-strip li').locator('.name, .health, .line')
    await expect(written).toHaveCount(6)
    expect(await written.evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent))).toEqual([])
  }, undefined, { scale: SCALE }))

/** Holds back every font file the app asks for from now on, and notes every request to the network. */
async function holdFonts(app: ElectronApplication) {
  await app.evaluate(({ session }) => {
    const held: (() => void)[] = []
    const network: string[] = []
    let open = false
    Object.assign(globalThis, { fontsHeld: held, network, letFontsGo: () => ((open = true), held.splice(0).forEach((go) => go())) })
    session.defaultSession.webRequest.onBeforeRequest((details, answer) => {
      if (/^(https?|wss?):/.test(details.url)) network.push(details.url)
      if (details.url.endsWith('.woff2') && !open) held.push(() => answer({}))
      else answer({})
    })
  })
  const read = () => app.evaluate(() => { const g = globalThis as unknown as { fontsHeld: unknown[]; network: string[] }; return { held: g.fontsHeld.length, network: g.network } })
  return { read, letGo: () => app.evaluate(() => (globalThis as unknown as { letFontsGo: () => void }).letFontsGo()) }
}

test('on a slow start neither screen draws text in another font first, and the fonts come with the app (#425)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await openNarrowCombatTracker(dm)
    await tokensNamed(dm, ['Rag'])
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    const check = async (page: Page, url: 'dm.html' | 'player.html', fonts: Awaited<ReturnType<typeof holdFonts>>) => {
      // Time enough for a screen that does not wait to draw everything.
      await expect.poll(async () => (await fonts.read()).held).toBeGreaterThan(0)
      await page.waitForTimeout(2000)
      const early = await page.evaluate(() => ({ tokens: window.__tokenLayer?.view.children.length ?? 0, strip: document.querySelectorAll('.turn-order-strip li').length }))
      expect(early, `${url} before its fonts are there`).toEqual({ tokens: 0, strip: 0 })
      await fonts.letGo()
      await expect.poll(() => page.evaluate(() => window.__tokenLayer?.view.children.length ?? 0)).toBe(1)
      // The very first drawing: nothing has drawn the Token again since. The Map may be fitted again just after it, and then
      // the clip is a frame ahead of the picture and holds the Token's rings, which differ by over 0.8 from every font.
      let label: Awaited<ReturnType<typeof ink>> | undefined
      await expect.poll(async () => {
        label = await ink(dm, await painted(app, url), await between(page, { x: 100, y: 125 }, { x: 250, y: 225 }), 'Rag')
        return Math.min(...Object.values(label.differs))
      }, `letters on ${url}`).toBeLessThan(0.3)
      expect(label, `the first text on ${url}`).toMatchObject({ font: 'Space Grotesk' })
      expect((await fonts.read()).network).toEqual([])
    }

    let fonts = await holdFonts(app)
    await player.reload({ waitUntil: 'commit' })
    await check(player, 'player.html', fonts)
    await expect(player.getByRole('list', { name: 'Turn Order Strip' }).getByRole('listitem')).toHaveCount(1)

    fonts = await holdFonts(app)
    await dm.reload({ waitUntil: 'commit' })
    await check(dm, 'dm.html', fonts)
  }, undefined, { scale: SCALE }))
