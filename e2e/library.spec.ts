import { createServer } from 'node:http'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { closeVault, editItem, itemWindow, newItem, openItem, openRow, openTransfer, openVault, panelButton, pickEffectMarkerTool, reloadLibrary, selectedDetails, toolOptions, transferSection, vaultFilters, vaultFiltersButton, vaultPlace, vaultRow, vaultSearch, vaultSection, vaultWindow, type VaultSectionName } from './dmPanels'
import { browserWindowShowing, mapFit, resizeDm, withApp } from './electronApp'
import { solidPng } from './pngFixture'
import { box, right, themeColour } from './boxes'

const shots = process.env.E2E_SHOTS

/** The heading of a kind in the Vault, with how many there are. */
const heading = (dm: Page, name: VaultSectionName) => vaultWindow(dm).getByRole('heading', { level: 3 }).filter({ hasText: name })
const rows = (dm: Page) => vaultWindow(dm).getByRole('listitem')

/** Opens the Vault at the Stat Blocks of the sample Library, in a DM View wide enough that it stays whole as items open. */
async function openSampleLibrary(app: ElectronApplication, dm: Page) {
  await resizeDm(app, dm, 1700, 1000)
  const vault = await openVault(dm, 'Stat Blocks')
  await expect(heading(dm, 'Stat Blocks')).toHaveText('Stat Blocks 11')
  return vault
}

test('the sample Library is in the Vault, searchable, with a sectioned Stat Block in its Item window', { tag: '@core' }, () =>
  withApp(async (app, dm) => {
    await openSampleLibrary(app, dm)
    await vaultSearch(dm).fill('gob')
    await expect(rows(dm)).toHaveCount(1)
    const details = (await openItem(dm, 'Stat Blocks', 'Goblin')).getByLabel('Goblin Stat Block')
    await expect(details).toContainText('Armor Class15 (leather armor, shield)')
    await expect(details.getByRole('table', { name: 'Ability scores' })).toContainText('14 (+2)')
    await expect(details).toContainText('SkillsStealth +6')
    await expect(details.getByRole('region', { name: 'Actions' })).toContainText('Scimitar. Melee Weapon Attack:')

    await vaultSearch(dm).fill('dragon')
    const dragon = (await openItem(dm, 'Stat Blocks', 'Ancient Red Dragon')).getByLabel('Ancient Red Dragon Stat Block')
    await expect(dragon.getByRole('region', { name: 'Legendary Actions' })).toContainText('Can take 3 legendary actions')
    await expect(dragon).toContainText('Legendary Resistance (3/Day).')

    // Deleting the app's own Library folder and pressing Reload sets the sample up again.
    await vaultSearch(dm).fill('')
    rmSync(join(await app.evaluate(({ app }) => app.getPath('userData')), 'library'), { recursive: true, force: true })
    await reloadLibrary(dm)
    await expect(heading(dm, 'Stat Blocks')).toHaveText('Stat Blocks 11')
  }))

test('the DM adds, edits and deletes their own Spells in the Library', () =>
  withApp(async (app, dm) => {
    await openSampleLibrary(app, dm)
    const folder = join(await app.evaluate(({ app }) => app.getPath('userData')), 'library')
    const saved = () => JSON.parse(readFileSync(join(folder, 'library.json'), 'utf8'))
    const searingFan = vaultRow(dm, 'Searing Fan')
    const card = itemWindow(dm, 'Searing Fan')

    // Create: Save stays off until the size is a whole number; width is only asked for a line.
    const editor = (await newItem(dm, 'New Spell')).getByRole('form', { name: 'New Spell' })
    await editor.getByLabel('Name').fill('Searing Fan')
    await editor.getByLabel('Shape').selectOption('cone')
    await expect(editor.getByLabel('Width in feet')).toHaveCount(0)
    await editor.getByLabel('Size in feet').fill('ten')
    await expect(editor.getByRole('alert')).toHaveText('"size" must be a whole number of feet above 0')
    await expect(editor.getByRole('button', { name: 'Save' })).toBeDisabled()
    await editor.getByLabel('Size in feet').fill('15')
    await editor.getByLabel('Damage type').selectOption('fire')
    await editor.getByLabel('Duration').fill('Instantaneous')
    await editor.getByLabel('Text', { exact: true }).fill('Dex save, 3d6 fire.')
    await editor.getByRole('button', { name: 'Save' }).click()

    await expect(searingFan).toContainText('Cone · 15 ft · fire')
    await expect(card.getByLabel('Searing Fan Spell')).toContainText('Dex save, 3d6 fire.')
    expect(saved().spells).toEqual([
      { id: 'searing-fan', name: 'Searing Fan', shape: 'cone', size: 15, damageType: 'fire', duration: 'Instantaneous', text: 'Dex save, 3d6 fire.' },
    ])

    // Edit into a line, keeping fields the app does not know.
    const withCustom = saved()
    withCustom.spells[0].homebrew = true
    writeFileSync(join(folder, 'library.json'), JSON.stringify(withCustom))
    await card.getByRole('button', { name: 'Edit Searing Fan' }).click()
    const edit = card.getByRole('form', { name: 'Edit Searing Fan' })
    await edit.getByLabel('Shape').selectOption('line')
    await edit.getByLabel('Size in feet').fill('60')
    await edit.getByLabel('Width in feet').fill('10')
    const concentration = edit.getByRole('button', { name: 'Concentration' })
    await expect(concentration).toHaveAttribute('aria-pressed', 'false')
    await concentration.click()
    await expect(concentration).toHaveAttribute('aria-pressed', 'true')
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(searingFan).toContainText('Line · 60 × 10 ft · fire')
    expect(saved().spells[0]).toMatchObject({ shape: 'line', size: 60, width: 10, concentration: true, homebrew: true })

    // A broken entry written by hand is reported, not a crash.
    const broken = saved()
    broken.spells.push({ id: 'oops', name: 'Oops', shape: 'blob', size: 5 })
    writeFileSync(join(folder, 'library.json'), JSON.stringify(broken))
    await reloadLibrary(dm)
    await expect(vaultWindow(dm).getByText('1 Spell skipped')).toBeVisible()

    // Delete asks once more, and closes the window.
    await card.getByRole('button', { name: 'Delete Searing Fan' }).click()
    await card.getByRole('button', { name: 'Delete Searing Fan' }).click()
    await expect(searingFan).toHaveCount(0)
    await expect(card).toHaveCount(0)
    expect(saved().spells.map((s: { id: string }) => s.id)).toEqual(['oops'])
  }))

