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
/** What in `host` is wider than it, down to each word, or cut off by an element that hides what sticks out; empty when all fits. */
export const cutOff = (host: Locator) =>
  host.evaluate((host) => {
    const edge = host.getBoundingClientRect()
    const out: string[] = []
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.parentElement!.checkVisibility()) continue
      // Word by word: the spaces at the end of a line may hang over the edge, unseen.
      for (const { 0: word, index } of node.textContent!.matchAll(/\S+/g)) {
        const range = document.createRange()
        range.setStart(node, index)
        range.setEnd(node, index + word.length)
        for (const r of range.getClientRects()) if (r.left < edge.left - 0.5 || r.right > edge.right + 0.5) out.push(word)
      }
    }
    for (const e of host.querySelectorAll('*')) if (e.clientWidth > 0 && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1) out.push(`<${e.tagName} ${e.className}>`)
    return out
  })
