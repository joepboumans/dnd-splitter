// PROTOTYPE (notes live preview) screenshots, throwaway.
import { test } from '@playwright/test'
import { withApp } from './electronApp'

const DIR = '/tmp/claude-1000/s/584640111120/scratchpad/notes-shots'

test('notes live preview prototype screenshots', () =>
  withApp(async (_app, dm) => {
    await dm.setViewportSize({ width: 1600, height: 900 }).catch(() => {})
    const next = () => dm.getByRole('button', { name: 'Next variant' }).click()
    await dm.evaluate(() => localStorage.setItem('proto-notes-live', 'A'))
    await dm.reload()
    await dm.getByRole('button', { name: 'Load sample Map' }).click()
    await dm.waitForTimeout(2500)
    await dm.locator('.proto-live .cm-content').waitFor()
    await dm.screenshot({ path: `${DIR}/A-drawer-page.png` })
    // Cursor on the "## Read aloud" heading line: its # shows raw, the rest stays rendered.
    await dm.locator('.cm-lp-h2', { hasText: 'Read aloud' }).click()
    await dm.waitForTimeout(200)
    await dm.screenshot({ path: `${DIR}/A-cursor-on-heading.png` })
    await dm.locator('.cm-lp-tick').first().click()
    await dm.locator('.proto-note-scroll').evaluate((e) => e.scrollTo(0, 900))
    await dm.waitForTimeout(200)
    await dm.screenshot({ path: `${DIR}/A-scrolled-tick-toggled.png` })
    await dm.locator('.proto-note-scroll').evaluate((e) => e.scrollTo(0, e.scrollHeight))
    await dm.waitForTimeout(300)
    await dm.screenshot({ path: `${DIR}/A-image-embed.png` })
    await next()
    await dm.waitForTimeout(400)
    await dm.screenshot({ path: `${DIR}/B-wide-pane-tree.png` })
    await dm.locator('.cm-lp-wikilink', { hasText: 'Mirela the Ferrywoman' }).first().click()
    await dm.waitForTimeout(300)
    await dm.screenshot({ path: `${DIR}/B-after-wikilink.png` })
    await next()
    await dm.waitForTimeout(400)
    await dm.getByRole('button', { name: 'Back' }).click()
    await dm.getByRole('button', { name: 'Show the Notes tree' }).click()
    await dm.waitForTimeout(300)
    await dm.screenshot({ path: `${DIR}/C-floating-window.png` })
  }))
