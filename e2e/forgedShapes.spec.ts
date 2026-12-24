// The Forged interface's fonts, corner sizes and shadows (#418), the same in every Theme.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { StatBlock } from '../src/core/library'
import { characterSheetPdf } from '../src/main/characterSheetFixtures'
import { clickMap, openConditionsBox, openNarrowCombatTracker, resizeDm, showTableViewWindow, startCombat, windowFor, withApp } from './electronApp'
import { pickFile, themeColour } from './notionExport'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

const TEXT = 'Commissioner'
const HEADING = 'Space Grotesk'
const NUMBER = 'Space Mono'

/** The fonts that really draw the text of `target`, by family; one that is not a font file the app loaded is marked. */
async function drawnIn(dm: Page, target: Locator): Promise<string[]> {
  await dm.evaluate(() => document.fonts.ready)
  // Handed over through the window: an attribute on it would make a Note's editor draw it again.
  await target.evaluate((el) => Object.assign(window, { fontProbe: el }))
  const cdp = await dm.context().newCDPSession(dm)
  try {
    await cdp.send('DOM.enable')
    await cdp.send('CSS.enable')
    await cdp.send('DOM.getDocument')
    const { result } = await cdp.send('Runtime.evaluate', { expression: 'window.fontProbe' })
    const { nodeId } = await cdp.send('DOM.requestNode', { objectId: result.objectId! })
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    return [...new Set(fonts.map((f) => f.familyName.replace(/( (Thin|Light|Regular|Medium|SemiBold|Bold))+$/, '') + (f.isCustomFont ? '' : ' (from the computer)')))]
  } finally {
    await cdp.detach()
  }
}

const expectFont = async (dm: Page, target: Locator, font: string) => {
  await expect(target).toBeVisible()
  // Again if the editor redraws it in between.
  await expect(async () => expect(await drawnIn(dm, target), String(target)).toEqual([font])).toPass({ timeout: 5_000 })
}

/** Blurred shadows in the shadow colour of the Theme that is on, as the browser computes them. */
async function themeShadow(dm: Page) {
  const colour = await themeColour(dm, '--shadow')
  return (x: number, y: number, blur: number) => `${colour} ${x}px ${y}px ${blur}px 0px`
}

/** How far the text of `cell` runs past the cell's own box, in px. */
const textOutside = (cell: Locator) =>
  cell.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const [text, box] = [range.getBoundingClientRect(), el.getBoundingClientRect()]
    return Math.max(box.left - text.left, text.right - box.right, 0)
  })

const GOBLIN: StatBlock = {
  id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.',
  abilities: { str: 18, dex: 14, con: 11, int: 10, wis: 8, cha: 20 },
  actions: [{ name: 'Scimitar', text: 'Melee Weapon Attack: +4 to hit.' }],
}

async function goblinOnAMap(dm: Page) {
  await dm.evaluate(
    async ({ bytes, goblin }) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Marsh' })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addPc', name: 'Bran' })
    },
    { bytes: [...solidPng(700, 700, [60, 90, 60])], goblin: GOBLIN },
  )
}

