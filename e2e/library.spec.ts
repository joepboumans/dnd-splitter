import { createServer } from 'node:http'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { expect, test, type Page } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** Opens the Library drawer from the top bar and returns it. */
async function openLibrary(dm: Page) {
  await dm.getByRole('button', { name: 'Library', exact: true }).click()
  const library = dm.getByRole('complementary', { name: 'Library' })
  await expect(library.getByRole('heading', { level: 2 })).toHaveText('Library (11)')
  return library
}

test('the sample Library opens on the left, searchable, with a sectioned Stat Block', () =>
  withApp(async (app, dm) => {
    const library = await openLibrary(dm)
    const drawer = await library.boundingBox()
    const map = await dm.locator('.map-host').boundingBox()
    expect(drawer!.x + drawer!.width).toBeLessThanOrEqual(map!.x + 1)

    await library.getByRole('searchbox', { name: 'Search the Library' }).fill('gob')
    await expect(library.locator('.library-list li')).toHaveCount(1)
    await library.getByText('Goblin', { exact: true }).click()
    const details = library.getByLabel('Goblin Stat Block')
    await expect(details).toContainText('Armor Class15 (leather armor, shield)')
    await expect(details.getByRole('table', { name: 'Ability scores' })).toContainText('14 (+2)')
    await expect(details).toContainText('SkillsStealth +6')
    await expect(details.getByRole('region', { name: 'Actions' })).toContainText('Scimitar. Melee Weapon Attack:')

    await library.getByRole('searchbox', { name: 'Search the Library' }).fill('dragon')
    await library.getByText('Ancient Red Dragon', { exact: true }).click()
    const dragon = library.getByLabel('Ancient Red Dragon Stat Block')
    await expect(dragon.getByRole('region', { name: 'Legendary Actions' })).toContainText('Can take 3 legendary actions')
    await expect(dragon).toContainText('Legendary Resistance (3/Day).')

    if (process.env.LIBRARY_SCREENSHOT) await dm.screenshot({ path: process.env.LIBRARY_SCREENSHOT })
    // Deleting the app's own Library folder and pressing Reload sets the sample up again.
    rmSync(join(await app.evaluate(({ app }) => app.getPath('userData')), 'library'), { recursive: true, force: true })
    await library.getByRole('button', { name: 'Reload Library' }).click()
    await expect(library.getByRole('heading', { level: 2 })).toHaveText('Library (11)')

    // L closes it again.
    await dm.keyboard.press('l')
    await expect(library).toBeHidden()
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
      const library = await openLibrary(dm)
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

      await library.getByRole('button', { name: 'Reload Library' }).click()
      await expect(library.getByRole('heading', { level: 2 })).toHaveText('Library (2)')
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

      // The dead link keeps its URL and warns.
      await expect(library.getByLabel(/Token Image not ready: Could not download .* 404/)).toBeVisible()
      expect(JSON.parse(readFileSync(join(folder, 'library.json'), 'utf8')).statBlocks[1].image).toBe(`${base}/gone.png`)
    })
  } finally {
    server.close()
  }
})