test('Reload downloads a URL image, shrinks it to a WebP in images/ and points the entry at it', async () => {
  const png = solidPng(1024, 600, [120, 40, 40])
  const server = createServer((req, res) => {
    if (req.url === '/boss.png') res.writeHead(200, { 'content-type': 'image/png' }).end(png)
    else res.writeHead(404).end()
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  try {
    await withApp(async (app, dm) => {
      await openSampleLibrary(app, dm)
      const folder = join(await app.evaluate(({ app }) => app.getPath('userData')), 'library')
      const statBlock = { name: 'Boss', size: 'large', ac: 17, hp: 90, speed: '30 ft.' }
      writeFileSync(
        join(folder, 'library.json'),
        JSON.stringify({
          schemaVersion: 1,
          statBlocks: [
            { id: 'boss', ...statBlock, image: `${base}/boss.png`, custom: 'kept' },
            { id: 'dead', ...statBlock, name: 'Dead Link', image: `${base}/gone.png` },
          ],
        }),
      )

      await reloadLibrary(dm)
      await expect(heading(dm, 'Stat Blocks')).toHaveText('Stat Blocks 2')
      await expect.poll(() => existsSync(join(folder, 'images', 'boss.webp'))).toBe(true)
      await expect.poll(() => JSON.parse(readFileSync(join(folder, 'library.json'), 'utf8')).statBlocks[0]).toMatchObject({ image: 'images/boss.webp', custom: 'kept' })
      expect(readFileSync(join(folder, 'images', 'boss.webp')).subarray(8, 12).toString('ascii')).toBe('WEBP')

      const size = await dm.evaluate(async () => {
        const image = await window.dndSplitter.libraryImage('boss')
        if (!image.ok) return null
        const bitmap = await createImageBitmap(new Blob([image.bytes as BlobPart]))
        return [bitmap.width, bitmap.height]
      })
      expect(size).toEqual([512, 300])

      // The dead link keeps its URL and warns, on its row and its card.
      const why = /Token Image not ready: Could not download .* 404.*Reload tries again/
      const warning = vaultRow(dm, 'Dead Link').getByRole('img', { name: why })
      await expect(warning).toBeVisible()
      expect(await warning.evaluate((el) => getComputedStyle(el).color)).toBe(await themeColour(dm, 'danger-text'))
      await expect(vaultRow(dm, 'Boss').getByRole('img')).toHaveCount(0)
      await openRow(dm, 'Dead Link').click()
      await expect(itemWindow(dm, 'Dead Link').getByText(why)).toBeVisible()
      if (shots) await dm.screenshot({ path: `${shots}/token-image-warning.png` })
      expect(JSON.parse(readFileSync(join(folder, 'library.json'), 'utf8')).statBlocks[1].image).toBe(`${base}/gone.png`)
    })
  } finally {
    server.close()
  }
})

test('the DM creates, edits, duplicates and deletes Stat Blocks in the Library', { tag: '@core' }, () =>
  withApp(async (app, dm) => {
    await openSampleLibrary(app, dm)
    const folder = join(await app.evaluate(({ app }) => app.getPath('userData')), 'library')
    const saved = () => JSON.parse(readFileSync(join(folder, 'library.json'), 'utf8'))
    const savedEntry = (id: string) => saved().statBlocks.find((s: { id: string }) => s.id === id)

    // Create: invalid input is flagged and Save stays off until it is fixed.
    const editor = (await newItem(dm, 'New Stat Block')).getByRole('form', { name: 'New Stat Block' })
    await editor.getByLabel('Name', { exact: true }).fill('Cave Troll')
    await editor.getByLabel('Size').selectOption('large')
    await editor.getByLabel('AC', { exact: true }).fill('15')
    await editor.getByLabel('HP', { exact: true }).fill('ninety')
    await expect(editor.getByRole('alert')).toHaveText('"hp" must be a whole number above 0')
    await expect(editor.getByRole('button', { name: 'Save' })).toBeDisabled()
    await editor.getByLabel('HP', { exact: true }).fill('84')
    await editor.getByLabel('Skills').fill('Perception +2')
    await editor.getByRole('group', { name: 'Actions', exact: true }).getByRole('button', { name: 'Add', exact: true }).click()
    await editor.getByLabel('Actions 1 name').fill('Club')
    await editor.getByLabel('Actions 1 text').fill('Melee Weapon Attack: +7 to hit, reach 10 ft., one target.')
    await editor.getByLabel('Token Image file').setInputFiles({ name: 'troll.png', mimeType: 'image/png', buffer: solidPng(900, 900, [40, 120, 40]) })
    await expect(editor.getByLabel('Token Image URL')).toHaveValue('troll.png')
    await editor.getByRole('button', { name: 'Save' }).click()

    // It is in the Library (Monster Tokens, #3, will place Tokens from it).
    await expect(heading(dm, 'Stat Blocks')).toHaveText('Stat Blocks 12')
    const troll = itemWindow(dm, 'Cave Troll')
    await expect(troll.getByLabel('Cave Troll Stat Block').getByRole('region', { name: 'Actions' })).toContainText('Club. Melee Weapon Attack:')
    expect(savedEntry('cave-troll')).toMatchObject({ name: 'Cave Troll', size: 'large', ac: 15, hp: 84, skills: { Perception: 2 }, image: 'images/cave-troll.webp' })
    expect(readFileSync(join(folder, 'images', 'cave-troll.webp')).subarray(8, 12).toString('ascii')).toBe('WEBP')
    await vaultSearch(dm).fill('troll')
    await expect(rows(dm)).toHaveCount(1)

    // Edit: fields written by hand that the app does not know survive.
    const withCustom = saved()
    withCustom.statBlocks.find((s: { id: string }) => s.id === 'cave-troll').lair = 'Under the bridge'
    writeFileSync(join(folder, 'library.json'), JSON.stringify(withCustom))
    await troll.getByRole('button', { name: 'Edit Cave Troll' }).click()
    const edit = troll.getByRole('form', { name: 'Edit Cave Troll' })
    await edit.getByLabel('HP', { exact: true }).fill('100')
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(troll.getByLabel('Cave Troll Stat Block')).toContainText('Hit Points100')
    expect(savedEntry('cave-troll')).toMatchObject({ hp: 100, lair: 'Under the bridge', image: 'images/cave-troll.webp' })

    // Duplicate makes a variant with its own Token Image, and opens it.
    await troll.getByRole('button', { name: 'Duplicate Cave Troll' }).click()
    const copy = itemWindow(dm, 'Cave Troll (copy)')
    await expect(copy.getByLabel('Cave Troll (copy) Stat Block')).toBeVisible()
    await expect(rows(dm)).toHaveCount(2)
    expect(savedEntry('cave-troll-copy')).toMatchObject({ name: 'Cave Troll (copy)', hp: 100, lair: 'Under the bridge', image: 'images/cave-troll-copy.webp' })
    expect(existsSync(join(folder, 'images', 'cave-troll-copy.webp'))).toBe(true)

    // Delete asks once more, then removes it and its image, leaving the original's.
    await copy.getByRole('button', { name: 'Delete Cave Troll (copy)' }).click()
    await copy.getByRole('button', { name: 'Delete Cave Troll (copy)' }).click()
    await expect(rows(dm)).toHaveCount(1)
    await expect(copy).toHaveCount(0)
    expect(savedEntry('cave-troll-copy')).toBeUndefined()
    expect(existsSync(join(folder, 'images', 'cave-troll-copy.webp'))).toBe(false)
    expect(existsSync(join(folder, 'images', 'cave-troll.webp'))).toBe(true)
  }))

test('the DM adds Features from the Library, scaled to the monster, and keeps Feature Templates of their own', () =>
  withApp(async (app, dm) => {
    await openSampleLibrary(app, dm)
    const folder = join(await app.evaluate(({ app }) => app.getPath('userData')), 'library')
    const saved = () => JSON.parse(readFileSync(join(folder, 'library.json'), 'utf8'))
    const wolfRider = () => saved().statBlocks.find((s: { id: string }) => s.id === 'wolf-rider')

    const editor = (await newItem(dm, 'New Stat Block')).getByRole('form', { name: 'New Stat Block' })
    const rider = itemWindow(dm, 'Wolf Rider')
    await editor.getByLabel('Name', { exact: true }).fill('Wolf Rider')
    await editor.getByLabel('AC', { exact: true }).fill('13')
    await editor.getByLabel('HP', { exact: true }).fill('30')
    for (const [ability, score] of Object.entries({ STR: '16', DEX: '12', CON: '10', INT: '10', WIS: '10', CHA: '10' }))
      await editor.getByLabel(ability, { exact: true }).fill(score)
    await editor.getByLabel('Challenge').fill('3 (700 XP)')

    // Pick two Features, previewed scaled to the Wolf Rider, added in the order ticked.
    await editor.getByRole('button', { name: 'Add Actions from Library' }).click()
    const picker = editor.getByRole('dialog', { name: 'Add Actions from Library' })
    await picker.getByRole('searchbox', { name: 'Search Features' }).fill('scimitar')
    await picker.getByText('Scimitar · 1d6 slashing · 2 monsters').click()
    await expect(picker.getByLabel('Preview')).toContainText('+3 to hit, reach 5 ft., one target. Hit: 4 (1d6 + 1) slashing damage.')
    const scimitar = picker.getByRole('button', { name: 'Pick Scimitar · 1d6 slashing · 2 monsters' })
    await scimitar.click()
    await expect(scimitar).toHaveAttribute('aria-pressed', 'true')
    await picker.getByRole('searchbox', { name: 'Search Features' }).fill('nimble')
    await picker.getByRole('button', { name: /^Pick Nimble Escape/ }).click()
    await picker.getByRole('button', { name: 'Add 2' }).click()
    await expect(picker).toBeHidden()
    await expect(editor.getByLabel('Actions 1 name')).toHaveValue('Scimitar')
    await expect(editor.getByLabel('Actions 1 text')).toHaveText('Melee Weapon Attack: +3 to hit, reach 5 ft., one target. Hit: 4 (1d6 + 1) slashing damage.')
    await expect(editor.getByLabel('Actions 2 text')).toHaveText('The wolf rider can take the Disengage or Hide action as a bonus action on each of its turns.')

    // Changing a score rescales; a missing one keeps the last wording and says why.
    await editor.getByLabel('DEX', { exact: true }).fill('18')
    await expect(editor.getByLabel('Actions 1 text')).toHaveText('Melee Weapon Attack: +6 to hit, reach 5 ft., one target. Hit: 7 (1d6 + 4) slashing damage.')
    await editor.getByLabel('CHA', { exact: true }).fill('')
    await expect(editor.getByRole('status')).toHaveText('Fill in ability scores and challenge to scale')
    await editor.getByLabel('CHA', { exact: true }).fill('10')
    await expect(editor.getByRole('status')).toBeHidden()

    // Detach makes it plain text; Make template turns it back into one.
    await editor.getByRole('button', { name: 'Detach Actions 2' }).click()
    await expect(editor.getByLabel('Actions 2 text')).toHaveValue('The wolf rider can take the Disengage or Hide action as a bonus action on each of its turns.')
    await editor.getByRole('button', { name: 'Make template of Actions 2' }).click()
    await expect(editor.getByLabel('Actions 2 template')).toHaveValue('{name} can take the Disengage or Hide action as a bonus action on each of its turns.')
    await editor.getByRole('button', { name: 'Save' }).click()
    await expect(rider.getByLabel('Wolf Rider Stat Block')).toContainText('+6 to hit')
    expect(wolfRider().actions[0]).toEqual({
      name: 'Scimitar',
      text: 'Melee Weapon Attack: +6 to hit, reach 5 ft., one target. Hit: 7 (1d6 + 4) slashing damage.',
      template: 'Melee Weapon Attack: {atk:dex} to hit, reach 5 ft., one target. Hit: {dmg:1d6+dex} slashing damage.',
    })

    // "Save as template" keeps a worked-out one, which the Vault's Feature Templates edit and delete.
    await rider.getByRole('button', { name: 'Edit Wolf Rider' }).click()
    const edit = rider.getByRole('form', { name: 'Edit Wolf Rider' })
    await edit.getByRole('button', { name: 'Add Traits from Library' }).click()
    const traits = edit.getByRole('dialog', { name: 'Add Traits from Library' })
    await traits.getByRole('searchbox', { name: 'Search Features' }).fill('pack tactics')
    await traits.getByText(/^Pack Tactics · The wolf has/).click()
    await traits.getByRole('button', { name: 'Save as template' }).click()
    await expect(traits).toContainText('Saved "Pack Tactics" as a template')
    await traits.getByRole('button', { name: 'Cancel' }).click()
    await edit.getByRole('button', { name: 'Cancel' }).click()
    await openVault(dm, 'Feature Templates')
    await expect(heading(dm, 'Feature Templates')).toHaveText('Feature Templates 1')
    await expect(vaultRow(dm, 'Pack Tactics')).toContainText('Traits')
    expect(saved().featureTemplates).toEqual([{ name: 'Pack Tactics', section: 'traits', template: expect.stringMatching(/^\{name\} has advantage/) }])

    const template = await editItem(dm, 'Feature Templates', 'Pack Tactics')
    const form = template.getByRole('form', { name: 'Edit Pack Tactics' })
    await form.getByLabel('Template text').fill('{name} hits at {atk:strength}.')
    await expect(form.getByRole('alert')).toContainText('needs an ability')
    await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
    await form.getByLabel('Template text').fill('{name} hits at {atk:str}.')
    await expect(form.getByLabel('Template preview')).toContainText('The monster hits at +5.')
    await form.getByRole('button', { name: 'Save' }).click()
    await expect.poll(() => saved().featureTemplates[0].template).toBe('{name} hits at {atk:str}.')
    await template.getByRole('button', { name: 'Delete Pack Tactics' }).click()
    await template.getByRole('button', { name: 'Delete Pack Tactics' }).click()
    await expect(heading(dm, 'Feature Templates')).toHaveText('Feature Templates 0')
    await expect(template).toHaveCount(0)
    // The Wolf Rider kept its own copies.
    expect(wolfRider().actions[1].template).toMatch(/^\{name\} can take/)
  }))

test('the DM filters the Library by Creature Type, CR, size and Source, and the filters outlive closing the Vault; the Stat Blocks to export are ticked on their rows', () =>
  withApp(async (app, dm) => {
    let vault = await openSampleLibrary(app, dm)

    // The search also reads the type line.
    await vaultSearch(dm).fill('goblinoid')
    await expect(rows(dm)).toHaveText([/^Goblin/])
    await expect(heading(dm, 'Stat Blocks')).toHaveText('Stat Blocks 1 of 11')
    await vaultSearch(dm).fill('')
    await expect(heading(dm, 'Stat Blocks')).toHaveText('Stat Blocks 11')

    await vaultFiltersButton(dm).click()
    const panel = vaultFilters(dm)
    await expect(panel.getByRole('group', { name: 'Creature Type' }).getByRole('button')).toHaveText(['Beast 3', 'Dragon 1', 'Giant 2', 'Humanoid 3', 'Undead 2'])
    await expect(panel.getByRole('group', { name: 'Source' }).getByRole('button')).toHaveText(['No source 11'])
    await panel.getByRole('button', { name: 'Huge', pressed: false }).click()
    await expect(rows(dm)).toHaveText([/^Hill Giant/])
    await panel.getByRole('button', { name: 'Huge', pressed: true }).click()

    await panel.getByRole('button', { name: 'Beast 3', pressed: false }).click()
    await panel.getByRole('button', { name: 'Undead 2', pressed: false }).click()
    await expect(rows(dm)).toHaveCount(5)
    await panel.getByLabel('Highest CR').selectOption({ label: '1/8' })
    await expect(rows(dm)).toHaveText([/^Cat/, /^Giant Rat/])
    await expect(heading(dm, 'Stat Blocks')).toHaveText('Stat Blocks 2 of 11')
    await expect(vaultFiltersButton(dm)).toHaveText('Filters (2)')

    // Closing and opening the Vault keeps the filters.
    await closeVault(dm)
    vault = await openVault(dm, 'Stat Blocks')
    await expect(rows(dm)).toHaveText([/^Cat/, /^Giant Rat/])

    // Choose Stat Blocks goes to their rows. Tick all shown ticks what the filters show; the ticks stay when Clear shows the rest.
    await (await openTransfer(dm)).getByRole('button', { name: 'Choose Stat Blocks', pressed: false }).click()
    await expect(vaultSection(dm, 'Stat Blocks')).toHaveAttribute('aria-pressed', 'true')
    const choosing = vault.getByRole('group', { name: 'Choose Stat Blocks to export' })
    await expect(choosing).toContainText('0 chosen')
    await choosing.getByRole('button', { name: 'Tick all shown' }).click()
    await vault.getByRole('button', { name: 'Clear' }).click()
    await expect(rows(dm)).toHaveCount(11)
    await expect(vaultFiltersButton(dm)).toHaveText('Filters')
    await expect(choosing).toContainText('2 chosen')
    const ticks = vault.getByRole('button', { name: /^Export / })
    await expect(ticks).toHaveCount(11)
    await expect(vault.getByRole('button', { name: /^Export /, pressed: true })).toHaveCount(2)
    for (const name of ['Cat', 'Giant Rat']) await expect(vaultRow(dm, name).getByRole('button', { name: `Export ${name}`, pressed: true })).toBeVisible()
    await expect(vaultRow(dm, 'Wolf').getByRole('button', { name: 'Export Wolf', pressed: false })).toBeVisible()
    // A ticked row stands out, and its tick is first, clear of its name and of Place at the other end.
    const ground = (name: string) => vaultRow(dm, name).evaluate((li) => getComputedStyle(li).backgroundColor)
    expect(await ground('Cat')).not.toBe(await ground('Wolf'))
    for (const width of [330, 280]) {
      const at = await box(vault)
      await dm.mouse.move(at.x + at.width - 4, at.y + at.height - 4)
      await dm.mouse.down()
      await dm.mouse.move(at.x + width - 4, at.y + at.height - 4, { steps: 3 })
      await dm.mouse.up()
      await expect.poll(async () => (await box(vault)).width).toBe(width)
      const [tick, name, place] = [await box(ticks.first()), await box(openRow(dm, 'Ancient Red Dragon')), await box(vaultPlace(dm, 'Ancient Red Dragon'))]
      expect(tick.width).toBeGreaterThanOrEqual(20)
      expect(right(tick)).toBeLessThanOrEqual(name.x)
      expect(right(name)).toBeLessThanOrEqual(place.x)
      expect(right(place)).toBeLessThanOrEqual(right(await box(vault)))
      expect(await choosing.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      if (shots) await vault.screenshot({ path: `${shots}/choose-stat-blocks-${width}.png` })
    }
    // Done goes back, to export them; Choose Stat Blocks pressed again exports the whole Library.
    await choosing.getByRole('button', { name: 'Done' }).click()
    const transfer = transferSection(dm)
    await expect(transfer.getByRole('button', { name: 'Export…' }).first()).toHaveAttribute('title', 'Export 2 chosen Stat Blocks')
    await transfer.getByRole('button', { name: '2 chosen…' }).click()
    await vaultRow(dm, 'Wolf').getByRole('button', { name: 'Export Wolf' }).click()
    await choosing.getByRole('button', { name: 'Done' }).click()
    await expect(transfer.getByRole('button', { name: 'Export…' }).first()).toHaveAttribute('title', 'Export 3 chosen Stat Blocks')
    if (shots) await vault.screenshot({ path: `${shots}/import-export-280.png` })
    await transfer.getByRole('button', { name: 'Choose Stat Blocks', pressed: true }).click()
    await expect(transfer.getByRole('button', { name: 'Export…' }).first()).toHaveAttribute('title', 'Export the whole Library')
    await vaultSection(dm, 'Stat Blocks').click()
    await expect(ticks).toHaveCount(0)
  }))

test('the DM imports several 5etools files at once, with a bad one reported and the rest added (ADR-0020)', () =>
  withApp(async (app, dm) => {
    await openSampleLibrary(app, dm)
    const userData = await app.evaluate(({ app }) => app.getPath('userData'))
    const monster = (name: string, hp: number) => ({ name, size: ['M'], ac: [12], hp: { average: hp }, speed: { walk: 30 } })
    const paths = ['bestiary-b.json', 'broken.json', 'bestiary-a.json'].map((name) => join(userData, name))
    writeFileSync(paths[0]!, JSON.stringify({ monster: [monster('Owlbear Cub', 20)] }))
    writeFileSync(paths[1]!, '{')
    writeFileSync(paths[2]!, JSON.stringify({ monster: [monster('Cave Bat', 1), monster('Swamp Ape', 19)] }))
    await app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog
    }, paths)
    const transfer = await openTransfer(dm)
    const importFiles = () => transfer.locator('.library-transfer .row', { hasText: '5etools' }).getByRole('button', { name: 'Import…' }).click()

    await importFiles()

    const report = transfer.locator('.library-report')
    await expect(report).toContainText('Imported 3 Stat Blocks from 3 files, 1 file not imported')
    await expect(report.locator('details').first()).toHaveAttribute('open', '')
    await expect(report.locator('details').first()).toContainText('broken.json: not imported')
    // They are in their section, and the report is still there after a look at them.
    await vaultSection(dm, 'Stat Blocks').click()
    await expect(heading(dm, 'Stat Blocks')).toHaveText('Stat Blocks 14')
    await expect(report).toBeHidden()
    await vaultSection(dm, 'Import and export').click()
    await expect(report).toContainText('Imported 3 Stat Blocks')

    // The same files again add nothing: every entry is already in the Library.
    await importFiles()
    await expect(report).toContainText('Imported 0 Stat Blocks from 3 files, 1 file not imported, 3 already in the Library')
    await vaultSection(dm, 'Stat Blocks').click()
    await expect(heading(dm, 'Stat Blocks')).toHaveText('Stat Blocks 14')
  }))

test('the DM imports Spells from a 5etools file, skipping one without an area, and places the imported Fireball (ADR-0028)', () =>
  withApp(async (app, dm) => {
    const dmWindow = await browserWindowShowing(app, 'dm.html')
    await expect.poll(() => dmWindow.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
    await openVault(dm)
    const userData = await app.evaluate(({ app }) => app.getPath('userData'))
    const path = join(userData, 'spells-hb.json')
    const instant = [{ type: 'instant' }]
    writeFileSync(
      path,
      JSON.stringify({
        spell: [
          { name: 'Fireball', source: 'HB', range: { type: 'point', distance: { type: 'feet', amount: 150 } }, duration: instant, entries: ['A 30-foot-radius sphere of flame, 10d6 fire damage.'], damageInflict: ['fire'] },
          { name: 'Shield', source: 'HB', range: { type: 'point', distance: { type: 'self' } }, duration: [{ type: 'timed', duration: { type: 'round', amount: 1 } }], entries: ['A barrier.'] },
          { name: 'Acid Wave', source: 'HB', range: { type: 'line', distance: { type: 'feet', amount: 60 } }, duration: instant, entries: ['6d6 acid damage.'] },
        ],
      }),
    )
    await app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog
    }, [path])

    const transfer = await openTransfer(dm)
    await transfer.locator('.library-transfer .row', { hasText: '5etools' }).getByRole('button', { name: 'Import…' }).click()

    const report = transfer.locator('.library-report')
    await expect(report).toContainText('Imported 2 Spells, 1 skipped: no area')
    await report.getByText('1 skipped: no area', { exact: true }).click()
    await expect(report.getByRole('list', { name: 'Spells skipped for having no area' })).toHaveText('Shield')
    await openVault(dm, 'Spells')
    await expect(vaultRow(dm, 'Acid Wave')).toHaveCount(1)

    // Place it from the Spell search on a Map: the imported 30 ft Fireball, not the SRD's 20 ft one.
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await dm.waitForTimeout(300)
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Spells' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    }, [...solidPng(700, 700, [60, 90, 60])])
    await dm.waitForTimeout(300)
    const screen = (await mapFit(dm)).onPage
    const search = vaultSearch(dm)
    await search.fill('Fireball')
    await expect(rows(dm).first()).toContainText('Sphere · 30 ft radius · fire')
    await search.press('Enter')
    const at = screen(350, 350)
    await dm.mouse.click(at.x, at.y)

    const selected = dm.getByRole('region', { name: 'Selected Effect Marker' })
    await expect(selected.getByRole('textbox', { name: 'Label' })).toHaveValue('Fireball')
    await expect(selected.getByRole('spinbutton').nth(0)).toHaveValue('30')
  }))

