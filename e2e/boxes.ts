import { expect, type Locator, type Page } from '@playwright/test'

// Where things are drawn on a page, and whether they keep clear of each other: what the looks assertions of the panels share.

export type Box = { x: number; y: number; width: number; height: number }

/** Where it is, once it is drawn: a row of the Vault has no box before its first frame. */
export async function box(l: Locator): Promise<Box> {
  let at: Box | null = null
  await expect.poll(async () => (at = await l.boundingBox())).not.toBeNull()
  return at!
}
export const right = (b: Box) => b.x + b.width
export const bottom = (b: Box) => b.y + b.height
export const apart = (a: Box, b: Box) => right(a) <= b.x || right(b) <= a.x || bottom(a) <= b.y || bottom(b) <= a.y
/** Whether `a` lies whole in `b`. */
export const inside = (a: Box, b: Box) => a.x >= b.x && a.y >= b.y && right(a) <= right(b) && bottom(a) <= bottom(b)
export const windowBox = (page: Page): Promise<Box> => page.evaluate(() => ({ x: 0, y: 0, width: innerWidth, height: innerHeight }))
/** A Theme role's colour as the browser computes it, to compare with. */
export const themeColour = (page: Page, role: string): Promise<string> =>
  page.evaluate((role) => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.color = `var(--${role})`
    const { color } = getComputedStyle(probe)
    probe.remove()
    return color
  }, role)
/** Whether `place`, or something in it, is on top at a page point. */
export const onTopAt = (place: Locator, at: { x: number; y: number }) => place.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), at)
