import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { turnBox } from './dmPanels'
import { mapFollowed, resizeDm } from './electronApp'
import { combatantsOf, dispatch } from './pixels'
import { solidPng } from './pngFixture'
import type { StatBlock } from '../src/core/library'

// The fight the specs of the Combat column share: eight in the turn order, on the turn of a Dragon with every section in its Turn box.

const long = 'Melee Weapon Attack: +17 to hit, reach 15 ft., one target. Hit: 21 (2d10 + 10) piercing damage. '
export const features = (what: string, count: number) => Array.from({ length: count }, (_, i) => ({ name: `${what} ${i + 1}`, text: long }))
export const goblin = { id: 'goblin', name: 'Goblin', size: 'small' as const, ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }
export const dragon = {
  id: 'dragon', name: 'Ancient Red Dragon', size: 'gargantuan' as const, ac: 22, hp: 546, speed: '40 ft., climb 40 ft., fly 80 ft.',
  abilities: { str: 30, dex: 10, con: 29, int: 18, wis: 15, cha: 23 }, savingThrows: { dex: 7, con: 16, wis: 9, cha: 13 },
  traits: features('Trait', 1), actions: features('Action', 6), legendaryActions: features('Legend', 3), lairActions: features('Quake', 2),
}
export const DRAGON = 'Ancient Red Dragon 1'

export const tracker = (dm: Page) => dm.getByRole('complementary', { name: 'Combat Tracker' })
export const row = (dm: Page, name: string) => tracker(dm).getByRole('listitem', { name, exact: true })

/** Takes the turns on, with N, until it is `name`'s. */
export async function turnTo(dm: Page, name: string) {
  const active = () => tracker(dm).locator('[aria-current="step"]').getAttribute('aria-label')
  for (let i = 0; i < 20 && (await active()) !== name; i++) {
    const before = await active()
    await dm.keyboard.press('n')
    await expect.poll(active).not.toBe(before)
  }
  await expect(row(dm, name)).toHaveAttribute('aria-current', 'step')
}

/** A Map of 1200 by 800 px, 50 to a Square, in a window of `size`, with these monsters and PCs, not in Combat yet. */
export async function setTable(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number], monsters: { statBlock: StatBlock; at: { x: number; y: number } }[], pcs: string[]) {
  await resizeDm(app, dm, width, height)
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Lair' }), [...solidPng(1200, 800, [60, 90, 60])])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
  await expect(dm.locator('.map-tabs')).toContainText('Lair')
  await mapFollowed(dm)
  const ids = { tokens: [] as string[], pcs: [] as string[] }
  for (const monster of monsters) ids.tokens.push(await dispatch(dm, { type: 'addToken', ...monster }))
  for (const name of pcs) ids.pcs.push(await dispatch(dm, { type: 'addPc', name }))
  return ids
}

/** Eight in the turn order, on the Dragon's turn: the Lair, a Group of three Goblins, the Dragon and three PCs. A Goblin and a PC sit out. */
export async function fight(app: ElectronApplication, dm: Page, width: number, height: number) {
  const monsters = [...[0, 1, 2, 3].map((i) => ({ statBlock: goblin, at: { x: 700 + 50 * i, y: 600 } })), { statBlock: dragon, at: { x: 800, y: 200 } }]
  const { tokens, pcs } = await setTable(app, dm, [width, height], monsters, ['Aria', 'Bram', 'Zaso', 'Dora'])
  const [goblins, ancient] = [tokens.slice(0, 4), tokens[4]]
  const fighting = [...goblins.slice(0, 3), ancient]
  await dispatch(dm, {
    type: 'startCombat', tokenIds: fighting, pcIds: pcs.slice(0, 3), lair: true, groups: [{ tokenIds: goblins.slice(0, 3), initiative: 13 }], initiatives: { [ancient]: 7 },
  })
  const [goblin1, , , dragon1] = await combatantsOf(dm, fighting)
  await turnTo(dm, DRAGON)
  await expect(turnBox(dm)).toBeVisible()
  return { ancient, goblin1, dragon1 }
}

/** Goblin 1 Poisoned and the Dragon Prone. */
export async function twoConditions(dm: Page, { goblin1, dragon1 }: { goblin1: string; dragon1: string }) {
  await dispatch(dm, { type: 'addCondition', combatantId: goblin1, condition: 'poisoned' })
  await dispatch(dm, { type: 'addCondition', combatantId: dragon1, condition: 'prone' })
  await expect(row(dm, DRAGON).locator('.condition-chip')).toBeVisible()
}
