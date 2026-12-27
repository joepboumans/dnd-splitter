// The interface's motion (#421): controls respond in 80 ms, menus, dialogs and drawers open in 180 ms, and none of it
// under the computer's "reduced motion". The times are the browser's own, from the events it fires as each one ends.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { effectMarkersButton, effectMarkersMenu, filePopup, helpDialog, libraryDrawer, noteEntry, noteWindow, openNote, openNotes, panelButton, selectEffectMarker, openTableViewSettings, settingsPage, settingsPageButton, settingsPopup, toolButton } from './dmPanels'
import { mapPoint, openNarrowCombatTracker, resizeDm, settled, withApp } from './electronApp'
import { themeColour } from './notionExport'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

interface Motion { kind: 'opening' | 'change'; on: string; ms: number }

/** Notes every CSS animation and transition from now on, each as it starts and with its time as it ends. */
async function watchMotion(dm: Page) {
  await dm.evaluate(() => {
    const started: string[] = []
    const ended: Motion[] = []
    Object.assign(window, { motion: { started, ended } })
    for (const type of ['animationstart', 'transitionrun', 'animationend', 'transitionend'] as const) {
      document.addEventListener(type, (e) => {
        const el = e.target as Element
        const on = el.className && typeof el.className === 'string' ? el.className : el.tagName
        if (type === 'animationstart' || type === 'transitionrun') return void started.push(on)
        ended.push({
          kind: type === 'animationend' ? 'opening' : 'change',
          on,
          ms: Math.round((e as AnimationEvent | TransitionEvent).elapsedTime * 1000),
        })
      }, true)
    }
  })
  const read = () => dm.evaluate(() => (window as unknown as { motion: { started: string[]; ended: Motion[] } }).motion)
  return {
    started: async () => (await read()).started,
    ended: async () => (await read()).ended,
    clear: () => dm.evaluate(() => {
      const { motion } = window as unknown as { motion: { started: string[]; ended: Motion[] } }
      motion.started.length = motion.ended.length = 0
    }),
  }
}

/** Every opening and change plays at a `rate` of its speed, so a test can act and measure while it is under way. */
async function playAt(dm: Page, rate: number) {
  const cdp = await dm.context().newCDPSession(dm)
  await cdp.send('Animation.enable')
  await cdp.send('Animation.setPlaybackRate', { playbackRate: rate })
}

const opacity = (l: Locator) => l.evaluate((el) => parseFloat(getComputedStyle(el).opacity))

/** `box` is still opening: part see-through. */
const expectOpening = async (box: Locator) => {
  await expect(box).toBeVisible()
  expect(await opacity(box), 'still opening').toBeLessThan(0.9)
}

/** A Map with a Goblin in Combat, a Note Pin, and the Combat Tracker open, at a laptop's size. */
async function arena(dm: Page, folder: string) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  const tracker = await openNarrowCombatTracker(dm)
  await dm.evaluate(
    async ({ bytes, folder }) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'setNotesFolder', path: folder })
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addToken', statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.', actions: [{ name: 'Scimitar', text: 'Melee Weapon Attack: +4 to hit.' }] }, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addNotePin', path: 'Cave.md', x: 350, y: 350 })
      await api.dispatch({ type: 'startCombat' })
    },
    { bytes: [...solidPng(700, 700, [60, 90, 60])], folder },
  )
  const row = tracker.getByRole('listitem', { name: 'Goblin 1', exact: true })
  await expect(row).toBeVisible()
  return { tracker, row }
}

type Parts = Awaited<ReturnType<typeof arena>>