test('text, headings and names, and numbers are drawn in the three fonts the app brings along (#418)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    await goblinOnAMap(dm)
    await startCombat(dm)
    const row = tracker.getByRole('listitem', { name: 'Goblin 1', exact: true })
    await row.click()
    const detail = dm.getByRole('region', { name: 'Detail window' })
    const statBlock = detail.getByRole('article', { name: 'Goblin Stat Block' })

    await expectFont(dm, tracker.getByRole('button', { name: 'Next turn' }), TEXT)
    await expectFont(dm, statBlock.locator('.sb-feature'), TEXT)

    await expectFont(dm, statBlock.getByRole('heading', { name: 'Goblin' }), HEADING)
    await expectFont(dm, statBlock.getByRole('heading', { name: 'Actions' }), HEADING)
    await expectFont(dm, row.locator('.row-name'), HEADING)
    await expectFont(dm, dm.locator('.map-tab-name'), HEADING)
    await expectFont(dm, dm.locator('.turn-name'), HEADING)

    await expectFont(dm, row.locator('.hp-readout'), NUMBER)
    await expectFont(dm, row.locator('.row-init'), NUMBER)
    await expectFont(dm, row.locator('.row-ac'), NUMBER)
    // At the Detail window's narrowest, the wider numbers stay inside their own columns.
    const abilities = statBlock.getByRole('table', { name: 'Ability scores' }).getByRole('cell')
    await expect(abilities).toHaveCount(6)
    for (const cell of await abilities.all()) {
      await expectFont(dm, cell, NUMBER)
      expect(await textOutside(cell)).toBeLessThan(0.5)
    }
    // The ±HP hint fits its box, squeezed here; the browser gives a hint no box of its own, so its width is measured apart.
    const hpBox = detail.getByRole('textbox', { name: 'Damage or heal Goblin 1' })
    const spare = await hpBox.evaluate((el: HTMLInputElement) => {
      const { fontFamily, fontSize } = getComputedStyle(el, '::placeholder')
      const probe = document.body.appendChild(document.createElement('span'))
      Object.assign(probe.style, { fontFamily, fontSize, position: 'absolute' })
      probe.textContent = el.placeholder
      const width = probe.getBoundingClientRect().width
      probe.remove()
      const { paddingLeft, paddingRight } = getComputedStyle(el)
      return el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - width
    })
    expect(spare).toBeGreaterThan(-1)
    if (shots) await dm.screenshot({ path: join(shots, 'forged-combat-1280.png') })
  }))

test('names in lists, and the titles of drawers and boxes, are in the heading font too (#418)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await openNarrowCombatTracker(dm)
    await goblinOnAMap(dm)
    await dm.evaluate(async (goblin) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 350, y: 350 }, to: { x: 490, y: 490 } }] })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 420, y: 140 }, sizeFt: 10, colour: '#ff7a1a', label: 'Fireball' } })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'startCombat' })
    }, GOBLIN)
    const sidebar = dm.locator('.sidebar')
    await expectFont(dm, sidebar.getByRole('region', { name: 'Areas' }).locator('.name'), HEADING)
    await expectFont(dm, sidebar.getByRole('region', { name: 'Effect Markers' }).locator('.name'), HEADING)
    if (shots) await dm.screenshot({ path: join(shots, 'forged-names-lists.png') })

    await clickMap(dm, 105, 105)
    await expectFont(dm, dm.getByRole('listbox', { name: 'Stack picker' }).locator('.stack-name').first(), HEADING)
    await dm.keyboard.press('Escape')

    await dm.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
    const box = await openConditionsBox(dm, 'Goblin 1')
    await expectFont(dm, box.getByText('Conditions on Goblin 1'), HEADING)
    await expectFont(dm, box.getByRole('option', { name: 'Poisoned' }), TEXT)
    await box.getByRole('option', { name: 'Poisoned' }).click()
    await expectFont(dm, box.locator('form').getByText('Poisoned', { exact: true }), HEADING)
    if (shots) await dm.screenshot({ path: join(shots, 'forged-names-conditions.png') })
    await dm.keyboard.press('Escape')
    await dm.keyboard.press('Escape')

    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const library = dm.getByRole('complementary', { name: 'Library' })
    await expectFont(dm, library.locator('.list .name').first(), HEADING)
    // The Feature picker's rows say what a Feature does: text, not names.
    await library.getByRole('button', { name: 'New Stat Block' }).click()
    await library.getByRole('button', { name: 'Add Actions from Library' }).click()
    await expectFont(dm, library.locator('.feature-picker-list .name').first(), TEXT)
    await library.getByRole('button', { name: 'Cancel' }).last().click()
    await library.getByRole('tab', { name: 'Conditions' }).click()
    await expectFont(dm, library.locator('td.name').first(), HEADING)
    await dm.getByRole('button', { name: 'Notes', exact: true }).click()
    await expectFont(dm, dm.getByRole('complementary', { name: 'Notes' }).locator('.notes-header strong'), HEADING)
  }))

