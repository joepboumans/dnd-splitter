import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, type ElectronApplication, type JSHandle, type Locator, type Page } from '@playwright/test'
import type { BrowserWindow } from 'electron'
import { IPC } from '../src/shared/api'
import { currentElectronDisplaySetup, currentGpuSetup } from '../src/shared/electronDisplay.mjs'

/**
 * Launches the built app with a throwaway user-data folder, runs `body` once the DM View is up, then closes the
 * app and deletes the folder. Given a `keepUserData` folder instead, it uses that and keeps it, to test a restart.
 * A folder without settings starts as a returning DM's, with the guided tour taken (#282), unless `firstStart`.
 * `scale` is the display's scaling (devicePixelRatio), as on a Windows display set to 150%.
 * `maxFps` is how often the Map is drawn at most: on a fast monitor each app would otherwise keep a CPU core busy (#455).
 */
export async function withApp(body: (app: ElectronApplication, dm: Page) => Promise<void>, keepUserData?: string, { firstStart = false, scale = 1, maxFps = 30 } = {}): Promise<void> {
  const userData = keepUserData ?? mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  const settings = join(userData, 'settings.json')
  if (!firstStart && !existsSync(settings)) writeFileSync(settings, JSON.stringify({ tourSeen: true }))
  const display = displayForTests()
  const app = await electron.launch({
    args: ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...display.args, ...(scale !== 1 ? [`--force-device-scale-factor=${scale}`] : [])],
    env: { ...display.env, DND_SPLITTER_USER_DATA: userData, DND_SPLITTER_MAX_FPS: String(maxFps) },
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
 * The display the app's windows open on. Normally the same backend as `npm start` (ADR 0007): Wayland on WSL,
 * XWayland on native Linux Wayland desktops. With `E2E_HIDDEN=1` (`npm run test:e2e:hidden`) the
 * tests never take the desktop's focus or cursor. On Linux they then run inside `xvfb-run` and the windows open on its
 * invisible X screen; Wayland is cut off there so Electron can't reach the real desktop. On Windows the tests already
 * run on a hidden desktop, which the app inherits. Either way, WSL draws on the GPU.
 */
function displayForTests(): { env: Record<string, string>; args: string[] } {
  const gpu = currentGpuSetup()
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
 * canvas, the Table View window with its first model (null while nothing was Sent). On a busy computer the graphics can
 * take longer to start than an assertion waits.
 */
export async function windowFor(app: ElectronApplication, page: string): Promise<Page> {
  const find = () => app.windows().find((w) => !w.isClosed() && w.url().includes(page))
  await expect.poll(() => !!find(), { timeout: 20_000 }).toBe(true)
  const found = find()!
  if (page === 'dm.html') await found.locator('.map-host canvas').waitFor({ timeout: 20_000 })
  if (page === 'player.html') await found.waitForFunction(() => window.__playerModel !== undefined, undefined, { timeout: 20_000 })
  return found
}

/**
 * The main-process window showing `page`, or a handle to null while there is none. Looked up in the main process,
 * so a window being destroyed (the Table View window switching Mode) never leaves a stale handle. Its page goes a
 * moment before the window itself does, and asking that page for its URL throws, so it counts as gone.
 */
export function browserWindowShowing(app: ElectronApplication, page: string): Promise<JSHandle<BrowserWindow | null>> {
  return app.evaluateHandle(
    ({ BrowserWindow }, page) => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && !w.webContents.isDestroyed() && w.webContents.getURL().includes(page)) ?? null,
    page,
  )
}

/** The DM View at `width`×`height`, whatever the screen it runs on. */
export async function resizeDm(app: ElectronApplication, dm: Page, width: number, height: number): Promise<void> {
  await (await browserWindowShowing(app, 'dm.html')).evaluate((win, [width, height]) => {
    win!.unmaximize()
    win!.setFullScreen(false)
    win!.setSize(width, height)
  }, [width, height])
  await expect.poll(() => dm.evaluate(() => [window.outerWidth, window.outerHeight])).toEqual([width, height])
}

/** The Table View window, or a handle to null while it is Hidden. */
export const tableViewBrowserWindow = (app: ElectronApplication) => browserWindowShowing(app, 'player.html')

/** The Tool Rail's Effect Markers button; its title starts with the active Effect Marker tool's name ("Cone · …"). */
export const effectMarkersButton = (dm: Page): Locator => dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Effect Markers', exact: true })

/** Picks Sphere, Cone, Line or Cube from the Tool Rail's Effect Markers menu (ADR-0033). */
export async function pickEffectMarkerTool(dm: Page, name: 'Sphere' | 'Cone' | 'Line' | 'Cube'): Promise<void> {
  await effectMarkersButton(dm).click()
  await dm.getByRole('menu', { name: 'Effect Markers' }).getByRole('menuitemradio', { name, exact: true }).click()
}

/**
 * The Send box's count of Unsent Changes ("2 Unsent Changes"), or "Players see everything" when it is a pill
 * (ADR-0033).
 */
export function unsent(dm: Page): Locator {
  return dm.getByRole('region', { name: 'Send box' }).locator('strong, .send-box-calm')
}

/** Opens the Table View settings dialog from the Tool Rail (unless it is open already) and returns it. */
export async function tableViewSettings(dm: Page): Promise<Locator> {
  const dialog = dm.getByRole('dialog', { name: 'Table View settings' })
  if (!(await dialog.isVisible())) await dm.getByRole('button', { name: 'Table View settings', exact: true }).click()
  await expect(dialog).toBeVisible()
  return dialog
}

/**
 * Shows the Table View window from the Table View settings: picks the Table Display (a monitor's label from the
 * dropdown, or Windowed) and presses Show, which closes the settings.
 */
export async function showTableViewWindow(dm: Page, on = 'Windowed'): Promise<void> {
  const settings = await tableViewSettings(dm)
  const tableDisplay = settings.getByLabel('Table Display')
  if (on === 'Windowed') await tableDisplay.selectOption('')
  else await tableDisplay.selectOption({ label: on })
  await settings.getByRole('button', { name: 'Show Table View' }).click()
  await expect(settings).toBeHidden()
}

/**
 * Opens the Combat Tracker (ADR-0015), with it and the detail window at their narrowest, before a Map arrives: the Map
 * is then fitted to a canvas that placing a Token no longer narrows by the tracker's width, and the detail window docks
 * beside the Map instead of floating over it. Call it before `mapFit`.
 */
export async function openNarrowCombatTracker(dm: Page): Promise<Locator> {
  await dm.evaluate(async () => {
    await window.dndSplitter.setPanelWidth('combatTracker', 280)
    await window.dndSplitter.setPanelWidth('detailWindow', 280)
  })
  const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
  if (!(await tracker.isVisible())) {
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('t')
  }
  await expect(tracker).toHaveCSS('width', '280px')
  return tracker
}

/** Picks a Theme in File, Appearance…, and closes that. */
export async function pickTheme(dm: Page, name: string) {
  await dm.getByRole('button', { name: 'File', exact: true }).click()
  await dm.getByRole('dialog', { name: 'File' }).getByRole('button', { name: 'Appearance…' }).click()
  await tick(dm.getByRole('dialog', { name: 'Appearance' }).getByRole('radio', { name, exact: true }))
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
 * Where points of a `width` x `height` Map are on the DM View while the Map is fitted to the view (at 95%, centred),
 * as it stays until the DM pans or zooms: `onCanvas` relative to the Map canvas (a locator's `position`), `onPage` in page
 * coordinates (`dm.mouse`). Measured once, when the Map has followed its column: it is fitted again when a panel or the
 * detail window opens or closes (#216), so expect that panel to show, then call this again (or use `mapPoint`).
 */
export async function mapFit(dm: Page, width = 700, height = 700) {
  await mapFollowed(dm)
  const fit = await dm.evaluate(
    ({ width, height }) => {
      const canvas = document.querySelector('.map-host canvas')!.getBoundingClientRect()
      const zoom = Math.min(canvas.width / width, canvas.height / height) * 0.95
      return { left: canvas.left, top: canvas.top, zoom, x0: (canvas.width - width * zoom) / 2, y0: (canvas.height - height * zoom) / 2 }
    },
    { width, height },
  )
  const onCanvas = (x: number, y: number) => ({ x: fit.x0 + x * fit.zoom, y: fit.y0 + y * fit.zoom })
  const onPage = (x: number, y: number) => ({ x: fit.left + onCanvas(x, y).x, y: fit.top + onCanvas(x, y).y })
  return { onCanvas, onPage }
}

/** Where a Map point is on the page now, while the Map is fitted (see `mapFit`). */
export async function mapPoint(dm: Page, x: number, y: number, width = 700, height = 700) {
  return (await mapFit(dm, width, height)).onPage(x, y)
}

/** Clicks a point of a fitted 700 x 700 Map, where the DM View shows it now. */
export async function clickMap(dm: Page, x: number, y: number, options?: Parameters<Page['mouse']['click']>[2]) {
  const at = await mapPoint(dm, x, y)
  await dm.mouse.click(at.x, at.y, options)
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
 * Waits until the Map has followed its column (the detail window opening or closing moves the canvas), also when a
 * click holds that back for a double-click (#216): settled in two frames in a row, with the canvas in the same place.
 * It waits for the layout to change only once the change is under way, so expect the panel to show first. With a
 * mouse button down it never comes for a change made since the press: the Map takes that up on the release.
 */
export async function mapFollowed(dm: Page): Promise<void> {
  let last = ''
  await expect.poll(async () => {
    const before = last
    last = await dm.evaluate(() => new Promise<string>((done) => requestAnimationFrame(() => {
      const { x, y, width, height } = document.querySelector('.map-host canvas')!.getBoundingClientRect()
      done(window.__dmMapSettled?.() ? [x, y, width, height].join() : '')
    })))
    return last !== '' && last === before
  }, { intervals: [0, 20, 50] }).toBe(true)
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

/** Opens the Conditions box for `name` from its Detail window's + Condition…, or from `opener`, and returns the box. */
export async function openConditionsBox(dm: Page, name: string, opener?: Locator): Promise<Locator> {
  await (opener ?? dm.getByRole('region', { name: 'Detail window' }).getByRole('button', { name: '+ Condition…' })).click()
  const box = dm.getByRole('dialog', { name: `Add a Condition to ${name}` })
  await expect(box).toBeVisible()
  return box
}

/** Puts the Conditions box's entry `entry` on `name` until taken off, through its Detail window. */
export async function putCondition(dm: Page, name: string, entry: string): Promise<void> {
  const box = await openConditionsBox(dm, name)
  await box.getByRole('listbox', { name: 'Conditions to choose from' }).getByRole('option', { name: entry, exact: true }).click()
  await box.getByRole('button', { name: `Put on ${name}` }).click()
  await expect(box).toHaveCount(0)
}