async function withArena(body: (dm: Page, parts: Parts) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-motion-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  try {
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, 1280, 800)
      await body(dm, await arena(dm, folder))
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

/** One of each thing that opens: what it is, how the DM opens it, and what shows. Esc closes each. */
const openings = (dm: Page, { tracker, row }: Parts): [string, () => Promise<void>, Locator][] => [
  ['a Hotbar menu', () => effectMarkersButton(dm).click(), effectMarkersMenu(dm)],
  ['a Map tab’s menu', () => dm.getByRole('button', { name: 'Arena menu' }).click(), dm.getByRole('menu', { name: 'Arena menu' })],
  ['a Combat Tracker menu', () => tracker.getByLabel('Add PC', { exact: true }).click(), tracker.locator('.tracker-menu[open] .tracker-menu-body')],
  // It stays in the page while closed, so it has to open softly every time.
  ['that menu again', () => tracker.getByLabel('Add PC', { exact: true }).click(), tracker.locator('.tracker-menu[open] .tracker-menu-body')],
  ['the Conditions box', () => row.getByRole('button', { name: 'Add a Condition to Goblin 1' }).click(), dm.getByRole('dialog', { name: 'Add a Condition to Goblin 1' })],
  ['a dialog', () => panelButton(dm, 'Help').click(), helpDialog(dm)],
  ['File', () => panelButton(dm, 'File').click(), filePopup(dm)],
  ['Settings', () => panelButton(dm, 'Settings').click(), settingsPopup(dm)],
  ['the search', () => dm.keyboard.press('Control+Space'), dm.getByRole('dialog', { name: 'Search all', exact: true })],
  ['the Library drawer', () => panelButton(dm, 'Library').click(), libraryDrawer(dm)],
]

test('menus, dialogs and drawers open in 180 ms, and nothing on the Map moves with them (#421)', () =>
  withArena(async (dm, parts) => {
    const motion = await watchMotion(dm)
    for (const [what, open, box] of openings(dm, parts)) {
      await motion.clear()
      await open()
      await expect(box, what).toBeVisible()
      await expect.poll(async () => (await motion.ended()).filter((m) => m.kind === 'opening').map((m) => m.ms), { message: what }).toEqual([180])
      // Then it is whole, with nothing left see-through.
      await expect(box, what).toHaveCSS('opacity', '1')
      await dm.keyboard.press('Escape')
      await expect(box, what).toHaveCount(0)
    }

    // A Note Pin and the Item window it opens stand on the Map: they show at once.
    const pin = dm.getByRole('button', { name: 'Note Pin Cave' })
    await pin.click()
    const cave = dm.getByRole('dialog', { name: 'Item window Cave' })
    await expect(cave).toBeVisible()
    for (const still of [pin, cave]) {
      await expect(still).toHaveCSS('animation-name', 'none')
      await expect(still).toHaveCSS('transition-duration', '0s')
    }
  }))

/** What opens from inside a panel, a dialog or a drawer: how the DM gets there, how it opens, and what shows. */
const innerOpenings = (dm: Page): [string, () => Promise<unknown>, () => Promise<unknown>, Locator][] => {
  const library = libraryDrawer(dm)
  const text = noteWindow(dm, 'Cave').getByRole('textbox', { name: 'Note text' })
  return [
    ['the full text in the Turn box', async () => {}, () => dm.locator('.turn-line-text').first().click(), dm.locator('.turn-popover')],
    ['an Effect Marker’s duration', () => selectEffectMarker(dm, 'Fireball'), () => dm.getByRole('button', { name: 'Until deleted' }).click(), dm.getByRole('dialog', { name: 'Duration' })],
    ['the Fog Edge menu', () => openTableViewSettings(dm), () => settingsPage(dm, 'Table View').getByRole('button', { name: 'Fog Edge and Backdrop…' }).click(), dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })],
    ['the guided tour', () => panelButton(dm, 'Help').click(), () => helpDialog(dm).getByRole('button', { name: /tour/i }).click(), dm.locator('.tour-bubble')],
    ['the Notes tree’s menu', () => openNotes(dm), () => noteEntry(dm, 'Cave').click({ button: 'right' }), dm.getByRole('menu', { name: 'Notes tree menu' })],
    ['a Note’s / menu', async () => {
      await openNote(dm, 'Cave')
      await text.press('Control+End')
      await text.press('Enter')
    }, () => text.press('/'), dm.locator('.cm-tooltip-autocomplete')],
    ['a Note’s link menu', async () => {
      await text.press('Backspace')
      await text.press('[')
    }, () => text.press('['), dm.locator('.cm-tooltip-autocomplete')],
    ['the Feature picker', async () => {
      await text.press('Control+s')
      const note = noteWindow(dm, 'Cave')
      await expect(note.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
      // Under the folded Vault it stands where the Library opens (#400).
      await note.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(note).toHaveCount(0)
      await panelButton(dm, 'Library').click()
      await library.getByRole('button', { name: 'New Stat Block' }).click()
    }, () => library.getByRole('button', { name: 'Add Actions from Library' }).click(), library.getByRole('dialog', { name: 'Add Actions from Library' })],
  ]
}

