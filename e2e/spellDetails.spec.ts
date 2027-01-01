import { expect, test, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, cutOff, inside, right, themeColour } from './boxes'
import { closeVault, itemWindow, newItem, openRow, openVault, setItemWindowWidth, toolButton, toolOptions, vaultFilters, vaultFiltersButton, vaultRow, vaultSearch, vaultWindow } from './dmPanels'
import { clickMap, followSends, resizeDm, showTableViewWindow, windowFor, withApp } from './electronApp'
import { importMap, setFolder, withNotes } from './notesFolder'

// What a Spell holds beside its area (#488, ADR-0041): the DM fills it in, and reads it wherever the Spell is shown.

const shots = process.env.E2E_SHOTS
const shot = async (page: Page, name: string) => void (shots && (await page.screenshot({ path: `${shots}/spell-details-${name}.png`, animations: 'disabled' })))
const SIZES = [[1280, 800], [1920, 1080]] as const

const LINES = [['Casting time', '1 reaction, which you take when a creature you can see misses you'], ['Range', '60 ft'], ['Save', 'Dex'], ['Duration', 'Up to 1 minute · Concentration']]
const TEXT = `${'Embers circle one creature you can see, and it sheds dim light for as long as they do. '.repeat(3).trim()}\n\nAt Higher Levels. The embers reach one more creature.`
const EMBER_WARD = { name: 'Ember Ward', level: 1, damageType: 'fire', castingTime: LINES[0][1], range: '60 ft', save: 'Dex', duration: 'Up to 1 minute', concentration: true, source: 'Homebrew', text: TEXT } as const

const addSpells = (dm: Page, spells: readonly unknown[]) =>
  dm.evaluate(async (spells) => {
    for (const spell of spells) {
      const r = await window.dndSplitter.library({ type: 'createSpell', spell: spell as never })
      if (!r.ok) throw new Error(r.error)
    }
  }, spells)
const savedSpell = (dm: Page, name: string) => dm.evaluate((name) => window.dndSplitter.loadLibrary().then((r) => (r.ok ? r.library.spells.find((s) => s.name === name) : undefined)), name)
const listed = (dm: Page) => vaultWindow(dm).getByRole('listitem').locator('.name').allTextContents()

/** The card names the Spell and what it is, then has a line for each detail in the Theme's colours, and its text whole. */
async function expectCard(dm: Page, card: Locator, { summary, lines, text }: { summary: string; lines: string[][]; text?: string }) {
  await expect(card.getByRole('heading')).toBeVisible()
  await expect(card.locator('.sb-type')).toHaveText(summary)
  await expect(card.locator('.sb-type')).toHaveCSS('color', await themeColour(dm, 'muted'))
  const rows = card.locator('.sb-line')
  await expect(rows).toHaveCount(lines.length)
  for (const [i, [label, value]] of lines.entries()) {
    const [term, said] = [rows.nth(i).locator('dt'), rows.nth(i).locator('dd')]
    await expect(term).toHaveText(label)
    await expect(said).toHaveText(value)
    await expect(term).toHaveCSS('color', await themeColour(dm, 'heading'))
    expect((await box(said)).x, `${value} beside ${label}`).toBeGreaterThanOrEqual(right(await box(term)) + 4)
    if (i) expect((await box(rows.nth(i))).y, `${label} under the last`).toBeGreaterThanOrEqual(bottom(await box(rows.nth(i - 1))))
  }
  if (!text) return
  const body = card.locator('.sb-notes')
  await expect(body).toHaveText(text)
  expect((await box(body)).y).toBeGreaterThan(bottom(await box(rows.last())))
  expect(await body.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), 'the text is not cut short').toBe(true)
}