/** A Map with one Mage Token, in Combat so it is the Mage's turn; returns where Map pixels are on the page. */
async function mageInCombat(dm: Page) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await dm.waitForTimeout(300)
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Spells' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    await api.dispatch({ type: 'addToken', statBlock: { id: 'mage', name: 'Mage', size: 'medium', ac: 12, hp: 40, speed: '30 ft.' }, at: { x: 105, y: 105 } })
    await api.dispatch({ type: 'startCombat' })
  }, [...solidPng(700, 700, [60, 90, 60])])
  await dm.waitForTimeout(300)
  return (await mapFit(dm)).onPage
}

test('the Spells section: "fire cone" and Enter places Burning Hands from the active Combatant, and the Vault reopens on Spells (ADR-0031)', () =>
  withApp(async (_app, dm) => {
    const vault = await openVault(dm, 'Spells')
    await expect(vault.getByText('No caster: it follows the mouse.')).toBeVisible()
    const screen = await mageInCombat(dm)
    await expect(vault.getByText(/^Cast from/)).toHaveText('Cast from Mage 1.')
    if (shots) await vault.screenshot({ path: `${shots}/cast-from.png` })
    await vaultSearch(dm).fill('fire cone')
    await vaultSearch(dm).press('Enter')
    // The Vault stays open while placing.
    await expect(vault).toBeVisible()
    const at = screen(350, 350)
    await dm.mouse.click(at.x, at.y)
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' }).getByRole('textbox', { name: 'Label' })).toHaveValue('Burning Hands')

    // The Effect Marker tools' panel keeps only its own options.
    await closeVault(dm)
    await pickEffectMarkerTool(dm, 'Cone')
    await expect(toolOptions(dm, 'Cone')).toBeVisible()
    await expect(dm.getByRole('searchbox', { name: 'Spell search' })).toHaveCount(0)

    // Reopened, the Vault is on Spells, Burning Hands first as a Recent Spell.
    await dm.keyboard.press('Escape')
    await panelButton(dm, 'Vault').click()
    await expect(vaultSection(dm, 'Spells')).toHaveAttribute('aria-pressed', 'true')
    await expect(rows(dm).first()).toContainText('Burning Hands')
    await expect(rows(dm).first()).toContainText('recent')
  }))