for (const reduced of [false, true])
  test(`what opens inside a panel, a dialog or a drawer ${reduced ? 'is there at once with reduced motion' : 'opens in 180 ms, in its place from the first moment'} (#421)`, () =>
    withArena(async (dm) => {
      await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 520, y: 200 }, sizeFt: 10, colour: '#ff7a1a', label: 'Fireball' } }))
      if (reduced) await dm.emulateMedia({ reducedMotion: 'reduce' })
      for (const [what, reach, open, box] of innerOpenings(dm)) {
        await test.step(what, async () => {
          await playAt(dm, 1)
          await reach()
          await settled(dm)
          await playAt(dm, 0.01)
          await open()
          if (reduced) {
            await expect(box, what).toBeVisible()
            expect(await opacity(box), what).toBe(1)
          } else await expectOpening(box)
          // The editor draws its menus far off screen until it has measured where they go.
          await expect(box, what).toBeInViewport()
          const first = (await box.boundingBox())!
          const times = await box.evaluate((el) => el.getAnimations().map((a) => {
            const { duration } = a.effect!.getTiming()
            a.finish()
            return duration
          }))
          expect(times, what).toEqual(reduced ? [] : [180])
          await expect(box, what).toHaveCSS('opacity', '1')
          expect(await box.boundingBox(), what).toEqual(first)
          if (shots) await dm.screenshot({ path: `${shots}/motion-inner-${what.replace(/\W+/g, '-')}${reduced ? '-reduced' : ''}.png` })
          await dm.keyboard.press('Escape')
          await expect(box, what).toHaveCount(0)
        })
      }
    }))

test('a control responds to hover and press in 80 ms (#421)', () =>
  withArena(async (dm, { row, tracker }) => {
    const motion = await watchMotion(dm)
    const button = tracker.getByRole('button', { name: 'Previous turn' })
    const colour = (role: string) => themeColour(dm, `--${role}`)
    const changes = async () => [...new Set((await motion.ended()).map((m) => `${m.kind} ${m.ms}`))]
    await expect(button).toHaveCSS('border-top-color', await colour('line'))

    await motion.clear()
    await button.hover()
    await expect(button).toHaveCSS('border-top-color', await colour('muted'))
    await expect.poll(changes).toEqual(['change 80'])

    await motion.clear()
    await dm.mouse.down()
    await expect(button).toHaveCSS('border-top-color', await colour('accent'))
    await expect.poll(changes).toEqual(['change 80'])
    if (shots) await tracker.screenshot({ path: `${shots}/motion-pressed.png` })
    await dm.mouse.up()

    // A row of the Combat Tracker, and a tool that turns on.
    await dm.mouse.move(640, 5)
    await expect(button).toHaveCSS('border-top-color', await colour('line'))
    await motion.clear()
    await row.hover()
    await expect.poll(changes).toEqual(['change 80'])
    await motion.clear()
    await toolButton(dm, 'Ruler').click()
    await expect(toolButton(dm, 'Ruler')).toHaveCSS('background-color', await colour('accent'))
    await expect.poll(changes).toEqual(['change 80'])
  }))

test('with reduced motion nothing fades: menus, dialogs, drawers and controls change at once (#421)', () =>
  withArena(async (dm, parts) => {
    const motion = await watchMotion(dm)
    // First with motion, so the rest of this test cannot pass by watching nothing.
    await panelButton(dm, 'File').click()
    await expect.poll(async () => (await motion.started()).length).toBeGreaterThan(0)
    await dm.keyboard.press('Escape')

    await dm.emulateMedia({ reducedMotion: 'reduce' })
    await dm.mouse.move(640, 5)
    await motion.clear()
    for (const [what, open, box] of openings(dm, parts)) {
      await open()
      await expect(box, what).toBeVisible()
      expect(await opacity(box), what).toBe(1)
      await dm.keyboard.press('Escape')
      await expect(box, what).toHaveCount(0)
    }
    await parts.row.hover()
    await parts.tracker.getByRole('button', { name: 'Previous turn' }).hover()
    await toolButton(dm, 'Ruler').click()
    await expect(toolButton(dm, 'Ruler')).toHaveAttribute('aria-pressed', 'true')
    expect(await motion.started()).toEqual([])

    // The guided tour's spotlight, which glides from control to control, jumps there too.
    await dm.keyboard.press('?')
    await helpDialog(dm).getByRole('button', { name: /tour/i }).click()
    const tour = dm.getByRole('dialog', { name: 'Guided tour' })
    await tour.getByRole('button', { name: 'Next' }).click()
    await expect(tour).toBeVisible()
    expect(await motion.started()).toEqual([])
  }))