test('a Handout’s outline on the Map is drawn in the font of its card on the Table View, headings too (#418)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-forged-e2e-'))
  writeFileSync(join(folder, 'Letter.md'), '# A letter\n\nMeet me at dawn.\n')
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate(
        async ({ path, bytes }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Marsh' })
          await api.dispatch({ type: 'addNotePin', path: 'Letter.md', x: 350, y: 350 })
        },
        { path: folder, bytes: [...solidPng(700, 700, [60, 90, 60])] },
      )
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      await dm.getByRole('button', { name: 'Note Pin Letter' }).click()
      await dm.getByRole('dialog', { name: 'Note window Letter' }).getByRole('button', { name: 'Show to players' }).click()
      await dm.getByRole('button', { name: 'Send to table' }).click()
      const [outline, card] = [dm.getByRole('group', { name: 'Handout Letter' }), player.locator('#handouts .handout-card')]
      for (const text of ['A letter', 'Meet me at dawn.']) {
        const [own, theirs] = [outline.getByText(text, { exact: true }), card.getByText(text, { exact: true })]
        await expect(own).toBeVisible()
        await expect(theirs).toBeVisible()
        expect(await drawnIn(dm, own), text).toEqual(await drawnIn(player, theirs))
        await expect(own).toHaveCSS('font-family', await theirs.evaluate((el) => getComputedStyle(el).fontFamily))
      }
      if (shots) await dm.screenshot({ path: join(shots, 'forged-handout-outline.png') })
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('the skill bonuses of a Character Sheet line up digit by digit (#418)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-forged-e2e-'))
  const pdf = join(folder, 'brannor.pdf')
  writeFileSync(pdf, await characterSheetPdf())
  try {
    await withApp(async (app, dm) => {
      await expect(dm.locator('.map-host canvas')).toBeVisible()
      const tracker = await openNarrowCombatTracker(dm)
      await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addPc', name: 'Bran' }))
      await tracker.getByRole('listitem', { name: 'Bran', exact: true }).click()
      await pickFile(app, pdf)
      const detail = dm.getByRole('region', { name: 'Detail window' })
      await detail.getByRole('button', { name: 'Import sheet…' }).click()
      const bonuses = detail.getByRole('list', { name: 'Skills' }).locator('li > span:last-child')
      await expect(bonuses).toHaveCount(18)
      await expectFont(dm, bonuses.first(), NUMBER)
      // Same right edge, and the sign and the digits each in one column.
      const places = await bonuses.evaluateAll((all) =>
        all.map((el) => {
          const text = el.firstChild!
          const range = document.createRange()
          return [...text.textContent!].map((_, i) => {
            range.setStart(text, i)
            range.setEnd(text, i + 1)
            return Math.round(range.getBoundingClientRect().right * 10) / 10
          }).reverse()
        }),
      )
      expect(new Set(places.map((p) => p[0])).size).toBe(1)
      expect(new Set(places.map((p) => p[1])).size).toBe(1)
      const table = detail.getByRole('table', { name: 'Abilities and saves' })
      await expectFont(dm, table.getByRole('cell').first(), NUMBER)
      if (shots) await detail.getByRole('article', { name: 'Character Sheet of Bran' }).screenshot({ path: join(shots, 'forged-sheet.png') })
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('chips, buttons and fields have 4 px corners, menus 8 px and windows 12 px, with shadows half as large again, in every Theme (#418)', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    await goblinOnAMap(dm)
    await startCombat(dm)
    const row = tracker.getByRole('listitem', { name: 'Goblin 1', exact: true })
    await row.click()

    const check = async () => {
      const shadow = await themeShadow(dm)
      for (const flat of [row, tracker.getByRole('button', { name: 'Next turn' }), row.getByRole('textbox', { name: 'Damage or heal Goblin 1' })]) {
        await expect(flat).toHaveCSS('border-radius', '4px')
      }
      await expect(tracker.getByRole('button', { name: 'Next turn' })).toHaveCSS('box-shadow', 'none')

      // A menu of the tracker, and one of the Tool Rail.
      await tracker.getByLabel('Add PC', { exact: true }).click()
      const trackerMenu = tracker.locator('.tracker-menu[open] .tracker-menu-body')
      // "Init" is a word: in the wide number font its box would cut it short.
      expect(await trackerMenu.getByRole('spinbutton', { name: 'New PC initiative' }).evaluate((el) => getComputedStyle(el, '::placeholder').fontFamily)).toContain(TEXT)
      await expect(trackerMenu).toHaveCSS('border-radius', '8px')
      await expect(trackerMenu).toHaveCSS('box-shadow', shadow(0, 9, 30))
      if (shots) await dm.screenshot({ path: join(shots, `forged-menu-${await dm.locator('html').evaluate((e) => getComputedStyle(e).colorScheme)}.png`) })
      await tracker.getByLabel('Add PC', { exact: true }).click()
      await dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Effect Markers', exact: true }).click()
      const railMenu = dm.getByRole('menu', { name: 'Effect Markers' })
      await expect(railMenu).toHaveCSS('border-radius', '8px')
      await expect(railMenu).toHaveCSS('box-shadow', shadow(0, 9, 30))
      await dm.keyboard.press('Escape')

      const turnBox = dm.getByRole('region', { name: 'Turn box' })
      await expect(turnBox).toHaveCSS('border-radius', '12px')
      await expect(turnBox).toHaveCSS('box-shadow', shadow(0, 9, 30))
      await dm.getByRole('button', { name: 'File', exact: true }).click()
      await expect(dm.getByRole('dialog', { name: 'File' })).toHaveCSS('border-radius', '12px')
      if (shots) await dm.screenshot({ path: join(shots, `forged-dialog-${await dm.locator('html').evaluate((e) => getComputedStyle(e).colorScheme)}.png`) })
    }
    await check()

    // Round things stay round.
    await expect(row.locator('.chip-face')).toHaveCSS('border-radius', '50%')

    await dm.getByRole('dialog', { name: 'File' }).getByRole('button', { name: 'Appearance…' }).click()
    const appearance = dm.getByRole('dialog', { name: 'Appearance' })
    await appearance.getByRole('radio', { name: 'Light', exact: true }).click()
    await expect(dm.locator('html')).toHaveCSS('color-scheme', 'light')
    await dm.keyboard.press('Escape')
    await expect(appearance).toHaveCount(0)
    await check()
  }))

test('Notes take the fonts, corners and shadows too, in the drawer and in a Note window; the Map’s labels keep theirs (#418)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-forged-e2e-'))
  writeFileSync(join(folder, 'Plans.md'), '# The marsh\n\nBeware the goblins.\n\n![[Clue]]\n\nLast line.\n')
  writeFileSync(join(folder, 'Clue.md'), 'A torn map.\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate(
        async ({ path, bytes }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Marsh' })
          await api.dispatch({ type: 'addNotePin', path: 'Plans.md', x: 350, y: 350 })
        },
        { path: folder, bytes: [...solidPng(700, 700, [60, 90, 60])] },
      )
      const checkNote = async (host: Locator) => {
        const note = host.getByRole('textbox', { name: 'Note text' })
        const line = note.locator('.cm-line', { hasText: 'Beware the goblins.' })
        await expectFont(dm, line, TEXT)
        await expect(line).toHaveCSS('font-size', '15px')
        await expectFont(dm, note.locator('.cm-lp-h1'), HEADING)
        const embed = note.locator('.note-embed')
        await expect(embed).toHaveCSS('border-radius', '8px')
        await expectFont(dm, embed.locator('.note-embed-title'), HEADING)
      }

      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Plans' }).click()
      await checkNote(drawer)
      if (shots) await dm.screenshot({ path: join(shots, 'forged-note-drawer.png') })
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()

      const pin = dm.getByRole('button', { name: 'Note Pin Plans' })
      await pin.click()
      const win = dm.getByRole('dialog', { name: 'Note window Plans' })
      await checkNote(win)
      await expect(win).toHaveCSS('border-radius', '12px')
      await expect(win).toHaveCSS('box-shadow', (await themeShadow(dm))(0, 9, 36))
      if (shots) await dm.screenshot({ path: join(shots, 'forged-note-window.png') })

      // What stands on the Map gets its font with the Map (#425).
      await expect(dm.locator('.note-pin .pin-label')).toHaveCSS('font-family', /^system-ui/)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