test('a built-in Spell is filtered by Shape and Damage type, edited into a Library copy, and the copy places from then on', () =>
  withApp(async (app, dm) => {
    const screen = await mageInCombat(dm)
    await openVault(dm, 'Spells')
    const folder = join(await app.evaluate(({ app }) => app.getPath('userData')), 'library')
    await vaultFiltersButton(dm).click()
    const filters = vaultFilters(dm)
    await filters.getByRole('button', { name: /^Cone /, pressed: false }).click()
    await filters.getByRole('button', { name: /^Fire /, pressed: false }).click()
    await expect(rows(dm)).toHaveCount(1)
    const card = await openItem(dm, 'Spells', 'Burning Hands')
    await expect(card.getByLabel('Burning Hands Spell')).toContainText('SRD 5.1 (built-in)')
    await expect(card.getByRole('button', { name: 'Delete Burning Hands' })).toHaveCount(0)

    await card.getByRole('button', { name: 'Edit Burning Hands' }).click()
    const edit = card.getByRole('form', { name: 'Edit Burning Hands' })
    await edit.getByLabel('Size in feet').fill('30')
    await edit.getByRole('button', { name: 'Save' }).click()
    expect(JSON.parse(readFileSync(join(folder, 'library.json'), 'utf8')).spells).toEqual([
      expect.objectContaining({ name: 'Burning Hands', shape: 'cone', size: 30, damageType: 'fire' }),
    ])
    // The copy replaces the built-in one: still one Burning Hands, now 30 ft.
    await expect(card.getByRole('button', { name: 'Delete Burning Hands' })).toBeVisible()
    await openVault(dm, 'Spells')
    await expect(rows(dm)).toHaveCount(1)
    await expect(rows(dm)).toContainText('Cone · 30 ft · fire')

    await vaultPlace(dm, 'Burning Hands').click()
    const at = screen(350, 350)
    await dm.mouse.click(at.x, at.y)
    const selected = dm.getByRole('region', { name: 'Selected Effect Marker' })
    await expect(selected.getByRole('textbox', { name: 'Label' })).toHaveValue('Burning Hands')
    await expect(selected.getByRole('spinbutton').nth(0)).toHaveValue('30')
  }))

