// The Forged interface fits (#420): what the wider fonts clipped, wrapped or pushed out, at the two sizes the DM judges.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import type { StatBlock } from '../src/core/library'
import { aboveHotbar, folderSetting, newItem, openItem, openOnThisMap, openRow, openSettingsPage, openNote, openVault, pickTool, selectFirstEffectMarker, selectedDetails, selectedDetailsBox, setDetailsWidth, setItemWindowWidth, setOnThisMapWidth, toolOptions, vaultRow } from './dmPanels'
import { resizeDm, startCombat, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

const eachSize = async (app: ElectronApplication, dm: Page, check: (size: string) => Promise<void>) => {
  for (const [width, height] of [[1280, 800], [1920, 1080]]) {
    await resizeDm(app, dm, width, height)
    await check(`${width}x${height}`)
  }
}

const save = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: join(shots, `fit-${name}.png`) })
}

/** How far `inner` runs past the right edge of the room inside `outer`'s padding, in px. Measured in one go: an Item window moves a frame after a resize. */
async function pastRight(inner: Locator, outer: Locator): Promise<number> {
  return inner.evaluate((el, box) => {
    const room = box!.getBoundingClientRect().left + box!.clientLeft + box!.clientWidth - parseFloat(getComputedStyle(box!).paddingRight)
    return el.getBoundingClientRect().right - room
  }, await outer.elementHandle())
}

const tops = async (all: Locator) => new Set(await all.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))).size

/** The two highest scores have the longest text a score can have; the notes make the Details scroll, which costs it room. */
const TITAN: StatBlock = {
  id: 'titan', name: 'Titan', size: 'gargantuan', ac: 25, hp: 600, speed: '50 ft.',
  abilities: { str: 30, dex: 30, con: 11, int: 9, wis: 8, cha: 27 },
  text: 'It walks the marsh at night. '.repeat(120),
}

async function titanOnAMap(dm: Page) {
  await dm.evaluate(
    async ({ bytes, titan }) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Marsh' })
      await api.dispatch({ type: 'addToken', statBlock: titan, at: { x: 105, y: 105 } })
    },
    { bytes: [...solidPng(700, 700, [60, 90, 60])], titan: TITAN },
  )
}

/** Of each ability score: whether its modifier stands beside it or under it, and how far the text leaves its column. */
const abilityCells = (statBlock: Locator) =>
  statBlock.getByRole('table', { name: 'Ability scores' }).getByRole('cell').evaluateAll((cells) =>
    cells.map((cell) => {
      const line = (node: Node) => {
        const range = document.createRange()
        range.selectNodeContents(node)
        return range.getBoundingClientRect()
      }
      const [score, modifier, box] = [line(cell.firstChild!), line(cell.querySelector('.sb-mod')!), cell.getBoundingClientRect()]
      return { under: modifier.top >= score.bottom - 2, outside: Math.max(box.left - Math.min(score.left, modifier.left), Math.max(score.right, modifier.right) - box.right) }
    }),
  )

test('the Table View tool’s four rotations stay inside its options, in one row (#420)', () =>
  withApp(async (app, dm) => {
    await titanOnAMap(dm)
    await pickTool(dm, 'Table View')
    const options = toolOptions(dm, 'Table View')
    const turns = options.getByRole('button', { name: /^\d+°$/ })
    await expect(turns).toHaveCount(4)
    await eachSize(app, dm, async (size) => {
      expect(await tops(turns)).toBe(1)
      // What is above the Hotbar moves a moment after the window.
      await expect.poll(() => pastRight(turns.last(), options.locator('.panel-body'))).toBeLessThan(0.5)
      await save(dm, `rotation-${size}`)
    })
    // The least room there is for them, between wide panels: 280 px.
    await resizeDm(app, dm, 1280, 800)
    await setOnThisMapWidth(dm, 700)
    await openOnThisMap(dm)
    await expect.poll(async () => (await aboveHotbar(dm).boundingBox())!.width).toBeLessThanOrEqual(290)
    await save(dm, 'rotation-narrowest')
    for (const turn of await turns.all()) expect(await pastRight(turn, options.locator('.panel-body'))).toBeLessThan(0.5)
  }))