for (const [width, height] of SIZES)
  test(`the DM makes a Spell with every detail and without an area, and its card, its row and Search all show them, at ${width}x${height} (#488)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, width, height)
      const editor = await newItem(dm, 'New Spell')
      const form = editor.getByRole('form', { name: 'New Spell' })
      const body = editor.locator('.item-window-body')
      await form.getByLabel('Name', { exact: true }).fill('Ember Ward')
      // A new one has an area, as before, and its texture.
      await expect(form.getByLabel('Shape')).toHaveValue('sphere')
      await expect(form.getByRole('group', { name: 'Texture' })).toBeVisible()
      await form.getByLabel('Shape').selectOption({ label: 'No area' })
      for (const gone of [form.getByLabel('Size in feet'), form.getByRole('group', { name: 'Texture' })]) await expect(gone).toHaveCount(0)

      const level = form.getByLabel('Level')
      await expect(level.locator('option')).toHaveText(['Unknown', 'Cantrip', '1st level', '2nd level', '3rd level', '4th level', '5th level', '6th level', '7th level', '8th level', '9th level'])
      await expect(level.locator('option:checked')).toHaveText('Unknown')
      await level.selectOption({ label: '1st level' })
      await form.getByLabel('Damage type').selectOption('fire')
      for (const [label, value] of [['Casting time', EMBER_WARD.castingTime], ['Range', '60 ft'], ['Save', 'Dex'], ['Duration', 'Up to 1 minute'], ['Source', 'Homebrew'], ['Text', TEXT]]) await form.getByLabel(label, { exact: true }).fill(value)
      await form.getByRole('button', { name: 'Concentration' }).click()

      // The fields stand under each other in the order of the card, each as wide as the next and in the Theme's colours.
      const fields = ['Name', 'Level', 'Shape', 'Damage type', 'Casting time', 'Range', 'Save', 'Duration', 'Source'].map((label) => form.getByLabel(label, { exact: true }))
      const places = await Promise.all(fields.map(box))
      for (const [i, place] of places.entries()) {
        if (i) expect(place.y, `field ${i}`).toBeGreaterThanOrEqual(bottom(places[i - 1]))
        expect(Math.abs(right(place) - right(places[0]))).toBeLessThanOrEqual(1)
        await expect(fields[i]).toHaveCSS('color', await themeColour(dm, 'text'))
      }
      for (const narrow of [false, true]) {
        if (narrow) await setItemWindowWidth(dm, editor, 300)
        // A field scrolls when its text is longer.
        expect((await cutOff(body)).filter((what) => !what.startsWith('<INPUT'))).toEqual([])
        await body.evaluate((b) => b.scrollTo(0, 0))
        await shot(dm, `editor-${narrow ? 'narrow-' : ''}${width}`)
      }
      await form.getByRole('button', { name: 'Save', exact: true }).click()
      const win = itemWindow(dm, 'Ember Ward')
      const shown = { summary: '1st level · No area · fire', lines: LINES, text: TEXT }
      for (const w of [300, 440]) {
        await setItemWindowWidth(dm, win, w)
        await expectCard(dm, win.getByRole('article', { name: 'Ember Ward Spell' }), shown)
        expect(await cutOff(win.locator('.item-window-body'))).toEqual([])
        await shot(dm, `card-${w}-${width}`)
      }
      expect(await savedSpell(dm, 'Ember Ward')).toEqual({ ...EMBER_WARD, id: 'ember-ward' })

      // An edit starts from them, and can take them away.
      await win.getByRole('button', { name: 'Edit Ember Ward' }).click()
      const edit = win.getByRole('form', { name: 'Edit Ember Ward' })
      await expect(edit.getByLabel('Level').locator('option:checked')).toHaveText('1st level')
      await expect(edit.getByLabel('Casting time')).toHaveValue(EMBER_WARD.castingTime)
      await edit.getByLabel('Level').selectOption({ label: 'Unknown' })
      await edit.getByLabel('Save', { exact: true }).fill('')
      await edit.getByRole('button', { name: 'Save', exact: true }).click()
      await expectCard(dm, win.getByRole('article', { name: 'Ember Ward Spell' }), { summary: 'No area · fire', lines: LINES.filter(([label]) => label !== 'Save') })
      const { level: _level, save: _save, ...rest } = EMBER_WARD
      expect(await savedSpell(dm, 'Ember Ward')).toEqual({ ...rest, id: 'ember-ward' })
      await dm.evaluate((spell) => window.dndSplitter.library({ type: 'updateSpell', spellId: 'ember-ward', spell }), EMBER_WARD)
      await win.getByRole('button', { name: 'Close' }).click()

      // Its row says what it is, and its tooltip the rest.
      await openVault(dm, 'Spells')
      await vaultWindow(dm).getByRole('button', { name: 'Reload Library' }).filter({ visible: true }).click()
      await vaultSearch(dm).fill('ember ward')
      const row = vaultRow(dm, 'Ember Ward')
      const about = row.locator('.about')
      await expect(about).toHaveText('1st · No area · fire')
      await expect(about).toHaveCSS('color', await themeColour(dm, 'muted'))
      expect(await about.evaluate((el) => el.scrollWidth <= el.clientWidth), 'whole').toBe(true)
      expect(apart(await box(about), await box(row.locator('.name')))).toBe(true)
      const tip = `Ember Ward\n1st · No area · fire\n${LINES.map((l) => l.join(' ')).join(' · ')}\n`
      expect(await openRow(dm, 'Ember Ward').getAttribute('title')).toContain(tip)
      await shot(dm, `row-${width}`)

      // Search all says what it is between its name and its kind, and the rest in the same tooltip.
      await dm.keyboard.press('Control+Space')
      const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
      await search.getByRole('combobox').fill('ember ward')
      const hit = search.getByRole('option').first()
      const parts = hit.locator('span')
      await expect(parts).toHaveText(['Ember Ward', '1st level · No area · fire', 'Spell'])
      await expect(parts.nth(1)).toHaveCSS('color', await themeColour(dm, 'muted'))
      const [name, what, kind] = await Promise.all([0, 1, 2].map((i) => box(parts.nth(i))))
      expect(right(name)).toBeLessThanOrEqual(what.x)
      expect(right(what)).toBeLessThanOrEqual(kind.x)
      expect(await parts.nth(1).evaluate((el) => el.scrollWidth <= el.clientWidth), 'whole').toBe(true)
      expect(await hit.getAttribute('title')).toBe(`${tip}Click to open it, Ctrl+click to keep it open`)
      await shot(dm, `search-all-${width}`)
    }))

/** A Spell of each level, most without an area. */
const LEVELS = Array.from({ length: 10 }, (_, level) => ({ name: `Hum ${level}`, level, ...(level === 3 ? { shape: 'cone', size: 15 } : {}) }))

for (const [width, height] of SIZES)
  test(`the Spells filters Area and Level are there once they tell Spells apart, leave only those picked, and keep room for the rows, at ${width}x${height} (#488)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, width, height)
      await openVault(dm, 'Spells')
      const panel = vaultFilters(dm)
      const group = (name: string) => panel.getByRole('group', { name, exact: true })
      await vaultFiltersButton(dm).click()
      // The built-in Spells all have an area, and none says its level: nothing to pick.
      await expect(group('Shape')).toBeVisible()
      for (const name of ['Area', 'Level']) await expect(group(name)).toHaveCount(0)
      const builtIn = (await listed(dm)).length
      await addSpells(dm, LEVELS)
      await vaultWindow(dm).getByRole('button', { name: 'Reload Library' }).filter({ visible: true }).click()

      await expect(group('Area').getByRole('button')).toHaveText([`With an area ${builtIn + 1}`, 'No area 9'])
      await expect(group('Level').getByRole('button')).toHaveText(['Cantrip 1', '1st 1', '2nd 1', '3rd 1', '4th 1', '5th 1', '6th 1', '7th 1', '8th 1', '9th 1', `Unknown ${builtIn}`])
      // Above the others, each chip whole and on the panel, none over another.
      const [area, levels, shape] = await Promise.all(['Area', 'Level', 'Shape'].map((name) => box(group(name))))
      expect(levels.y).toBeGreaterThanOrEqual(bottom(area))
      expect(shape.y).toBeGreaterThanOrEqual(bottom(levels))
      const chips = await Promise.all((await group('Level').getByRole('button').all()).map(box))
      for (const [i, chip] of chips.entries()) {
        expect(inside(chip, levels)).toBe(true)
        for (const other of chips.slice(i + 1)) expect(apart(chip, other)).toBe(true)
      }
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      expect((await box(vaultWindow(dm).locator('.vault-rows'))).height).toBeGreaterThanOrEqual(120)
      await shot(dm, `filters-${width}`)

      await group('Area').getByRole('button', { name: /^With an area/ }).click()
      await expect(group('Area').getByRole('button', { name: /^With an area/ })).toHaveCSS('background-color', await themeColour(dm, 'accent'))
      await expect(vaultRow(dm, 'Hum 3')).toBeVisible()
      await expect(vaultRow(dm, 'Hum 2')).toHaveCount(0)
      expect(await listed(dm)).toHaveLength(builtIn + 1)
      await group('Area').getByRole('button', { name: /^With an area/ }).click()
      await group('Area').getByRole('button', { name: /^No area/ }).click()
      await group('Level').getByRole('button', { name: /^Cantrip/ }).click()
      await group('Level').getByRole('button', { name: /^3rd/ }).click()
      await expect.poll(() => listed(dm)).toEqual(['Hum 0'])
      await expect(vaultFiltersButton(dm)).toHaveText('Filters (2)')
    }))