test('Lair Actions made in the Library are added to the Lair as a copy, and so are a Stat Block\'s (ADR-0031)', () =>
  withApp(async (app, dm) => {
    await mageInCombat(dm)
    await openSampleLibrary(app, dm)
    const folder = join(await app.evaluate(({ app }) => app.getPath('userData')), 'library')
    const saved = () => JSON.parse(readFileSync(join(folder, 'library.json'), 'utf8'))
    const withDragon = saved()
    withDragon.statBlocks.push({ id: 'cave-dragon', name: 'Cave Dragon', size: 'huge', ac: 18, hp: 200, speed: '40 ft.', lairActions: [{ name: 'Magma Eruption', text: 'Magma erupts.' }] })
    writeFileSync(join(folder, 'library.json'), JSON.stringify(withDragon))
    await reloadLibrary(dm)
    const vault = await openVault(dm, 'Lair Actions')
    const own = vault.getByRole('region', { name: 'Lair Actions', exact: true })
    const onStatBlocks = vault.getByRole('region', { name: 'Lair actions on Stat Blocks' })
    await expect(own).toContainText('None yet. Make a list with +')

    const editor = (await newItem(dm, 'New Lair Actions')).getByRole('form', { name: 'New Lair Actions' })
    await editor.getByLabel('Name', { exact: true }).fill('Haunted Crypt')
    await editor.getByLabel('Action 1 name').fill('Grasping Hands')
    await editor.getByLabel('Action 1 text').fill('Hands burst from the floor.')
    await editor.getByRole('button', { name: 'Add action' }).click()
    await editor.getByLabel('Action 2 name').fill('Chill')
    await editor.getByLabel('Action 2 text').fill('Cold fills the room.')
    await editor.getByRole('button', { name: 'Move action 2 up' }).click()
    await editor.getByRole('button', { name: 'Save' }).click()
    expect(saved().lairActions).toEqual([
      { id: 'haunted-crypt', name: 'Haunted Crypt', actions: [{ name: 'Chill', text: 'Cold fills the room.' }, { name: 'Grasping Hands', text: 'Hands burst from the floor.' }] },
    ])

    // Search covers the action text; the Stat Blocks' lair actions are listed apart, read-only.
    await vaultSearch(dm).fill('magma')
    await expect(own.getByRole('listitem')).toHaveCount(0)
    await expect(onStatBlocks.getByRole('listitem')).toHaveText([/^Cave Dragon1 action$/])
    await expect(vaultPlace(dm, 'Cave Dragon')).toHaveCount(0)
    await vaultRow(dm, 'Cave Dragon').getByRole('button', { name: 'Add Cave Dragon to the Lair' }).click()
    await expect(vault.getByRole('status')).toHaveText("Added Cave Dragon to this Project's lair actions.")
    await vaultSearch(dm).fill('')
    if (shots) await vault.screenshot({ path: `${shots}/lair-actions.png` })
    // From its card too.
    const card = itemWindow(dm, 'Haunted Crypt')
    await expect(card).toContainText('Hands burst from the floor.')
    await card.getByRole('button', { name: 'Add Haunted Crypt to the Lair' }).click()
    await expect(card.getByRole('status')).toHaveText("Added Haunted Crypt to this Project's lair actions.")

    // Editing the list afterwards leaves the Project's copy as it was.
    await card.getByRole('button', { name: 'Edit Haunted Crypt' }).click()
    await card.getByRole('form', { name: 'Edit Haunted Crypt' }).getByLabel('Action 1 text').fill('Changed later.')
    await card.getByRole('form', { name: 'Edit Haunted Crypt' }).getByRole('button', { name: 'Save' }).click()
    await expect(card).toContainText('Changed later.')

    await card.getByRole('button', { name: 'Close' }).click()
    await closeVault(dm)
    const turnOrder = dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('list', { name: 'Turn order' })
    await turnOrder.getByRole('listitem', { name: 'Lair', exact: true }).locator('.row-name').click()
    const lair = selectedDetails(dm).getByLabel('Lair actions')
    await expect(lair.getByRole('heading', { name: 'Haunted Crypt' })).toBeVisible()
    await expect(lair.getByRole('heading', { name: 'Cave Dragon' })).toBeVisible()
    await expect(lair).toContainText('Cold fills the room.')
    await expect(lair).not.toContainText('Changed later.')
  }))
