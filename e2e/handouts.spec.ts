import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { showPlayerScreen, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('Handout: the DM shows an image from the Notes drawer; players see it at once, upright like the Token Labels, until Hide', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-handout-e2e-'))
  writeFileSync(join(folder, 'Portrait.png'), solidPng(200, 300, [200, 40, 40]))
  writeFileSync(join(folder, 'Letter.md'), '# A letter\n\nMeet me at dawn.\n\n![[Portrait.png]]\n\n<img src="x" onerror="window.__pwned = 1">\n')
  try {
    await withApp(async (app, dm) => {
      const png = [...solidPng(700, 700, [60, 90, 60])]
      await dm.evaluate(
        async ({ bytes, path }) => {
          const api = window.dndSplitter
          const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
          await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
          const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
          if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
          await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 175, y: 175 } })
          await api.dispatch({ type: 'rotatePlayerViewport', rotation: 90 })
          await api.dispatch({ type: 'setNotesFolder', path })
        },
        { bytes: png, path: folder },
      )
      await showPlayerScreen(dm)
      const player = await windowFor(app, 'player.html')
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect.poll(() => player.evaluate(() => window.__playerModel?.viewport.rotation)).toBe(90)

      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Portrait.png' }).click()
      await drawer.getByRole('button', { name: 'Show to players' }).click()

      // At once, without Send, with the image's bytes, never its path.
      const handout = player.locator('#handout')
      await expect(handout).toBeVisible()
      await expect.poll(() => handout.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(200)
      expect(await handout.innerHTML()).not.toContain('Portrait')

      // Turned like the Token Labels: both upright on the Player Display, though the Map is turned 90°.
      const labelTurns = await player.evaluate(() => window.__tokenLayer!.inspect().labelTurns.map((t) => ((t % 360) + 360) % 360))
      expect(labelTurns).toEqual([0])
      const turn = await handout.locator('img').evaluate((img) => {
        let deg = 0
        for (let el: Element | null = img; el; el = el.parentElement) {
          const t = getComputedStyle(el).transform
          if (t !== 'none') deg += Math.round((Math.atan2(new DOMMatrix(t).b, new DOMMatrix(t).a) * 180) / Math.PI)
        }
        return deg
      })
      expect(turn).toBe(labelTurns[0])

      // The DM Screen shows it is up; Card or Fill screen; Hide takes it away.
      const box = dm.getByRole('region', { name: 'Handout' })
      await expect(box).toContainText('Portrait.png')
      const layout = box.getByRole('group', { name: 'Handout layout' })
      await expect(layout.getByRole('button', { name: 'Card' })).toHaveAttribute('aria-pressed', 'true')
      await layout.getByRole('button', { name: 'Fill screen' }).click()
      await expect(handout).toHaveClass(/fill/)
      await box.getByRole('button', { name: 'Hide' }).click()
      await expect(handout).toBeHidden()
      await expect(box).toHaveCount(0)

      // A Note: its text and images, with no raw HTML running on the Player Screen.
      await drawer.getByRole('button', { name: 'Notes tree' }).click()
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Letter' }).click()
      await drawer.getByRole('button', { name: 'Show to players' }).click()
      await expect(handout.getByRole('heading', { name: 'A letter' })).toBeVisible()
      await expect(handout).toContainText('Meet me at dawn.')
      await expect.poll(() => handout.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(200)

      // Even HTML sent straight to the Player Screen is cut down to plain formatting there.
      await dm.evaluate(() =>
        window.dndSplitter.dispatch({
          type: 'showHandout',
          handout: { name: 'Evil.md', html: '<p onclick="x()">Hi</p><script>window.__pwned = 1</script><img data-image="0" src="x" onerror="window.__pwned = 1"><a href="file:///etc">link</a>', images: [new Uint8Array([1])] },
        }),
      )
      await expect(handout).toContainText('Hi')
      const html = await handout.innerHTML()
      for (const bad of ['script', 'onclick', 'onerror', 'href', 'src="x"']) expect(html).not.toContain(bad)
      expect(await player.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined()
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('Handout: shows on the Player Screen before any Send, over the black screen', async () => {
  await withApp(async (app, dm) => {
    const png = [...solidPng(400, 400, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' }), png)
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await expect.poll(() => player.evaluate(() => window.__playerModel ?? null)).toBeNull()

    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'showHandout', handout: { name: 'Letter.md', html: '<p>Meet me at dawn.</p>', images: [] } }))

    const handout = player.locator('#handout')
    await expect(handout).toBeVisible()
    await expect(handout).toContainText('Meet me at dawn.')
    expect(await player.evaluate(() => window.__playerModel ?? null)).toBeNull()
  })
})
