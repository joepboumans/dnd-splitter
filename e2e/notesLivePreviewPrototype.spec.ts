// PROTOTYPE (notes live preview) screenshots, throwaway.
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'

const DIR = '/tmp/claude-1000/s/584640111120/scratchpad/notes-shots'

test('notes live preview prototype screenshots', () =>
  withApp(async (_app, dm) => {
    await dm.setViewportSize({ width: 1600, height: 900 }).catch(() => {})
    await dm.getByRole('button', { name: 'Load sample Map' }).click()
    await dm.waitForTimeout(2500)
    await dm.locator('.proto-live .cm-content').waitFor()
    await dm.screenshot({ path: `${DIR}/1-docked-with-tree.png` })
    // Cursor inside **Blackwater**: its ** show faint, the rest of the line stays rendered; the tree folds away.
    const bold = dm.locator('.cm-lp-strong', { hasText: 'Blackwater' })
    const box = (await bold.boundingBox())!
    await dm.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await dm.waitForTimeout(200)
    await dm.screenshot({ path: `${DIR}/2-cursor-in-bold.png` })
    // Cursor on "## Read aloud": its ## shows faint and small, the heading stays big.
    await dm.locator('.cm-lp-h2', { hasText: 'Read aloud' }).click()
    await dm.waitForTimeout(200)
    await dm.screenshot({ path: `${DIR}/3-cursor-on-heading.png` })
    await dm.locator('.cm-lp-tick').first().click()
    await dm.locator('.cm-lp-tick').first().scrollIntoViewIfNeeded()
    await dm.locator('.proto-note-scroll').evaluate((e) => e.scrollBy(0, 150))
    await dm.waitForTimeout(200)
    await dm.screenshot({ path: `${DIR}/4-task-list.png` })
    await dm.getByRole('button', { name: 'Pop out' }).click()
    await dm.waitForTimeout(400)
    await dm.screenshot({ path: `${DIR}/5-floating.png` })
    // Drag the floating window's bar to the right edge: it docks again.
    const bar = (await dm.locator('.proto-floating .proto-crumb').boundingBox())!
    await dm.mouse.move(bar.x + 20, bar.y + bar.height / 2)
    await dm.mouse.down()
    await dm.mouse.move(1590, 300, { steps: 10 })
    await dm.screenshot({ path: `${DIR}/6-drag-to-dock.png` })
    await dm.mouse.up()
    await expect(dm.locator('.proto-docked')).toBeVisible()
  }))
