import { expect, test, type Page } from '@playwright/test'
import { browserWindowShowing, mapPoint, showTableViewWindow, windowFor, withApp, effectMarkersButton, pickEffectMarkerTool } from './electronApp'
import { dmPixel, playerRow } from './pixels'
import { solidPng } from './pngFixture'

const BLUE: [number, number, number] = [0x20, 0x50, 0xe0]
const isBlue = (rgb: number[]) => rgb.every((v, i) => Math.abs(v - BLUE[i]) <= 3)

/**
 * A 700 x 700 Map of 70 px Squares, revealed where `revealed` says, with a 20 ft Fireball centred on the first Goblin
 * (or (350, 350) with none) and
 * Large blue Goblins placed Off-Grid at `goblins`, in that order (so the last is top-most). Returns where a
 * Map point is on the page now: the Map is fitted again as the Combat Tracker or the detail window opens beside it.
 */
async function crowd(app: Parameters<Parameters<typeof withApp>[0]>[0], dm: Page, goblins: { x: number; y: number }[], revealed = { from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }) {
  const dmWindow = await browserWindowShowing(app, 'dm.html')
  await expect.poll(() => dmWindow.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await dm.waitForTimeout(300)
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(
    async ({ bytes, revealed }) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crowd' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'Lit', shapes: [{ kind: 'rectangle', ...revealed }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
    },
    { bytes: png, revealed },
  )
  await dm.waitForTimeout(300)
  await dm.evaluate(async (goblins) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: goblins[0] ?? { x: 350, y: 350 }, sizeFt: 20, colour: '#ff7a1a', label: 'Fireball' } })
    const goblin = { id: 'goblin', name: 'Goblin', size: 'large', colour: '#2050e0', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
    for (const at of goblins) await api.dispatch({ type: 'addToken', statBlock: goblin, at, offGrid: true })
  }, goblins)
  if (goblins.length > 0) await expect(dm.getByRole('complementary', { name: 'Combat Tracker' })).toBeVisible()
  return (x: number, y: number) => mapPoint(dm, x, y)
}

test('a click on a crowd opens the Stack picker; a drag moves the top Token; Alt+click reaches the Effect Marker; Tokens are drawn above it', () =>
  withApp(async (app, dm) => {
    // Right of the middle: on a 1920 x 1080 screen the Detail window covers the Map's left part.
    const onPage = await crowd(app, dm, [{ x: 520, y: 350 }, { x: 540, y: 350 }])
    const detail = dm.getByRole('region', { name: 'Detail window' })
    const picker = dm.getByRole('listbox', { name: 'Stack picker' })
    const click = async (x: number, y: number, alt = false) => {
      const p = await onPage(x, y)
      await dm.mouse.move(p.x, p.y)
      if (alt) await dm.keyboard.down('Alt')
      await dm.mouse.down()
      await dm.mouse.up()
      if (alt) await dm.keyboard.up('Alt')
    }

    // Two Tokens and the Fireball under the click: listed Tokens first, top-most first. Picking the second selects it.
    await click(530, 350)
    await expect(picker.getByRole('option')).toHaveText(['Goblin 2 (G2)', 'Goblin 1 (G1)', 'Fireball'])
    await picker.getByRole('option', { name: 'Goblin 1 (G1)' }).click()
    await expect(picker).toHaveCount(0)
    await expect(detail).toContainText('Goblin 1')

    // ↑/↓ and Enter pick too.
    await click(530, 350)
    await expect(picker).toBeVisible()
    await dm.keyboard.press('ArrowDown')
    await dm.keyboard.press('ArrowDown')
    await dm.keyboard.press('Enter')
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
    // Esc closes it without touching the selection.
    await click(530, 350)
    await expect(picker).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(picker).toHaveCount(0)
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()

    // A drag on the same spot moves the top-most Token, Goblin 2, two Squares right.
    const from = await onPage(530, 350)
    const to = await onPage(670, 350)
    await dm.mouse.move(from.x, from.y)
    await dm.mouse.down()
    await dm.mouse.move(to.x, to.y, { steps: 6 })
    await dm.mouse.up()
    await expect(picker).toHaveCount(0)
    await expect(detail).toContainText('Goblin 2')
    // Only Goblin 1 and the Fireball are left at the old spot: a plain click picks the Token at once.
    await click(500, 350)
    await expect(picker).toHaveCount(0)
    await expect(detail).toContainText('Goblin 1')

    // Alt+click on Goblin 1 over the Fireball selects the Fireball.
    await click(500, 350, true)
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()

    // Goblin 1 is drawn above the Fireball: the band along its edge shows its own blue, not tinted by the marker.
    await dm.keyboard.press('Escape')
    await expect.poll(async () => isBlue(await dmPixel(dm, await onPage(520, 350 + 64)))).toBe(true)
  }))

test('drawing a Sphere returns to Select with it selected; with Alt held at release the Sphere tool stays', () =>
  withApp(async (app, dm) => {
    const onPage = await crowd(app, dm, [])
    const tool = (name: string) => dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name, exact: true })
    const selected = dm.getByRole('region', { name: 'Selected Effect Marker' })

    await pickEffectMarkerTool(dm, 'Sphere')
    const a = await onPage(140, 140)
    await dm.mouse.click(a.x, a.y)
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(selected).toBeVisible()

    await pickEffectMarkerTool(dm, 'Sphere')
    const b = await onPage(560, 560)
    const c = await onPage(560 + 140, 560)
    await dm.mouse.move(b.x, b.y)
    await dm.mouse.down()
    await dm.mouse.move(c.x, c.y, { steps: 4 })
    await dm.keyboard.down('Alt')
    await dm.mouse.up()
    await dm.keyboard.up('Alt')
    await expect(selected.getByRole('spinbutton').nth(0)).toHaveValue('10')
    await expect(effectMarkersButton(dm)).toHaveAttribute('title', /^Sphere · /)
  }))

test('on the Table View window a Token is drawn above an Effect Marker, the Fog still hides its fogged part, and the marker shows there', () =>
  withApp(async (app, dm) => {
    // The left half of the Map is revealed; the Goblin straddles its edge, under the Fireball.
    await crowd(app, dm, [{ x: 350, y: 350 }], { from: { x: 0, y: 0 }, to: { x: 350, y: 700 } })
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'centreTableViewRect', centre: { x: 350, y: 350 } }))
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length ?? 0)).toBe(1)

    // Along a row through the Goblin below its label: its blue left of the Area edge (the middle), none right of it.
    // Right of it, under Fog, the Fireball shows as it does over any Fog, also where the Goblin is: the Fog there is
    // not drawn over the marker, so it neither hides the marker nor gives the Goblin's outline away.
    // The marker's middle is a 20% fill (#429): 46 more red than blue on black Fog, a little less on its mist, which has no red of its own.
    const orange = (rgb: number[]) => rgb[0] > rgb[2] + 25
    await expect
      .poll(
        async () => {
          const row = await playerRow(player, dm, 0.5)
          const middle = Math.round(row.length / 2)
          const radius = middle - row.findIndex(isBlue)
          // Fog fades in on reveal; wait until the Map shows left of the Goblin.
          return {
            left: row.slice(0, middle - 4).some(isBlue),
            right: row.slice(middle + 4).some(isBlue),
            markerOverFoggedGoblin: radius > 16 && row.slice(middle + 8, middle + radius - 4).every(orange),
          }
        },
        { timeout: 10_000 },
      )
      .toEqual({ left: true, right: false, markerOverFoggedGoblin: true })
  }))