test('ability modifiers stand all beside or all under their scores, inside their columns (#420)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-fit-e2e-'))
  writeFileSync(join(folder, 'Lair.md'), 'Beware [[@Ancient Red Dragon]].\n')
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await titanOnAMap(dm)
      const expectCells = async (statBlock: Locator, under: boolean) => {
        await expect(statBlock).toBeVisible()
        await expect(async () => {
          const cells = await abilityCells(statBlock)
          expect(cells.map((c) => c.under)).toEqual(Array(6).fill(under))
          expect(Math.max(...cells.map((c) => c.outside))).toBeLessThan(0.5)
        }).toPass({ timeout: 3_000 })
      }
      const row = dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem', { name: 'Titan 1', exact: true })
      const detail = selectedDetails(dm).getByRole('article', { name: 'Titan Stat Block' })
      await row.click()
      await eachSize(app, dm, async (size) => {
        await expectCells(detail, true)
        await save(dm, `abilities-${size}`)
      })
      // As wide as the Details were at first until #392, there is room beside every score.
      await setDetailsWidth(dm, 440)
      await expectCells(detail, false)
      await save(dm, 'abilities-wide')
      await setDetailsWidth(dm, 280)
      await expectCells(detail, true)
      await save(dm, 'abilities-narrowest')

      const dragon = await openItem(dm, 'Stat Blocks', 'Ancient Red Dragon')
      // An Item window is as wide as the widest Details.
      await expectCells(dragon.getByRole('article', { name: 'Ancient Red Dragon Stat Block' }), false)
      await save(dm, 'abilities-window')
      await dragon.getByRole('button', { name: 'Close' }).click()

      await (await openNote(dm, 'Lair')).getByRole('link', { name: 'Ancient Red Dragon', exact: true }).hover()
      await expectCells(dm.locator('.note-library-preview'), true)
      await save(dm, 'abilities-hover-card')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('the Details show their whole HP row at every width: HP, Max and Temp together, beside the ±HP box or, where they are too narrow for that, under it (#420)', () =>
  withApp(async (app, dm) => {
    await titanOnAMap(dm)
    await dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem', { name: 'Titan 1', exact: true }).click()
    const detail = selectedDetails(dm)
    const numbers = detail.locator('.hp-field')
    const change = detail.getByRole('textbox', { name: 'Damage or heal Titan 1' })
    await expect(numbers).toHaveCount(3)
    const top = async (field: Locator) => (await field.boundingBox())!.y
    const panel = selectedDetailsBox(dm)
    /** All of it in the panel, the three numbers on one line, and the ±HP box on that too or above it. */
    const expectWhole = async (width: number, beside: boolean) => {
      await expect(panel).toHaveCSS('width', `${width}px`)
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      expect(await pastRight(numbers.last(), panel.locator('.panel-body'))).toBeLessThan(0.5)
      expect(await tops(numbers)).toBe(1)
      expect((await change.boundingBox())!.width).toBeGreaterThanOrEqual(50)
      const under = (await top(numbers.first())) - (await top(change))
      if (beside) expect(Math.abs(under)).toBeLessThan(25)
      else expect(under).toBeGreaterThan(25)
    }
    await eachSize(app, dm, async (size) => {
      await expectWhole(340, false)
      await save(dm, `hp-${size}`)
    })
    await setDetailsWidth(dm, 440)
    await expectWhole(440, true)
    await setDetailsWidth(dm, 280)
    await expectWhole(280, false)
    await save(dm, 'hp-narrowest')
  }))

