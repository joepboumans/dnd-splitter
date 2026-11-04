import { createServer } from 'node:http'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the sample Library shows on first use, searchable, with Stat Block details', () =>
  withApp(async (_app, dm) => {
    const library = dm.getByRole('region', { name: 'Library' })
    await expect(library.getByRole('heading')).toHaveText('Library (11)')

    await library.getByRole('searchbox', { name: 'Search the Library' }).fill('gob')
    await expect(library.locator('.library-list li')).toHaveCount(1)
    await library.getByText('Goblin', { exact: true }).click()
    const details = library.getByLabel('Goblin Stat Block')
    await expect(details).toContainText('AC 15 · HP 7 · Speed 30 ft.')
    await expect(details).toContainText('Nimble Escape')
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
      const library = dm.getByRole('region', { name: 'Library' })
      await expect(library.getByRole('heading')).toHaveText('Library (11)')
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
      await expect(library.getByRole('heading')).toHaveText('Library (2)')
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
