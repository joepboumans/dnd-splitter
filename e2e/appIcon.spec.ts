import { execFileSync } from 'node:child_process'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { browserWindowShowing, showTableViewWindow, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const clickMenu = (app: ElectronApplication, label: string) =>
  app.evaluate((_electron, label) => globalThis.__appTray!.menu.items.find((item) => item.label === label)!.click(), label)

/** The d20's yellow front face, in the middle of the logo. */
function expectYellowFace([r, g, b]: number[], where: string) {
  expect(r, where).toBeGreaterThan(230)
  expect(g, where).toBeGreaterThan(180)
  expect(b, where).toBeLessThan(110)
}

/** Shows the Table View window, which needs a Map. */
async function openTableView(app: ElectronApplication, dm: Page) {
  const png = [...solidPng(140, 140, [60, 90, 60])]
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Icon test' }), png)
  await showTableViewWindow(dm)
  await windowFor(app, 'player.html')
}

test('the tray icon and its Show DM View bring the DM View back to the front', () =>
  withApp(async (app) => {
    expect(await app.evaluate(() => globalThis.__appTray!.menu.items.map((item) => item.label))).toEqual(['Show DM View', 'Quit'])

    const dmWindow = await browserWindowShowing(app, 'dm.html')
    const state = () => dmWindow.evaluate((w) => ({ minimized: w!.isMinimized(), maximized: w!.isMaximized(), focused: w!.isFocused() }))
    await expect.poll(async () => (await state()).maximized).toBe(true)
    for (const bringBack of [() => app.evaluate(() => void globalThis.__appTray!.tray.emit('click')), () => clickMenu(app, 'Show DM View')]) {
      await dmWindow.evaluate((w) => w!.minimize())
      await expect.poll(async () => (await state()).minimized).toBe(true)
      await bringBack()
      await expect.poll(state).toEqual({ minimized: false, maximized: true, focused: true })
    }
  }))

test('the tray icon is the logo', () =>
  withApp(async (app) => {
    const { width, height, middle } = await app.evaluate(() => {
      const icon = globalThis.__appTray!.icon
      const { width, height } = icon.getSize()
      const at = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4
      return { width, height, middle: [...icon.toBitmap({ scaleFactor: 1 }).subarray(at, at + 4)] }
    })
    expect(width).toBeGreaterThanOrEqual(16)
    expect(height).toBe(width)
    const [b, g, r, alpha] = middle
    expectYellowFace([r, g, b], 'tray')
    expect(alpha).toBeGreaterThan(250)
  }))

test('Quit in the tray menu closes the app, a shown Table View window too', () =>
  withApp(async (app, dm) => {
    await openTableView(app, dm)
    const exited = new Promise<number | null>((resolve) => app.process().once('exit', resolve))
    // The app can be gone before it answers.
    await clickMenu(app, 'Quit').catch(() => undefined)
    expect(await exited).toBe(0)
  }))

/** The colour in the middle of the icon a window gives the Windows taskbar, "r,g,b", or "none". */
function taskbarIconColour(handle: string): string {
  const script = `
    Add-Type -AssemblyName System.Drawing
    Add-Type -Namespace Win -Name Api -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr w, uint m, IntPtr a, IntPtr b);'
    $icon = [Win.Api]::SendMessage([IntPtr]${handle}, 0x7F, [IntPtr]1, [IntPtr]0)
    if ($icon -eq [IntPtr]::Zero) { 'none'; exit }
    $picture = [System.Drawing.Icon]::FromHandle($icon).ToBitmap()
    $c = $picture.GetPixel($picture.Width / 2, $picture.Height / 2)
    "$($c.R),$($c.G),$($c.B)"`
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' }).trim()
}

test('the DM View and the Table View window carry the logo in the taskbar', () => {
  test.skip(process.platform !== 'win32', 'reads the icon back from Windows')
  return withApp(async (app, dm) => {
    await openTableView(app, dm)
    for (const page of ['dm.html', 'player.html']) {
      const handle = await (await browserWindowShowing(app, page)).evaluate((w) => String(w!.getNativeWindowHandle().readUInt32LE(0)))
      expectYellowFace(taskbarIconColour(handle).split(',').map(Number), page)
    }
  })
})