test('a long Notes folder keeps its buttons inside Settings (#420)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-fit-e2e-'))
  const notes = join(folder, 'ALongFolderNameWithoutAnySpacesOrDashesInIt', 'Campaign')
  mkdirSync(notes, { recursive: true })
  try {
    await withApp(async (app, dm) => {
      await titanOnAMap(dm)
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), notes)
      const page = await openSettingsPage(dm, 'Folders')
      const path = folderSetting(dm, 'Notes folder').getByText(notes, { exact: true })
      const [choose, open] = ['Choose…', 'Open folder'].map((name) => folderSetting(dm, 'Notes folder').getByRole('button', { name }))
      await eachSize(app, dm, async () => {
        await expect(path).toBeVisible()
        for (const button of [choose, open]) expect(await pastRight(button, page)).toBeLessThan(0.5)
        const [text, button] = [(await path.boundingBox())!, (await choose.boundingBox())!]
        expect(text.x + text.width).toBeLessThan(button.x)
        expect(await path.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      })
      await save(dm, 'folders')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('the Rounds of an Effect Marker’s duration show both digits (#420)', () =>
  withApp(async (app, dm) => {
    await titanOnAMap(dm)
    await startCombat(dm)
    await dm.evaluate(() =>
      window.dndSplitter.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 350, y: 350 }, sizeFt: 10, colour: '#ff7a1a', label: 'Fireball' } }),
    )
    await selectFirstEffectMarker(dm, 'Fireball')
    await dm.getByRole('region', { name: 'Selected Effect Marker' }).getByRole('button', { name: 'Until deleted' }).click()
    const duration = dm.getByRole('dialog', { name: 'Duration' })
    const rounds = duration.getByRole('spinbutton', { name: 'Rounds' })
    await rounds.fill('10')
    await eachSize(app, dm, async (size) => {
      // The arrows the browser draws in a number field take room too, so this is its own measure of what is cut off.
      expect(await rounds.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      // What is above the Hotbar moves a moment after the window.
      await expect.poll(() => pastRight(duration.getByText('Rounds', { exact: true }), duration)).toBeLessThan(0.5)
      await save(dm, `rounds-${size}`)
    })
  }))

test('the Stat Block editor doesn’t scroll sideways, and cuts its hints off with an ellipsis (#420)', () =>
  withApp(async (app, dm) => {
    const win = await newItem(dm, 'New Stat Block')
    const scrolls = win.locator('.item-window-body')
    await expect(win.getByPlaceholder('leather armor, shield')).toHaveCSS('text-overflow', 'ellipsis')
    await win.getByRole('button', { name: /from Library/i }).first().click()
    const picker = win.locator('.feature-picker')
    await expect(picker.getByRole('listitem').first()).toBeVisible()
    await eachSize(app, dm, async (size) => {
      expect(await scrolls.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      expect(await pastRight(picker.getByRole('searchbox', { name: 'Search Features' }), scrolls)).toBeLessThan(0.5)
      await picker.scrollIntoViewIfNeeded()
      await save(dm, `feature-picker-${size}`)
    })
  }))

test('what a new lair action does is typed in a field like the others, not the browser’s grey one (#420)', () =>
  withApp(async (_app, dm) => {
    await titanOnAMap(dm)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await tracker.getByLabel('Lair actions').first().click()
    const [name, text] = [tracker.getByLabel('New lair action name'), tracker.getByLabel('New lair action text')]
    await expect(text).toBeVisible()
    for (const property of ['background-color', 'color', 'border-top-color', 'font-size', 'padding-left'])
      await expect(text).toHaveCSS(property, await name.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property))
    await save(dm, 'lair-action')
  }))

test('a long name in the Vault shows in full; its size, AC and HP are cut short beside it until the Vault is wider (#420, #398)', () =>
  withApp(async (app, dm) => {
    const vault = await openVault(dm, 'Stat Blocks')
    const row = vaultRow(dm, 'Ancient Red Dragon')
    const [name, stats] = [row.locator('.name'), openRow(dm, 'Ancient Red Dragon').locator('.muted')]
    const cut = (part: Locator) => part.evaluate((el) => el.scrollWidth - el.clientWidth)
    await eachSize(app, dm, async (size) => {
      expect(await cut(name)).toBeLessThanOrEqual(0)
      expect(await cut(stats)).toBeGreaterThan(0)
      await expect(stats).toHaveCSS('text-overflow', 'ellipsis')
      // Room for its size at least, and all of it on hover.
      expect((await stats.boundingBox())!.width).toBeGreaterThan(80)
      await expect(openRow(dm, 'Ancient Red Dragon')).toHaveAttribute('title', /Gargantuan · AC 22 · HP 546/)
      const [rowBox, nameBox, statsBox] = [(await row.boundingBox())!, (await name.boundingBox())!, (await stats.boundingBox())!]
      expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(statsBox.x)
      expect(nameBox.y + nameBox.height).toBeLessThanOrEqual(rowBox.y + rowBox.height)
      await save(dm, `vault-long-name-${size}`)
    })
    await setItemWindowWidth(dm, vault, 440)
    for (const part of [name, stats]) expect(await cut(part)).toBeLessThanOrEqual(0)
    await save(dm, 'vault-long-name-440')
  }))