test('Esc, typing and a click work while a menu, dialog or drawer is still opening (#421)', () =>
  withArena(async (dm, parts) => {
    // 180 ms takes 18 s here: whatever works now does not wait for it.
    await playAt(dm, 0.01)
    for (const [what, open, box] of openings(dm, parts)) {
      await test.step(what, async () => {
        await open()
        await expectOpening(box)
        await dm.keyboard.press('Escape')
        await expect(box).toHaveCount(0)
      })
    }

    // Typing.
    const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
    await dm.keyboard.press('Control+Space')
    await dm.keyboard.type('gob')
    await expect(search.getByRole('combobox')).toHaveValue('gob')
    await expectOpening(search)
    await dm.keyboard.press('Escape')

    // A click in a menu and in a dialog.
    const menu = effectMarkersMenu(dm)
    await effectMarkersButton(dm).click()
    await expectOpening(menu)
    await menu.getByRole('menuitemradio', { name: 'Cone', exact: true }).click()
    await expect(menu).toHaveCount(0)
    await expect(effectMarkersButton(dm)).toHaveAttribute('title', /^Cone/)
    const file = filePopup(dm)
    await panelButton(dm, 'File').click()
    await expectOpening(file)
    await dm.keyboard.press('Escape')
    await panelButton(dm, 'Settings').click()
    await expectOpening(settingsPopup(dm))
    await settingsPageButton(dm, 'Appearance').click()
    await expect(settingsPage(dm, 'Appearance')).toBeVisible()
  }))

test('what opens is in its place from the first moment, so what is measured then holds (#421)', () =>
  withArena(async (dm, parts) => {
    for (const [what, open, box] of openings(dm, parts)) {
      await test.step(what, async () => {
        await playAt(dm, 0.01)
        await open()
        await expectOpening(box)
        const first = (await box.boundingBox())!
        if (shots) await dm.screenshot({ path: `${shots}/motion-opening-${what.replace(/\W+/g, '-')}.png` })
        await box.evaluate((el) => el.getAnimations().forEach((a) => a.finish()))
        await expect(box).toHaveCSS('opacity', '1')
        expect(await box.boundingBox()).toEqual(first)
        expect(first.x).toBeGreaterThanOrEqual(0)
        expect(first.y).toBeGreaterThanOrEqual(0)
        expect(first.x + first.width).toBeLessThanOrEqual(1280)
        expect(first.y + first.height).toBeLessThanOrEqual(800)
        if (shots) await dm.screenshot({ path: `${shots}/motion-open-${what.replace(/\W+/g, '-')}.png` })
        await dm.keyboard.press('Escape')
        await expect(box).toHaveCount(0)
      })
    }

    // The Conditions box places itself by its own size: beside its button, though measured as it opens.
    const plus = parts.row.getByRole('button', { name: 'Add a Condition to Goblin 1' })
    await plus.click()
    const box = dm.getByRole('dialog', { name: 'Add a Condition to Goblin 1' })
    await expectOpening(box)
    const [b, p] = [(await box.boundingBox())!, (await plus.boundingBox())!]
    expect(b.x).toBeCloseTo(p.x + p.width + 6, 0)
  }))

test('the Stack picker opens at the pointer in 180 ms too, and Esc closes it meanwhile (#421)', () =>
  withArena(async (dm) => {
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addToken', statBlock: { id: 'orc', name: 'Orc', size: 'medium', ac: 13, hp: 15, speed: '30 ft.' }, at: { x: 105, y: 105 } }))
    const motion = await watchMotion(dm)
    const at = await mapPoint(dm, 105, 105)
    const picker = dm.getByRole('listbox', { name: 'Stack picker' })
    await dm.mouse.click(at.x, at.y)
    await expect(picker).toBeVisible()
    await expect.poll(async () => (await motion.ended()).filter((m) => m.kind === 'opening').map((m) => m.ms)).toEqual([180])
    await dm.keyboard.press('Escape')
    await expect(picker).toHaveCount(0)
  }))