test('sixty Spells without an area leave the Recent Spells first, and Enter places the best match that has an area; one named in full opens (#488)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await importMap(dm)
    await addSpells(dm, [...Array.from({ length: 58 }, (_, i) => ({ name: `Aid of the Moon ${i + 1}`, level: 1 })), { name: 'Burning Dart', level: 0 }, { name: 'Web of Words', level: 1 }])
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addRecentSpell', name: 'Web' }))
    await openVault(dm, 'Spells')
    await expect(vaultRow(dm, 'Burning Dart')).toHaveCount(1)
    await expect.poll(async () => (await listed(dm)).slice(0, 2)).toEqual(['Web', 'Aid of the Moon 1'])
    await expect(vaultRow(dm, 'Web').getByText('recent', { exact: true })).toBeVisible()
    await shot(dm, 'recent-first')
    const placing = toolOptions(dm, 'Place Area')
    const marker = dm.getByRole('region', { name: 'Selected Effect Marker' }).getByRole('textbox', { name: 'Label' })
    const placeTop = async (query: string, name: string) => {
      await vaultSearch(dm).fill(query)
      await vaultSearch(dm).press('Enter')
      await expect(placing).toBeVisible()
      await clickMap(dm, 300, 400)
      await expect(marker).toHaveValue(name)
      await dm.keyboard.press('Escape')
      await expect(marker).toHaveCount(0)
    }
    await placeTop('', 'Web')
    // Burning Dart stands before Burning Hands by name, and has nothing to place.
    await placeTop('burning', 'Burning Hands')
    await vaultSearch(dm).fill('burning dart')
    await vaultSearch(dm).press('Enter')
    await expect(itemWindow(dm, 'Burning Dart').getByRole('article', { name: 'Burning Dart Spell' })).toBeVisible()
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(placing).toHaveCount(0)
  }))

