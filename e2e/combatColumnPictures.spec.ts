import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { box } from './boxes'
import { combatColumnResizer, detailsTab, panelButton, turnBar, turnBox } from './dmPanels'
import { DRAGON, row, tracker, turnTo } from './dragonFight'
import { browserWindowShowing, mapFollowed, resizeDm, settled, showTableViewWindow, withApp } from './electronApp'
import { combatantIds, drawArt, drawSheets, px, type Sheet, SIZES, SQUARE } from './pictures'
import { dispatch } from './pixels'

/**
 * Not a test of behaviour: pictures of the Combat column (#392, spec #378), for the DM to judge by eye: whose turn it is, what is
 * selected, a Group, many Conditions, the tracker closed and the column at its widest, at both sizes; then contact sheets:
 *
 *   E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/combatColumnPictures.spec.ts
 *
 * Look at `<folder>/sheets` first; the pictures themselves are in `<folder>/1280x800` and `<folder>/1920x1080`, named by the
 * size of the window, frame included. Without `E2E_SHOTS` it is skipped.
 */
const shots = process.env.E2E_SHOTS

/** What the sample Library's Dragon lacks. */
const lairActions = [
  { name: 'Magma Eruption', text: 'Magma erupts from a point on the ground the dragon can see within 120 feet of it, creating a 20-foot-high, 5-foot-radius geyser. Each creature in the geyser’s area must make a DC 15 Dexterity saving throw, taking 21 (6d6) fire damage on a failed save.' },
  { name: 'Tremor', text: 'A tremor shakes the lair in a 60-foot radius around the dragon. Each creature other than the dragon on the ground in that area must succeed on a DC 15 Dexterity saving throw or be knocked prone.' },
]

/** The Lair, a Group of three Goblins, a Dragon and three PCs, on the Dragon's turn; it is Prone, and Goblin 1 hurt and Poisoned. */
async function setUp(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number]) {
  // The app maximises its window as it starts, which would undo a size set before that.
  const win = await browserWindowShowing(app, 'dm.html')
  await expect.poll(() => win.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
  await resizeDm(app, dm, width, height)
  const { map } = await drawArt(dm, 'light')
  await dm.evaluate((map) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(map), name: 'Ruined hall' }), map)
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: SQUARE, offsetX: 0, offsetY: 0 } })
  const all = await dispatch(dm, { type: 'addArea', name: 'Everything', shapes: [{ kind: 'rectangle', from: px(0, 0), to: px(22, 14) }] })
  await dispatch(dm, { type: 'setRevealed', areaIds: [all], revealed: true })
  const statBlocks = await dm.evaluate(async () => {
    const library = await window.dndSplitter.loadLibrary()
    if (!library.ok) throw new Error(library.error)
    return library.library.statBlocks
  })
  const place = (id: string, x: number, y: number, more = {}) => dispatch(dm, { type: 'addToken', statBlock: { ...statBlocks.find((s) => s.id === id)!, ...more }, at: px(x, y) })
  const goblins = [await place('goblin', 9.5, 3.5), await place('goblin', 10.5, 5.5), await place('goblin', 12.5, 3.5)]
  const dragon = await place('ancient-red-dragon', 14, 9, { lairActions })
  const pcIds: string[] = []
  for (const name of ['Aria', 'Bram', 'Zaso Bogheart']) pcIds.push(await dispatch(dm, { type: 'addPc', name }))
  await dispatch(dm, { type: 'startCombat', tokenIds: [...goblins, dragon], pcIds, lair: true, groups: [{ tokenIds: goblins, initiative: 13 }], initiatives: { [dragon]: 7 } })
  const ids = await combatantIds(dm)
  await dispatch(dm, { type: 'setHp', tokenId: goblins[0], hp: { current: 3 } })
  await dispatch(dm, { type: 'addCondition', combatantId: ids[goblins[0]], condition: 'poisoned' })
  await dispatch(dm, { type: 'addCondition', combatantId: ids[dragon], condition: 'prone' })
  await showTableViewWindow(dm)
  await expect(turnBox(dm)).toBeVisible()
  await turnTo(dm, DRAGON)
  await mapFollowed(dm)
  return { goblin: ids[goblins[0]], dragon: ids[dragon] }
}

