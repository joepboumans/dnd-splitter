import { expect, test, type Locator } from '@playwright/test'
import { resizeDm, showTableViewWindow, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** The button's icon and text lie inside its own edges, it lies inside the Send box, and no buttons overlap. */
async function expectUnclipped(sendBox: Locator, name: string) {
  const button = sendBox.getByRole('button', { name, exact: true })
  await expect(button).toBeVisible()
  const looks = await button.evaluate((el) => {
    const text = document.createRange()
    text.selectNodeContents(el)
    const inside = (inner: DOMRect, outer: DOMRect) =>
      inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom
    const box = el.closest('.send-box')!.getBoundingClientRect()
    const own = el.getBoundingClientRect()
    const row = [...el.parentElement!.querySelectorAll('button')].map((b) => b.getBoundingClientRect())
    return {
      textInButton: inside(text.getBoundingClientRect(), own),
      iconPx: Math.round(el.querySelector('svg')!.getBoundingClientRect().width),
      buttonInBox: inside(own, box),
      boxOnScreen: inside(box, new DOMRect(0, 0, innerWidth, innerHeight)),
      overlaps: row.some((a, i) => row.some((b, j) => i < j && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)),
      scrolls: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight,
    }
  })
  expect(looks).toEqual({ textInButton: true, iconPx: 14, buttonInBox: true, boxOnScreen: true, overlaps: false, scrolls: false })
}

test('at 1280×800 "Show Table View" and "Send to table" fit the Send box with nothing clipped (#412)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' }), png)
    const sendBox = dm.getByRole('region', { name: 'Send box' })

    await expectUnclipped(sendBox, 'Show Table View')
    if (shots) await dm.screenshot({ path: `${shots}/send-box-hidden.png` })
    if (shots) await sendBox.screenshot({ path: `${shots}/send-box-hidden-close.png` })

    await showTableViewWindow(dm)
    await expectUnclipped(sendBox, 'Send to table')
    if (shots) await dm.screenshot({ path: `${shots}/send-box-ready.png` })
    if (shots) await sendBox.screenshot({ path: `${shots}/send-box-ready-close.png` })
  }))
