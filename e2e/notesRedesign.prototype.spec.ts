// PROTOTYPE (#303), throwaway: screenshots of the Notes redesign on the sample Notes folder. Not a test of behaviour.
import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'

const OUT = process.env.SHOTS ?? 'test-results/notes-redesign'
process.env.NOTES_SAMPLE = '1'

test('Notes redesign prototype screenshots', async () => {
  test.setTimeout(120_000)
  await withApp(async (app, dm) => {
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('dm.html'))!
      w.unmaximize()
      w.setBounds({ x: 0, y: 0, width: 1600, height: 960 })
    })
    const bytes = [...readFileSync('resources/sample-map.png')]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Forest ruins' }), bytes)
    await dm.waitForTimeout(500)
    const shot = (name: string) => dm.screenshot({ path: `${OUT}/${name}.png` })
    await dm.getByRole('button', { name: 'Notes', exact: true }).click()
    const drawer = dm.getByRole('complementary', { name: 'Notes' })
    const tree = drawer.getByRole('list', { name: 'Notes folder' })
    await tree.getByRole('button', { name: 'Session 1' }).click()
    await expect(drawer.locator('.cm-note-table')).toBeVisible()
    await shot('01-docked-tree-open')

    await drawer.getByRole('button', { name: 'Fold the Notes tree' }).click()
    await shot('02-tree-folded-bar')
    await drawer.getByRole('button', { name: 'Show the Notes tree' }).click()

    await tree.getByRole('button', { name: 'Mira Thorn' }).click({ button: 'right' })
    await shot('03-tree-context-menu')
    await dm.getByRole('menuitem', { name: 'Move to…' }).click()
    await dm.getByRole('textbox', { name: 'Search folders' }).fill('n')
    await shot('04-move-to-picker')
    await dm.keyboard.press('Escape')

    await drawer.locator('.cm-note-table td').first().click({ button: 'right' })
    await shot('09-table-row-column-menu')
    await dm.keyboard.press('Escape')

    await tree.getByRole('button', { name: 'Session 2' }).click()
    await drawer.getByRole('button', { name: 'Heading' }).click()
    await shot('05-format-bar-heading-dropdown')
    await dm.keyboard.press('Escape')

    const editor = drawer.getByRole('textbox', { name: 'Note text' })
    await editor.click()
    await editor.press('Control+End')
    await editor.press('Enter')
    await editor.pressSequentially('/')
    await expect(dm.locator('.cm-tooltip-autocomplete')).toBeVisible()
    await shot('06-slash-menu')
    await editor.press('Escape')
    await editor.press('Backspace')
    await editor.pressSequentially('See [[')
    await expect(dm.locator('.cm-tooltip-autocomplete')).toBeVisible()
    await shot('07-link-picker')
    await editor.pressSequentially('Sunken')
    await expect(dm.locator('.cm-tooltip-autocomplete li[aria-selected]')).toContainText('Sunken Temple')
    await editor.press('Enter')
    await editor.pressSequentially('#')
    await expect(dm.locator('.cm-tooltip-autocomplete')).toContainText('Inscription')
    await shot('08-link-picker-heading-step')
    await editor.press('Escape')

    // Sanity checks of the file actions (save first so leaving the Note does not ask).
    await editor.press('Control+s')
    const folder = (await drawer.locator('.notes-header-folder').getAttribute('title'))!
    await tree.getByRole('button', { name: 'Mira Thorn' }).click({ button: 'right' })
    await dm.getByRole('menuitem', { name: 'Rename' }).click()
    await drawer.getByRole('textbox', { name: 'New name' }).fill('Mira the Smuggler')
    await drawer.getByRole('textbox', { name: 'New name' }).press('Enter')
    await expect(tree.getByRole('button', { name: 'Mira the Smuggler' })).toBeVisible()
    await expect.poll(() => readFileSync(`${folder}/Campaign.md`, 'utf8')).toContain('[[Mira the Smuggler|Mira]]')
    await tree.getByRole('button', { name: 'Inbox' }).dragTo(tree.getByRole('button', { name: 'Places' }))
    await expect.poll(() => existsSync(`${folder}/Places/Inbox.md`)).toBe(true)
    await shot('11-after-rename-and-drag-undo-bar')
    await drawer.getByRole('button', { name: 'Undo' }).click()
    await expect.poll(() => existsSync(`${folder}/Inbox.md`)).toBe(true)
    await drawer.getByRole('button', { name: 'Undo' }).click()
    await expect.poll(() => readFileSync(`${folder}/Campaign.md`, 'utf8')).toContain('[[Mira Thorn|Mira]]')

    const header = drawer.locator('.notes-header')
    const box = (await header.boundingBox())!
    await dm.mouse.move(box.x + 120, box.y + box.height / 2)
    await dm.mouse.down()
    for (let x = box.x + 120; x > box.x - 500; x -= 40) await dm.mouse.move(x, box.y + 120)
    await dm.mouse.up()
    await expect(drawer).toHaveClass(/floating/)
    await shot('10-floating-after-drag-out')
  })
})