for (const size of SIZES) {
  const at = size.join('x')
  test(`Combat column pictures at ${at}`, { tag: '@pictures' }, async () => {
    test.skip(!shots, 'needs E2E_SHOTS')
    const folder = join(shots!, at)
    mkdirSync(folder, { recursive: true })
    await withApp(async (app, dm) => {
      const { goblin, dragon } = await setUp(app, dm, size)
      const save = async (name: string) => {
        // Off every row and button, which light up under the pointer.
        await dm.mouse.move(size[0] / 2, size[1] / 2)
        await settled(dm)
        await dm.waitForTimeout(400)
        await dm.screenshot({ path: join(folder, `${name}.png`) })
      }
      await save('dragon-turn')

      await row(dm, 'Goblin 1').locator('.row-name').click()
      await expect(detailsTab(dm)).toHaveText('Goblin 1')
      await save('selected-token')
      await dm.keyboard.press('Escape')

      await turnTo(dm, 'Aria')
      await save('pc-turn')
      await turnTo(dm, 'Lair')
      await save('lair-turn')
      await turnTo(dm, 'Goblin 2')
      await save('group-turn')
      await turnTo(dm, DRAGON)

      const b = await box(combatColumnResizer(dm))
      const drag = async (from: number, to: number) => {
        await dm.mouse.move(from, b.y + 60)
        await dm.mouse.down()
        await dm.mouse.move(to, b.y + 60, { steps: 6 })
        await dm.mouse.up()
      }
      await drag(b.x + b.width / 2, size[0])
      const widest = await combatColumnResizer(dm).getAttribute('aria-valuemax')
      await expect(tracker(dm)).toHaveCSS('width', `${widest}px`)
      await save('widest')
      await row(dm, 'Goblin 1').locator('.row-name').click()
      await expect(detailsTab(dm)).toHaveText('Goblin 1')
      await save('widest-selected-token')
      await dm.keyboard.press('Escape')
      const wide = await box(combatColumnResizer(dm))
      await drag(wide.x + wide.width / 2, b.x + b.width / 2)
      await expect(tracker(dm)).toHaveCSS('width', '340px')

      await panelButton(dm, 'Combat Tracker').click()
      await expect(turnBar(dm)).toBeVisible()
      await save('closed-tracker')
      await panelButton(dm, 'Combat Tracker').click()

      for (const condition of ['blinded', 'charmed', 'frightened', 'restrained'] as const)
        for (const combatantId of [goblin, dragon]) await dispatch(dm, { type: 'addCondition', combatantId, condition })
      await dispatch(dm, { type: 'addCondition', combatantId: dragon, custom: { name: 'Marked by the Queen of the Fey' } })
      await dispatch(dm, { type: 'setConcentration', combatantId: dragon, spell: 'Wall of Fire' })
      await expect(turnBox(dm).getByRole('list', { name: 'Conditions this turn' }).getByRole('listitem')).toHaveCount(7)
      await save('many-conditions')
    })
  })
}

const sheet = (title: string, all: [string, string][]): Sheet => ({
  title,
  width: 1200,
  rows: all.map(([name, caption]) => SIZES.map((s): [string, string] => [`${caption}, ${s.join('x')}`, `${s.join('x')}/${name}.png`])),
})
const SHEETS: Record<string, Sheet> = {
  '01-turns': sheet('Whose turn it is, with 8 Combatants', [['dragon-turn', 'A dragon’s turn'], ['pc-turn', 'A PC’s turn'], ['lair-turn', 'The Lair’s turn'], ['group-turn', 'The turn of one in a Group']]),
  '02-selected-and-conditions': sheet('What is selected, and many Conditions', [['selected-token', 'A selected Token'], ['many-conditions', 'Many Conditions']]),
  '03-width-and-closed': sheet('The column at its widest, and the tracker closed', [['widest', 'At its widest'], ['widest-selected-token', 'At its widest, with a selected Token'], ['closed-tracker', 'The Combat Tracker closed']]),
}

test('Combat column pictures: contact sheets', { tag: '@pictures' }, async () => {
  test.skip(!shots, 'needs E2E_SHOTS')
  await withApp(async (_app, dm) => expect(await drawSheets(dm, shots!, SHEETS)).toEqual([]))
})
