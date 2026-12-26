import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { Session } from '../src/core'
import { dock, helpDialog, hotbar, openHelp, panelButton, sendBox } from './dmPanels'
import { resizeDm, settled, withApp } from './electronApp'
import { pixelsAt } from './pixels'

const tour = (dm: Page) => dm.getByRole('dialog', { name: 'Guided tour' })

async function openProject(app: ElectronApplication) {
  const userData = await app.evaluate(({ app }) => app.getPath('userData'))
  const { lastProjectPath } = JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8'))
  return Session.load(new Uint8Array(readFileSync(lastProjectPath))).dmModel()
}

test('the guided tour starts on first start, Skip ends it, and a restart does not show it again', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-first-start-'))
  try {
    await withApp(
      async (_app, dm) => {
        await expect(tour(dm)).toContainText('1 / ')
        await tour(dm).getByRole('button', { name: 'Skip tour' }).click()
        await expect(tour(dm)).toHaveCount(0)
      },
      userData,
      { firstStart: true },
    )
    await withApp(async (_app, dm) => {
      await expect(panelButton(dm, 'File')).toBeVisible()
      await dm.waitForTimeout(500)
      await expect(tour(dm)).toHaveCount(0)
    }, userData)
  } finally {
    rmSync(userData, { recursive: true, force: true })
  }
})

test('Take the tour again in Help starts the tour; Next walks it and Esc skips it', () =>
  withApp(async (_app, dm) => {
    await expect(tour(dm)).toHaveCount(0)
    await (await openHelp(dm)).getByRole('button', { name: 'Take the tour again' }).click()
    await expect(helpDialog(dm)).toHaveCount(0)
    await expect(tour(dm)).toContainText('Start with a Map')
    await tour(dm).getByRole('button', { name: 'Next' }).click()
    await expect(tour(dm)).toContainText('2 / ')
    await dm.keyboard.press('Escape')
    await expect(tour(dm)).toHaveCount(0)
  }))

test('Start with the sample Map opens a new unsaved Project with the Map, one Area and two Tokens', () =>
  withApp(
    async (app, dm) => {
      await tour(dm).getByRole('button', { name: 'Start with the sample Map' }).click()
      await expect(tour(dm)).toContainText('2 / 9')
      await expect(dm.getByRole('button', { name: 'Import a Map (PNG, JPG or .dd2vtt)' })).toBeHidden()

      const project = await openProject(app)
      expect(project.maps).toHaveLength(1)
      expect(project.calibration.pixelsPerSquare).toBe(40)
      expect(project.areas).toHaveLength(1)
      expect(project.tokens.map((t) => t.name)).toHaveLength(2)
      expect(project.tokens.every((t) => t.name.startsWith('Goblin'))).toBe(true)
    },
    undefined,
    { firstStart: true },
  ))

type Box = { x: number; y: number; width: number; height: number }
const box = async (l: Locator): Promise<Box> => (await l.boundingBox())!
const shots = process.env.E2E_SHOTS

/** Each step's title, what it points at on an empty Project and with the sample, and what its text says of that place. */
const STEPS: [string, (dm: Page, sample: boolean) => Locator, RegExp][] = [
  ['Start with a Map', (dm) => panelButton(dm, 'File'), /Import a Map/],
  ['This is your DM View', (dm) => dm.locator('.map-gap'), /Players never see this window/],
  ['The Hotbar: your tools', hotbar, /options show right above/],
  ['The Dock', dock, /On this Map/],
  ['The Table View window', (dm) => panelButton(dm, 'Table View settings'), /monitor/],
  ['The Send box', sendBox, /only see it when you Send/],
  ['Monsters', (dm) => panelButton(dm, 'Library'), /Library/],
  ['Combat', (dm, sample) => (sample ? dm.getByRole('complementary', { name: 'Combat Tracker' }) : panelButton(dm, 'Combat Tracker')), /left/],
  ['Lost?', (dm) => panelButton(dm, 'Help'), /Help/],
]

for (const size of [[1280, 800], [1920, 1080]] as const)
  for (const sample of [false, true])
    test(`every step of the guided tour finds its control ${sample ? 'with the sample' : 'on an empty Project'} in a ${size.join('x')} window`, () =>
      withApp(
        async (app, dm) => {
          await resizeDm(app, dm, size[0], size[1])
          const bubble = dm.locator('.tour-bubble')
          for (const [i, [title, at, text]] of STEPS.entries()) {
            await expect(bubble.getByRole('heading')).toHaveText(title)
            await expect(bubble).toContainText(`${i + 1} / ${STEPS.length}`)
            await expect(bubble).toContainText(text)
            // The spotlight is on the whole control, 6 px around it; the bubble is whole in the window and leaves the control in sight.
            const control = at(dm, sample && i > 0)
            await expect(control).toBeVisible()
            await expect.poll(async () => {
              await settled(dm)
              const [c, hole] = [await box(control), await box(dm.locator('.tour-hole'))]
              return [hole.x - c.x, hole.y - c.y, hole.width - c.width, hole.height - c.height].map(Math.round)
            }, { message: title }).toEqual([-6, -6, 12, 12])
            const [b, c, window] = [await box(bubble), await box(control), await dm.evaluate(() => ({ width: innerWidth, height: innerHeight }))]
            expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= window.width && b.y + b.height <= window.height, `${title}: bubble in the window`).toBe(true)
            if (title !== 'This is your DM View') expect(b.x + b.width <= c.x || c.x + c.width <= b.x || b.y + b.height <= c.y || c.y + c.height <= b.y, `${title}: bubble beside the control`).toBe(true)
            await expect(bubble).toHaveCSS('background-color', 'rgb(24, 24, 37)')
            if (shots) await dm.screenshot({ path: `${shots}/tour-${sample ? 'sample' : 'empty'}-${size[0]}-${i + 1}.png` })
            await bubble.getByRole('button', { name: i === 0 && sample ? 'Start with the sample Map' : i === STEPS.length - 1 ? 'Done' : 'Next' }).click()
          }
          await expect(tour(dm)).toHaveCount(0)
        },
        undefined,
        { firstStart: true },
      ))

test('an empty Project has a Send box with nothing to Send, clear of the Hotbar', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await expect(sendBox(dm)).toHaveText('Nothing to Send yet')
    await expect(sendBox(dm).getByRole('button')).toHaveCount(0)
    const [own, bar, window] = [await box(sendBox(dm)), await box(hotbar(dm)), await dm.evaluate(() => ({ width: innerWidth, height: innerHeight }))]
    expect([window.width - own.x - own.width, window.height - own.y - own.height]).toEqual([10, 10])
    expect(bar.x + bar.width).toBeLessThanOrEqual(own.x)
    expect(own.height).toBeLessThanOrEqual(48)
    await expect(sendBox(dm)).toHaveCSS('background-color', 'rgb(24, 24, 37)')
    // No Table View rectangle either, which would lie along the window's edges: they are as bare as the middle.
    const [middle, ...edges] = await pixelsAt(dm, dm, [{ x: 400, y: 200 }, { x: 400, y: 1 }, { x: 1, y: 14 }, { x: 1, y: 300 }, { x: 15, y: 10 }])
    expect(edges).toEqual(edges.map(() => middle))
    if (shots) await dm.screenshot({ path: `${shots}/empty-project-1280.png` })
  }))
