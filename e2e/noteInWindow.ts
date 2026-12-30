import { expect, type Locator, type Page } from '@playwright/test'
import { box } from './boxes'
import { settled } from './electronApp'

// A Note's own window: opening one, giving it a size and reading how it is drawn. What the specs of its text and of its header and formatting bar share.

/** The text of a Note, to type in. */
export const text = (host: Locator) => host.getByRole('textbox', { name: 'Note text' })

/** Opens a Note in an Item window, from Search all. */
export async function openWindow(dm: Page, name: string): Promise<Locator> {
  await dm.keyboard.press('Control+Space')
  const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
  await search.getByRole('combobox', { name: 'Search Notes and the Library' }).pressSequentially(name)
  await expect(search.getByRole('option', { selected: true })).toContainText(name)
  await dm.keyboard.press('Enter')
  const win = dm.getByRole('dialog', { name: `Item window ${name}` })
  await expect(text(win)).toBeVisible()
  return win
}

/** Gives an Item window this size, as its corner does, at the top left of its room. */
export async function size(win: Locator, width: number, height: number): Promise<void> {
  await win.evaluate((el, [w, h]) => Object.assign(el.style, { width: `${w}px`, height: `${h}px` }), [width, height])
  await expect.poll(async () => (await win.boundingBox())!).toMatchObject({ width, height })
  // The app follows it a frame later, and until then would drag the window at its old size.
  await settled(win.page())
}

/** Drags an Item window by its name until its top left corner is at this page point. */
export async function moveTo(win: Locator, x: number, y: number): Promise<void> {
  const { mouse } = win.page()
  const [name, at] = [await box(win.locator('.item-window-title')), await box(win)]
  const from = { x: name.x + name.width / 2, y: name.y + name.height / 2 }
  await mouse.move(from.x, from.y)
  await mouse.down()
  await mouse.move(from.x + x - at.x, from.y + y - at.y, { steps: 4 })
  await mouse.up()
  await expect.poll(() => box(win)).toMatchObject({ x, y })
}

/** The computed styles of an element. */
export const look = <K extends string>(l: Locator, ...names: K[]): Promise<Record<K, string>> =>
  l.evaluate((el, names) => {
    const s = getComputedStyle(el)
    return Object.fromEntries(names.map((n) => [n, s.getPropertyValue(n)])) as never
  }, names as string[]) as Promise<Record<K, string>>
