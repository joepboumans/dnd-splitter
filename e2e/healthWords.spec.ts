import { expect, test, type Locator } from '@playwright/test'
import { DARK, READY_MADE_THEMES, type Theme } from '../src/shared/theme'
import { openNarrowCombatTracker, settled, startCombat, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS
// 210 looks at one word, in one app: about half a minute on a quiet computer.
test.setTimeout(120_000)

/** An own Theme of one pale pink: a word on the Theme's own button, or in the Theme's own colour, can't be read in it. */
const PALE: Theme = { name: 'Pale', mode: 'light', colours: Object.fromEntries(Object.keys(DARK.colours).map((role) => [role, '#ffd0d0'])) as Theme['colours'] }

/** Each word at 20 HP at most, with the colour that says it in every Theme (ADR-0037). */
const WORDS = [
  { word: 'Healthy', hp: 20, colour: 'rgb(230, 232, 238)' },
  { word: 'Hurt', hp: 15, colour: 'rgb(232, 211, 106)' },
  { word: 'Bloodied', hp: 10, colour: 'rgb(240, 160, 80)' },
  { word: 'Looking Rough', hp: 4, colour: 'rgb(255, 128, 120)' },
  { word: 'Dead', hp: 0, colour: 'rgb(255, 128, 120)' },
] as const
const HIDDEN = 'rgb(180, 186, 200)'

/** The word's colour and its WCAG contrast with what is really behind it: the first solid ground, and all see-through ones on it. */
const look = (button: Locator) =>
  button.evaluate((el) => {
    const rgba = (css: string) => {
      const [r, g, b, a = 1] = css.match(/[\d.]+/g)!.map(Number)
      return [r, g, b, a]
    }
    const over = (top: number[], ground: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + ground[i] * (1 - top[3]))
    const luminance = (colour: number[]) => {
      const [r, g, b] = colour.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const grounds: number[][] = []
    let opacity = 1
    for (let e: Element | null = el; e; e = e.parentElement) {
      const style = getComputedStyle(e)
      grounds.push(rgba(style.backgroundColor))
      opacity *= Number(style.opacity)
    }
    const ground = grounds.reduceRight((below, top) => over(top, below), [255, 255, 255])
    const colour = getComputedStyle(el).color
    const [light, dark] = [luminance(over(rgba(colour), ground)), luminance(ground)].sort((a, b) => b - a)
    return { colour, opacity, contrast: (light + 0.05) / (dark + 0.05) }
  })

test('every health word reads in every Theme, in the same colour, at rest, hovered and pressed (#460)', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    const tokenId = await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const ogre = { id: 'ogre', name: 'Ogre', size: 'large', ac: 11, hp: 20, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      const token = await api.dispatch({ type: 'addToken', statBlock: ogre, at: { x: 315, y: 315 } })
      if (!token.ok) throw new Error('No Token')
      return token.result.createdId!
    }, [...solidPng(700, 700, [60, 90, 60])])
    await tracker.getByRole('listitem', { name: 'Ogre 1', exact: true }).locator('.row-name').click()
    const details = dm.getByRole('region', { name: 'Detail window' })
    const button = details.getByRole('button', { name: /^(Hide|Show) the Health Description of Ogre 1$/ })
    await expect(button).toBeVisible()

    const table: Record<string, string> = {}
    const check = async (where: string, themes: Theme[]) => {
      for (const theme of themes) {
        await dm.evaluate((t) => window.dndSplitter.setAppearance({ themeName: t.name, custom: t.name === 'Pale' ? [t] : [] }), theme)
        await expect.poll(() => dm.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--panel-2'))).toBe(theme.colours['panel-2'])
        for (const { word, hp, colour } of WORDS) {
          for (const hidden of [false, true]) {
            await dm.evaluate(async ([tokenId, current, hidden]) => {
              await window.dndSplitter.dispatch({ type: 'setHp', tokenId, hp: { current } })
              await window.dndSplitter.dispatch({ type: 'setHealthHidden', tokenId, hidden })
            }, [tokenId, hp, hidden] as const)
            await expect(button).toHaveText(word)
            await expect(button).toHaveAccessibleName(`${hidden ? 'Show' : 'Hide'} the Health Description of Ogre 1`)
            const measure = async (state: string) => {
              await settled(dm)
              const seen = await look(button)
              const name = `${where}, ${theme.name}, ${word}${hidden ? ' (hidden)' : ''}, ${state}`
              table[name] = seen.contrast.toFixed(1)
              expect.soft(seen.contrast, `contrast: ${name}`).toBeGreaterThanOrEqual(4.5)
              expect.soft(seen, name).toMatchObject({ colour: hidden ? HIDDEN : colour, opacity: 1 })
            }
            await dm.mouse.move(0, 0)
            await measure('at rest')
            await expect(button).toHaveCSS('text-decoration-line', hidden ? 'line-through' : 'none')
            if (shots) await details.screenshot({ path: `${shots}/health-${where}-${theme.name}-${word}${hidden ? '-hidden' : ''}.png`.replaceAll(' ', '-') })
            await button.hover()
            await measure('hovered')
            await dm.mouse.down()
            await measure('pressed')
            // Let go beside it, so it is no click.
            await dm.mouse.move(0, 0)
            await dm.mouse.up()
          }
          // The word fits its ground, which stays inside the Detail window.
          const [box, panel] = [(await button.boundingBox())!, (await details.boundingBox())!]
          expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true)
          expect(box.height).toBeGreaterThan(14)
          expect(box.x).toBeGreaterThanOrEqual(panel.x)
          expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width)
        }
      }
    }
    await check('out of Combat', [...READY_MADE_THEMES, PALE])

    // In Combat the word stands among the combat controls instead.
    await dm.evaluate((tokenId) => window.dndSplitter.dispatch({ type: 'setHp', tokenId, hp: { current: 20 } }), tokenId)
    await startCombat(dm)
    await tracker.getByRole('listitem', { name: 'Ogre 1', exact: true }).locator('.row-name').click()
    await expect(details.locator('.combatant-controls').locator('.health-word')).toBeVisible()
    await check('in Combat', READY_MADE_THEMES.filter((t) => t.name === 'Light'))
    if (shots) console.log(JSON.stringify(table, null, 1))
  }))
