import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, type ElectronApplication, type JSHandle, type Locator, type Page } from '@playwright/test'
import type { BrowserWindow } from 'electron'
import { IPC, type AppStatus } from '../src/shared/api'
import { currentElectronDisplaySetup, currentGpuSetup } from '../scripts/electronDisplay.mjs'
import { openAppearance, selectedDetails, setDetailsWidth, openTableViewSettings } from './dmPanels'

/**
 * Launches the built app with a throwaway user-data folder, runs `body` once the DM View is up, then closes the
 * app and deletes the folder. Given a `keepUserData` folder instead, it uses that and keeps it, to test a restart.
 * A folder without settings starts as a returning DM's, with the guided tour taken (#282), unless `firstStart`.
 * `scale` is the display's scaling (devicePixelRatio), as on a Windows display set to 150%.
 * `maxFps` is how often the Map is drawn at most: on a fast monitor each app would otherwise keep a CPU core busy (#455).
 * `before` is a CommonJS file the main process runs before the app, to watch or hold up its start.
 * `env` goes on top of the app's environment.
 */
export async function withApp(body: (app: ElectronApplication, dm: Page) => Promise<void>, keepUserData?: string, { firstStart = false, scale = 1, maxFps = 30, before = '', env = {} as Record<string, string> } = {}): Promise<void> {
  const userData = keepUserData ?? mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  const settings = join(userData, 'settings.json')
  if (!firstStart && !existsSync(settings)) writeFileSync(settings, JSON.stringify({ tourSeen: true }))
  const display = displayForTests()
  const app = await electron.launch({
    args: [...(before ? ['-r', resolve(before)] : []), '.', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...display.args, ...(scale !== 1 ? [`--force-device-scale-factor=${scale}`] : [])],
    env: { ...display.env, DND_SPLITTER_USER_DATA: userData, DND_SPLITTER_MAX_FPS: String(maxFps), ...env },
  })
  try {
    await body(app, await windowFor(app, 'dm.html'))
  } finally {
    await app.close()
    // Windows can hold on to a file for a moment after the app has closed.
    if (!keepUserData) rmSync(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  }
}

/**
 * Drawing without a graphics card, with Mesa: a frame of the Map takes it about 50 ms, where Electron's own SwiftShader
 * took over 250 and tests timed out (#469).
 */
const MESA = { env: { LIBGL_ALWAYS_SOFTWARE: '1', GALLIUM_DRIVER: 'llvmpipe' }, args: ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl'] }

/**
 * The display the app's windows open on. Normally the same backend as `npm start` (ADR 0007): Wayland on WSL,
 * XWayland on native Linux Wayland desktops. With `E2E_HIDDEN=1` (`npm run test:e2e:hidden`) the
 * tests never take the desktop's focus or cursor. On Linux they then run inside `xvfb-run` and the windows open on its
 * invisible X screen; Wayland is cut off there so Electron can't reach the real desktop. On Windows the tests already
 * run on a hidden desktop, which the app inherits. Either way, WSL draws on the GPU, and GitHub's runners, which have
 * none, draw with Mesa.
 */
function displayForTests(): { env: Record<string, string>; args: string[] } {
  const gpu = process.env.CI && process.platform === 'linux' ? MESA : currentGpuSetup()
  const env = { ...process.env, ...gpu.env } as Record<string, string>
  if (process.env.E2E_HIDDEN !== '1' || process.platform === 'win32') {
    const display = currentElectronDisplaySetup()
    return { env: { ...env, ...display.env }, args: [...display.args, ...gpu.args] }
  }
  if (process.platform !== 'linux' || !env.DISPLAY) throw new Error('E2E_HIDDEN=1 needs an X server: use npm run test:e2e:hidden')
  delete env.WAYLAND_DISPLAY
  env.XDG_SESSION_TYPE = 'x11'
  return { env, args: ['--ozone-platform=x11', ...gpu.args] }
}

/**
 * Waits for the window showing `page` (e.g. `player.html`) and returns it once it is up: the DM View with its Map's
 * canvas, the Table View window visible with its first model (null while nothing was Sent). On a busy computer the graphics can
 * take longer to start than an assertion waits.
 */
export async function windowFor(app: ElectronApplication, page: string): Promise<Page> {
  const find = () => app.windows().find((w) => !w.isClosed() && w.url().includes(page))
  await expect.poll(() => !!find(), { timeout: 20_000 }).toBe(true)
  const found = find()!
  if (page === 'dm.html') await found.locator('.map-host canvas').waitFor({ timeout: 20_000 })
  if (page === 'player.html') {
    await found.waitForFunction(() => window.__playerModel !== undefined, undefined, { timeout: 20_000 })
    await expect.poll(async () => (await browserWindowShowing(app, page)).evaluate((w) => !!w?.isVisible()), { timeout: 20_000, intervals: [20, 50, 100] }).toBe(true)
  }
  return found
}

/** When the app has ended; to be asked before what ends it. */
export const closed = (app: ElectronApplication) => new Promise<void>((done) => app.once('close', () => done()))

/**
 * Clicks the button that ends the app, and waits for that end. The app can be gone before it answers the click. An app that ends before the
 * click was made did so unasked, and that still fails.
 */
export async function clickToEnd(app: ElectronApplication, button: Locator): Promise<void> {
  const ended = closed(app)
  await button.click().catch((error: Error) => {
    if (!error.message.includes('performing click action')) throw error
  })
  await ended
}

/**
 * Asks main something, and once more when main lost its answer ("Resulting promise was garbage collected"). It does when it clears its memory
 * in the middle of a long stretch of work, as with large pictures. Only for what may be asked twice.
 */
export const ask = <T>(question: () => Promise<T>): Promise<T> =>
  question().catch((error: Error) => {
    if (error.message.includes('garbage collected')) return question()
    throw error
  })

/**
 * The main-process window showing `page`, or a handle to null while there is none. Looked up in the main process,
 * so a window being destroyed (the Table View window switching Mode) never leaves a stale handle. Its page goes a
 * moment before the window itself does, and asking that page for its URL throws, so it counts as gone. While the Table View
 * window switches there are two (#515): this is the one players see.
 */
export function browserWindowShowing(app: ElectronApplication, page: string): Promise<JSHandle<BrowserWindow | null>> {
  return ask(() =>
    app.evaluateHandle(
      ({ BrowserWindow }, page) => {
        const showing = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.webContents?.isDestroyed() === false && w.webContents.getURL().includes(page))
        return showing.find((w) => w.isVisible()) ?? showing[0] ?? null
      },
      page,
    ),
  )
}

/**
 * Tells the DM View main's own status with `over` in it, as when a save failed or the Table Display is gone. It holds until
 * the next call, also in what main sends meanwhile, as it does after any change of the Project or a setting.
 */
export async function tellStatus(app: ElectronApplication, dm: Page, over: Partial<AppStatus>): Promise<void> {
  const page = await browserWindowShowing(app, 'dm.html')
  await page.evaluate((w, [channel, withModel]) => {
    const contents = w!.webContents as Electron.WebContents & { over?: object }
    if (!contents.over) {
      const send = contents.send.bind(contents)
      // The status is the whole of its own message, and the last part of the model's.
      contents.send = (to, ...args) => send(to, ...(to === channel || to === withModel ? [...args.slice(0, -1), { ...args.at(-1), ...contents.over }] : args))
    }
    contents.over = {}
  }, [IPC.status, IPC.dmModel] as const)
  const status = await dm.evaluate(() => new Promise<AppStatus>((done) => {
    const stop = window.dndSplitter.onStatus((s) => (stop(), done(s)))
    window.dndSplitter.ready()
  }))
  await page.evaluate((w, [channel, status, over]) => {
    Object.assign(w!.webContents, { over })
    w!.webContents.send(channel, status)
  }, [IPC.status, status, over] as const)
}

/** The DM View at `width`×`height`, whatever the screen it runs on, with its panels where they belong at that size. */
export async function resizeDm(app: ElectronApplication, dm: Page, width: number, height: number): Promise<void> {
  await (await browserWindowShowing(app, 'dm.html')).evaluate((win, [width, height]) => {
    win!.unmaximize()
    win!.setFullScreen(false)
    win!.setSize(width, height)
  }, [width, height])
  await expect.poll(() => dm.evaluate(() => [window.outerWidth, window.outerHeight])).toEqual([width, height])
  // The page has its new width a moment before the frame in which it hears of it. Until then a panel that follows the window by a
  // script is as wide as before, which is never painted but can be measured.
  await dm.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}

/** The Table View window, or a handle to null while it is Hidden. */
export const tableViewBrowserWindow = (app: ElectronApplication) => browserWindowShowing(app, 'player.html')

/** The Table View window with a page of about `width`×`height`: with display scaling it can come out a few pixels larger. */
export async function resizeTableView(app: ElectronApplication, player: Page, width: number, height: number): Promise<void> {
  await (await tableViewBrowserWindow(app)).evaluate((win, [width, height]) => win!.setContentSize(width, height), [width, height])
  await expect.poll(() => player.evaluate(([width, height]) => Math.max(Math.abs(innerWidth - width), Math.abs(innerHeight - height)), [width, height])).toBeLessThan(4)
}

/**
 * The Send box's count of Unsent Changes ("2 Unsent Changes"), or "Players see everything" when it is a pill
 * (ADR-0033).
 */
export function unsent(dm: Page): Locator {
  return dm.getByRole('region', { name: 'Send box' }).locator('strong, .send-box-calm')
}

/**
 * Shows the Table View window from Settings, Table View: picks the Table Display (a monitor's label from the
 * dropdown, or Windowed) and presses Show, which closes the settings.
 */
export async function showTableViewWindow(dm: Page, on = 'Windowed'): Promise<void> {
  const settings = await openTableViewSettings(dm)
  const tableDisplay = settings.getByLabel('Table Display')
  if (on === 'Windowed') await tableDisplay.selectOption('')
  else await tableDisplay.selectOption({ label: on })
  await settings.getByRole('button', { name: 'Show Table View' }).click()
  await expect(settings).toBeHidden()
}

/**
 * Opens the Combat Tracker (ADR-0015), with it and the Details at their narrowest, before a Map arrives: the Map is
 * then fitted beside the tracker, which would otherwise open over it with the first Token.
 */
export async function openNarrowCombatTracker(dm: Page): Promise<Locator> {
  await setDetailsWidth(dm, 280)
  const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
  if (!(await tracker.isVisible())) {
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('t')
  }
  await expect(tracker).toHaveCSS('width', '280px')
  return tracker
}

/** Picks a Theme in Settings, Appearance, and closes that. */
export async function pickTheme(dm: Page, name: string) {
  await tick((await openAppearance(dm)).getByRole('radio', { name, exact: true }))
  await dm.keyboard.press('Escape')
  await expect(dm.getByRole('dialog')).toHaveCount(0)
}

/** Start combat from the Combat Tracker's header and Begin on the Start combat screen as it opens (ADR-0015). */
export async function startCombat(dm: Page): Promise<void> {
  await dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('button', { name: 'Start combat' }).click()
  const screen = dm.getByRole('dialog', { name: 'Start combat' })
  await screen.getByRole('button', { name: 'Begin' }).click()
  await expect(screen).toHaveCount(0)
}

/**
 * Where Map points are on the DM View now: `onCanvas` relative to the Map canvas (a locator's `position`), `onPage` in page
 * coordinates (`dm.mouse`). Measured once, when the Map is at rest: no panel moves it (#383), so it holds until the DM
 * pans or zooms, the window changes size, or a Combat Tracker row brings its Token into sight. A panel can lie over the
 * point: open the panels first, and the next Map is fitted beside them.
 */
export async function mapFit(dm: Page) {
  await mapFollowed(dm)
  const fit = await dm.evaluate(() => {
    const canvas = document.querySelector('.map-host canvas')!.getBoundingClientRect()
    const { view } = window.__tokenLayer!
    const [from, one] = [view.toGlobal({ x: 0, y: 0 }), view.toGlobal({ x: 1, y: 1 })]
    return { left: canvas.left, top: canvas.top, zoom: one.x - from.x, x0: from.x, y0: from.y }
  })
  const onCanvas = (x: number, y: number) => ({ x: fit.x0 + x * fit.zoom, y: fit.y0 + y * fit.zoom })
  const onPage = (x: number, y: number) => ({ x: fit.left + onCanvas(x, y).x, y: fit.top + onCanvas(x, y).y })
  return { onCanvas, onPage }
}

/** Where a Map point is on the page now (see `mapFit`). */
export async function mapPoint(dm: Page, x: number, y: number) {
  return (await mapFit(dm)).onPage(x, y)
}

/** Clicks a point of the Map, where the DM View shows it now. */
export async function clickMap(dm: Page, x: number, y: number, options?: Parameters<Page['mouse']['click']>[2]) {
  const at = await mapPoint(dm, x, y)
  await dm.mouse.click(at.x, at.y, options)
}

/** The page point of the bare Map that is furthest from any panel over it and from the window's edges (#383). */
export async function barePoint(dm: Page): Promise<{ x: number; y: number }> {
  // Just after a click on the Map the panels let clicks through, so none would count as over it (MapView's awaitSecondClick).
  await expect(dm.locator('.map-host.awaits-second-click')).toHaveCount(0)
  return dm.evaluate(() => {
    const step = 20
    const bare: { x: number; y: number }[] = []
    const covered: { x: number; y: number }[] = []
    for (let y = 0; y <= innerHeight; y += step) {
      for (let x = 0; x <= innerWidth; x += step) (document.elementFromPoint(x, y)?.matches('.map-host canvas') ? bare : covered).push({ x, y })
    }
    const room = (p: { x: number; y: number }) => Math.min(p.x, p.y, innerWidth - p.x, innerHeight - p.y, ...covered.map((c) => Math.hypot(c.x - p.x, c.y - p.y)))
    return bare.map((p) => ({ at: p, room: room(p) })).sort((a, b) => b.room - a.room)[0].at
  })
}

/**
 * Pans the Map as the DM does, with the right button, until a Map point is at the middle of the widest bare part of it,
 * clear of every panel over it (#383), or at the page point `to`. Works in any tool and leaves the selection alone. Call it with the panels open,
 * and measure Map points after it.
 */
export async function panClear(dm: Page, x: number, y: number, to?: { x: number; y: number }): Promise<void> {
  const from = await barePoint(dm)
  const clear = to ?? from
  const [width, height] = await dm.evaluate(() => [innerWidth, innerHeight])
  const within = (v: number, max: number) => Math.min(Math.max(v, 1), max - 2)
  await expect(async () => {
    const at = await mapPoint(dm, x, y)
    const [dx, dy] = [Math.round(clear.x - at.x), Math.round(clear.y - at.y)]
    if (dx || dy) {
      await dm.mouse.move(from.x, from.y)
      await dm.mouse.down({ button: 'right' })
      await dm.mouse.move(within(from.x + dx, width), within(from.y + dy, height), { steps: 4 })
      await dm.mouse.up({ button: 'right' })
    }
    const now = await mapPoint(dm, x, y)
    expect(Math.hypot(now.x - clear.x, now.y - clear.y)).toBeLessThan(2)
  }).toPass({ intervals: [0, 50, 100] })
}

/**
 * Ticks (or clears) a checkbox or radio and waits until it shows that. Use it instead of Playwright's `check()`:
 * the app's boxes follow the model, which comes back from the main process a moment after the click, and `check()`
 * reads the box straight away, so it fails on a fast display.
 */
export async function tick(box: Locator, on = true): Promise<void> {
  if ((await box.isChecked()) !== on) await box.click()
  await expect(box).toBeChecked({ checked: on })
}

/**
 * Waits until the Map is at rest: as large as the window, fitted if it is to be, and in the same place two frames in a row.
 * It waits for a change only once that is under way, so expect what the DM sees of it first.
 */
export async function mapFollowed(dm: Page): Promise<void> {
  let last = ''
  await expect.poll(async () => {
    const before = last
    last = await dm.evaluate(() => new Promise<string>((done) => requestAnimationFrame(() => {
      const { x, y, width, height } = document.querySelector('.map-host canvas')!.getBoundingClientRect()
      const from = window.__tokenLayer?.view.toGlobal({ x: 0, y: 0 })
      const to = window.__tokenLayer?.view.toGlobal({ x: 1000, y: 1000 })
      done(window.__dmMapSettled?.() ? [x, y, width, height, from?.x, from?.y, to?.x].join() : '')
    })))
    return last !== '' && last === before
  }, { intervals: [0, 20, 50] }).toBe(true)
}

/** Waits until all that comes to the Tokens a moment later is drawn in these windows: their images, and text and Wounds for the size they have on the screen now. */
export async function tokensSharp(...windows: Page[]): Promise<void> {
  for (const w of windows) await expect.poll(() => w.evaluate(() => window.__tokenLayer!.inspect().sharp), { timeout: 20_000 }).toBe(true)
}

/**
 * Returns a wait for the Table View window to show what it was last sent, with nothing moving or fading any more. On a
 * busy computer both the model's arrival and the animations take seconds, and until it arrives the old one is at rest.
 * Call it once the window shows, before the Send to wait for.
 */
export async function followSends(app: ElectronApplication, player: Page): Promise<() => Promise<void>> {
  const win = await tableViewBrowserWindow(app)
  const last = await win.evaluateHandle((w, channel) => {
    const last = { model: '' }
    const { webContents } = w!
    const send = webContents.send.bind(webContents)
    webContents.send = (to: string, ...values: unknown[]) => {
      if (to === channel) last.model = JSON.stringify(values[0])
      send(to, ...values)
    }
    return last
  }, IPC.playerModel)
  return async () => {
    const model = await last.evaluate((l) => l.model)
    await expect
      .poll(() => player.evaluate((model) => JSON.stringify(window.__playerModel) === model && window.__playerSettled!(), model), { timeout: 20_000 })
      .toBe(true)
  }
}

/** Waits for every running CSS transition and animation in `page` to finish, so boxes measured next are final. */
export async function settled(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))))
}

/** Opens the Conditions box for `name` from its Details' + Condition…, or from `opener`, and returns the box. */
export async function openConditionsBox(dm: Page, name: string, opener?: Locator): Promise<Locator> {
  await (opener ?? selectedDetails(dm).getByRole('button', { name: '+ Condition…' })).click()
  const box = dm.getByRole('dialog', { name: `Add a Condition to ${name}` })
  await expect(box).toBeVisible()
  return box
}

/** Puts the Conditions box's entry `entry` on `name` until taken off, through its Details. */
export async function putCondition(dm: Page, name: string, entry: string): Promise<void> {
  const box = await openConditionsBox(dm, name)
  await box.getByRole('listbox', { name: 'Conditions to choose from' }).getByRole('option', { name: entry, exact: true }).click()
  await box.getByRole('button', { name: `Put on ${name}` }).click()
  await expect(box).toHaveCount(0)
}