test('a Library reference in a Note, its hover card and a Handout show a Spell’s details (#488)', () =>
  withNotes({ 'Plans.md': '# Plans\n\nShe casts [[@Ember Ward]].\n\n![[@Ember Ward]]\n' }, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1280, 800)
      await importMap(dm)
      await setFolder(dm, folder)
      await addSpells(dm, [EMBER_WARD])
      await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Plans.md', x: 600, y: 400 }))
      await openVault(dm, 'Spells')
      await expect(vaultRow(dm, 'Ember Ward')).toHaveCount(1)
      await closeVault(dm)
      await dm.getByRole('button', { name: 'Note Pin Plans' }).click()
      const win = itemWindow(dm, 'Plans')
      const shown = { summary: '1st level · No area · fire', lines: LINES, text: TEXT }
      const embed = win.locator('.note-embed')
      await expectCard(dm, embed, shown)
      expect(await cutOff(embed)).toEqual([])
      expect(right(await box(embed))).toBeLessThanOrEqual(right(await box(win)))
      await shot(dm, 'embed')

      await win.getByRole('link', { name: 'Ember Ward', exact: true }).hover()
      const hover = dm.locator('.cm-tooltip-hover')
      await expectCard(dm, hover, shown)
      await expect(hover).toHaveCSS('background-color', await themeColour(dm, 'panel'))
      expect((await box(hover)).width).toBeLessThanOrEqual(400)
      expect(await cutOff(hover)).toEqual([])
      await shot(dm, 'hover')
      await dm.mouse.move(5, 5)

      // Players get them as plain lines, as a Handout has no lists of terms.
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      const arrived = await followSends(app, player)
      await win.getByRole('button', { name: 'Show to players' }).click()
      await dm.getByRole('button', { name: /^Send/ }).click()
      await arrived()
      const card = player.locator('#handouts .handout-card .note-embed')
      // What it is, but not that it has nothing to place, which is the DM's to know.
      await expect(card.locator('em')).toHaveText('1st level · fire')
      await expect(card).not.toContainText('No area')
      for (const [label, value] of LINES) await expect(card).toContainText(`${label} ${value}`)
      const names = card.locator('strong')
      await expect(names).toHaveText(LINES.map(([label]) => label))
      const tops = await names.evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)))
      expect(new Set(tops).size, 'a line each').toBe(LINES.length)
      await shot(player, 'handout')
    }),
  ))
