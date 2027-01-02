import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { apart, box, inside, right, themeColour } from './boxes'
import { closeVault, noteWindow, notesTree, openNotes, openVault, pinOnMap, toolOptions, vaultSearch, vaultSection, vaultWindow } from './dmPanels'
import { mapFit, showTableViewWindow, unsent, windowFor } from './electronApp'
import { dragEntry } from './notesFolder'
import { boardCard, boardEntry, boardWindow, listBox, openFromTree, SALT_ROAD, SALT_ROAD_BOARD, SALT_ROAD_NOTES, withBoards } from './storyBoards'

// The ways to a Story Board (#531) other than the Notes tree: a Note Pin on the Map, a link in a Note, and Search all. Players see none of it.

const shots = process.env.E2E_SHOTS
const shot = async (place: Page | Locator, name: string) => void (shots && (await place.screenshot({ path: `${shots}/${name}.png` })))

const pin = (dm: Page, name: string) => dm.getByRole('button', { name: `Note Pin ${name}`, exact: true })
const labels = (dm: Page) => dm.getByRole('button', { name: /^Note Pin / }).locator('.pin-label')
const icon = (place: Locator) => place.locator('svg').last().innerHTML()
const noteText = (win: Locator) => win.getByRole('textbox', { name: 'Note text' })
const shows = (win: Locator) => expect(boardCard(win, 'The missing ferry')).toBeVisible()
const close = async (win: Locator) => {
  await win.getByRole('button', { name: 'Close' }).click()
  await expect(win).toHaveCount(0)
}

test('a Story Board is pinned by Pin on Map or by dragging its row there; its pin has its own icon, opens it, and has nothing to show it to players (#531)', () =>
  withBoards(SALT_ROAD_NOTES, [1920, 1080], async (dm, folder, app) => {
    await openNotes(dm)
    const fit = await mapFit(dm)
    const [clicked, dropped, note] = [fit.onPage(900, 200), fit.onPage(900, 500), fit.onPage(1100, 200)]
    await pinOnMap(dm, 'The salt road').click()
    await expect(toolOptions(dm, 'Pin on Map')).toContainText('The salt road')
    await expect(toolOptions(dm, 'Pin on Map')).not.toContainText('.canvas')
    await dm.mouse.click(clicked.x, clicked.y)
    await expect(labels(dm)).toHaveText(['The salt road'])
    await dragEntry(dm, 'The salt road', dropped)
    await expect(labels(dm)).toHaveText(['The salt road', 'The salt road'])
    await dragEntry(dm, 'Bram the guide', note)
    await expect(labels(dm)).toHaveCount(3)
    await closeVault(dm)

    // Where it was put, and told from a Note's by its icon.
    const [board, other] = [pin(dm, 'The salt road').first(), pin(dm, 'Bram the guide')]
    for (const [i, at] of [clicked, dropped].entries()) {
      const slip = await box(pin(dm, 'The salt road').nth(i).locator('.pin-slip'))
      expect(Math.abs(slip.x + slip.width / 2 - at.x)).toBeLessThan(2)
      expect(Math.abs(slip.y + slip.height / 2 - at.y)).toBeLessThan(2)
    }
    const drawn = board.locator('.pin-slip svg').last()
    expect(await icon(board.locator('.pin-slip'))).not.toBe(await icon(other.locator('.pin-slip')))
    const [at, slip, label] = [await box(drawn), await box(board.locator('.pin-slip')), await box(board.locator('.pin-label'))]
    expect([at.width, at.height]).toEqual([14, 14])
    expect(inside(at, slip)).toBe(true)
    expect(apart(slip, label)).toBe(true)
    await expect(drawn).toHaveCSS('color', await themeColour(dm, 'accent-ink'))

    // Pointed at, it offers to open it and nothing else: one whole button, over the pin. A Note's has the eye.
    await other.hover()
    await expect(other.getByRole('button')).toHaveCount(3)
    await board.hover()
    await expect(board.getByRole('button')).toHaveCount(1)
    const only = board.getByRole('button', { name: 'Open The salt road here' })
    await expect(only).toBeVisible()
    const corners = await only.evaluate((el) => ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((c) => getComputedStyle(el).getPropertyValue(`border-${c.replace(/(?!^)[A-Z]/, (l) => `-${l}`).toLowerCase()}-radius`)))
    expect(new Set(corners).size, corners.join(' ')).toBe(1)
    expect(parseFloat(corners[0])).toBeGreaterThan(0)
    expect((await box(only)).y + (await box(only)).height).toBeLessThanOrEqual(slip.y)
    await expect(board).toHaveAttribute('title', `${SALT_ROAD}\nClick to open it · Drag to move · Right-click to unpin`)
    await shot(dm, 'pins')

    const win = boardWindow(dm, 'The salt road')
    await only.click()
    await shows(win)
    await expect(win.getByRole('button', { name: /players/ })).toHaveCount(0)
    await shot(dm, 'opened-from-pin')
    await close(win)
    await board.click()
    await shows(win)
    await close(win)

    // The Table View window opens only now, as it could cover the Map.
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => !!window.__playerModel?.map)).toBe(true)
    const model = () => player.evaluate(() => JSON.stringify(window.__playerModel))
    expect(await model()).not.toMatch(/salt road|canvas"|note-pin/i)
    // Also when something asks for it past the buttons.
    const answers = await dm.evaluate(async () => {
      const api = window.dndSplitter
      const pinId = await new Promise<string>((done) => {
        const stop = api.onDmModel((m) => (stop(), done(m.notePins[0].id)))
        void api.ready()
      })
      const shown = await api.dispatch({ type: 'showHandout', pinId })
      await api.dispatch({ type: 'setHandoutContent', pinId, content: { html: '<p>The salt road</p>', images: [] } })
      await api.dispatch({ type: 'send' })
      return shown
    })
    expect(answers).toEqual({ ok: false, error: 'Only a Note or an image can be shown to players' })
    await expect(unsent(dm)).toHaveText(/Players see everything/)
    expect(await model()).not.toMatch(/salt road|canvas"|note-pin/i)
    await expect(player.locator('#handouts .handout-card')).toHaveCount(0)
    expect(readFileSync(join(folder, SALT_ROAD), 'utf8')).toBe(SALT_ROAD_BOARD)
  }))

test('a Story Board’s pin moves, unpins, follows a rename and says Not found as a Note’s does, and is back when the Project opens (#531)', () =>
  withBoards(SALT_ROAD_NOTES, [1920, 1080], async (dm, folder, app) => {
    await openNotes(dm)
    const fit = await mapFit(dm)
    for (const [x, y] of [[900, 200], [900, 500]]) await dragEntry(dm, 'The salt road', fit.onPage(x, y))
    await expect(labels(dm)).toHaveCount(2)
    await pin(dm, 'The salt road').nth(1).click({ button: 'right' })
    await expect(labels(dm)).toHaveText(['The salt road'])
    const slip = async () => box(dm.locator('.pin-slip').first())
    const from = await slip()
    await dm.mouse.move(from.x + 14, from.y + 14)
    await dm.mouse.down()
    await dm.mouse.move(from.x + 74, from.y + 54, { steps: 6 })
    await dm.mouse.up()
    await expect.poll(async () => Math.round((await slip()).x - from.x)).toBe(60)
    await expect(boardWindow(dm, 'The salt road')).toHaveCount(0)

    // Renamed in the tree, then its folder too.
    const rename = async (path: string, name: string) => {
      await boardEntry(dm, path).focus()
      await dm.keyboard.press('F2')
      await vaultWindow(dm).getByRole('textbox', { name: 'New name' }).fill(name)
      await dm.keyboard.press('Enter')
    }
    await rename(SALT_ROAD, 'Chapter 1')
    await expect(labels(dm)).toHaveText(['Chapter 1'])
    await rename('Story', 'Tale')
    await expect(boardEntry(dm, 'Tale/Chapter 1.canvas')).toBeVisible()
    await expect(labels(dm)).toHaveText(['Chapter 1'])
    await expect(pin(dm, 'Chapter 1')).toHaveAttribute('title', /^Tale\/Chapter 1\.canvas\n/)

    // Saved, its pins taken away, and opened again.
    const [project, copy] = [join(folder, 'pins.dndsplit'), join(folder, 'copy.dndsplit')] // the open Project autosaves over the first
    await app.evaluate(({ dialog }, { filePath, copy }) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [copy] })) as typeof dialog.showOpenDialog
    }, { filePath: project, copy })
    await dm.evaluate(() => window.dndSplitter.saveProjectAs())
    copyFileSync(project, copy)
    const placed = await slip()
    await pin(dm, 'Chapter 1').click({ button: 'right' })
    await expect(labels(dm)).toHaveCount(0)
    await dm.evaluate(() => window.dndSplitter.openProject())
    await expect(labels(dm)).toHaveText(['Chapter 1'])
    await expect.poll(async () => Math.round((await slip()).x - placed.x)).toBe(0)
    await closeVault(dm)
    await pin(dm, 'Chapter 1').click()
    await shows(boardWindow(dm, 'Chapter 1'))
    await close(boardWindow(dm, 'Chapter 1'))

    // Deleted, and brought back with the tree's Undo.
    await openNotes(dm)
    await boardEntry(dm, 'Tale/Chapter 1.canvas').focus()
    await dm.keyboard.press('Delete')
    await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    const gone = pin(dm, 'Not found')
    await expect(gone).toHaveAttribute('title', /^Not found: the Story Board was deleted\n/)
    await expect(gone).toHaveClass(/missing/)
    await expect(gone.locator('.pin-label')).toHaveCSS('font-style', 'italic')
    await expect(gone.getByRole('button')).toHaveCount(0)
    await shot(dm, 'pin-not-found')
    await vaultWindow(dm).getByRole('button', { name: 'Undo' }).click()
    await expect(labels(dm)).toHaveText(['Chapter 1'])
  }))

test('a link to a Story Board in a Note shows its name and opens it, also written as an Embed; the [[ list offers it, and a Handout leaves it out (#531)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Plans.md': 'Follow [[The salt road.canvas]].\n\n![[The salt road.canvas]]\n\nThen [[Bram the guide]]\n' }, [1920, 1080], async (dm, folder, app) => {
    const opened = await app.evaluate(({ shell }) => {
      const opened: string[] = []
      Object.assign(globalThis, { opened })
      shell.openPath = async (path: string) => (opened.push(path), '')
      return opened
    })
    expect(opened).toEqual([])
    await openFromTree(dm, 'Plans.md')
    const plans = noteWindow(dm, 'Plans')
    const text = noteText(plans)
    const links = text.getByRole('link', { name: 'The salt road', exact: true })
    await expect(links).toHaveCount(2)
    await expect(text).not.toContainText('.canvas')
    await expect(text.locator('.note-embed, .cm-lp-embed, .cm-lp-missing')).toHaveCount(0)
    // As a link to a Note looks.
    const plain = text.getByRole('link', { name: 'Bram the guide', exact: true })
    for (const link of await links.all()) {
      await expect(link).toHaveCSS('color', await themeColour(dm, 'gold'))
      expect((await box(link)).height).toBe((await box(plain)).height)
      expect(inside(await box(link), await box(plans))).toBe(true)
    }
    const win = boardWindow(dm, 'The salt road')
    for (const i of [0, 1]) {
      await links.nth(i).click()
      await shows(win)
      await expect(plans).toBeVisible()
      if (!i) await shot(dm, 'opened-from-link')
      await close(win)
    }
    expect(await app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened)).toEqual([])

    // Being edited it reads as it is written, with no image or Create under it.
    await text.click()
    await dm.keyboard.press('Control+Home')
    for (let i = 0; i < 2; i++) await dm.keyboard.press('ArrowDown')
    await expect(text).toContainText('![[The salt road.canvas]]')
    await expect(text).not.toContainText(/Missing image|Create/)
    await shot(plans, 'link-edited')

    await dm.keyboard.press('Control+End')
    const picker = dm.locator('.cm-tooltip-autocomplete')
    await text.pressSequentially('[[')
    await expect(picker).toBeVisible()
    // At a person's pace: CodeMirror ignores an Enter in the first 75 ms after the list opens.
    await text.pressSequentially('salt', { delay: 40 })
    const offered = picker.getByRole('option', { selected: true })
    await expect(offered.locator('.cm-completionLabel')).toHaveText('The salt road')
    await expect(offered.locator('.cm-completionDetail')).toHaveText('Story')
    await expect(offered.locator('.cm-note-inserted')).toHaveText('[[The salt road.canvas]]')
    const at = await listBox(picker)
    const parts = await Promise.all(['.cm-completionLabel', '.cm-completionDetail', '.cm-note-inserted'].map((part) => box(offered.locator(part))))
    for (const [i, part] of parts.entries()) expect(inside(part, at) && (!i || right(parts[i - 1]) <= part.x)).toBe(true)
    await shot(dm, 'link-list')
    await text.press('Enter')
    await dm.keyboard.press('Control+s')
    await expect.poll(() => readFileSync(join(folder, 'Plans.md'), 'utf8')).toBe('Follow [[The salt road.canvas]].\n\n![[The salt road.canvas]]\n\nThen [[Bram the guide]]\n[[The salt road.canvas]]')
    await close(plans)
    await closeVault(dm)

    // Shown to players, the Note has neither, nor a property that links to the board; also what the DM sees of it on the Map.
    writeFileSync(join(folder, 'Plans.md'), `---\nStory: [[The salt road.canvas]]\nBoards: [[[The salt road.canvas]], smith]\n---\n${readFileSync(join(folder, 'Plans.md'), 'utf8')}`)
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      const pinned = await api.dispatch({ type: 'addNotePin', path: 'Plans.md', x: 600, y: 400 })
      if (pinned.ok) await api.dispatch({ type: 'showHandout', pinId: pinned.result.createdId! })
    })
    const outline = dm.getByRole('group', { name: 'Handout Plans' })
    await expect(outline).toContainText('Bram the guide')
    await expect(outline).toContainText('smith')
    await expect(outline).not.toContainText(/salt road/)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    const card = player.locator('#handouts .handout-card')
    await expect(card).toContainText('Bram the guide')
    await expect(card).not.toContainText(/salt road/)
    expect(await player.evaluate(() => JSON.stringify(window.__playerModel))).not.toMatch(/salt road|canvas"/)
    await shot(player, 'handout')
  }))

test('Search all and the Vault’s search find a Story Board by its name and say what it is; All text looks in Notes only (#531)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'The salt road.md': 'A Note of that name.\n' }, [1280, 800], async (dm, folder) => {
    await dm.keyboard.press('Control+Space')
    const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
    const field = search.getByRole('combobox', { name: 'Search Notes and the Library' })
    await expect(search.getByText('Type to search Notes, Story Boards, Stat Blocks, Spells, Lair Actions and Conditions')).toBeVisible()
    await field.pressSequentially('salt road')
    const found = search.getByRole('option')
    await expect(found.filter({ hasText: 'The salt road' }).locator('.note-search-kind')).toHaveText(['Story Board', 'Note'])
    const row = found.filter({ hasText: 'Story Board' })
    await expect(row.locator('span')).toHaveText(['The salt road', 'Story', 'Story Board'])
    const [name, where, kind] = await Promise.all([0, 1, 2].map((i) => box(row.locator('span').nth(i))))
    for (const [a, b] of [[name, where], [where, kind]]) expect(right(a)).toBeLessThanOrEqual(b.x)
    for (const part of [name, kind]) expect(inside(part, await box(row))).toBe(true)
    expect(await row.locator('.note-search-kind').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await expect(row.locator('.note-search-kind')).toHaveCSS('color', await themeColour(dm, 'muted'))
    await shot(search, 'search-all')

    // What is on a board is not searched, nor its ending.
    await field.press('Tab')
    for (const typed of ['owes the party', 'canvas']) {
      await field.fill(typed)
      await expect(search.getByText('Nothing matches.')).toBeVisible()
    }
    await field.fill('salt road')
    await row.click()
    const win = boardWindow(dm, 'The salt road').filter({ has: dm.locator('.story-board') })
    await shows(win)
    await close(win)

    await openVault(dm, 'Notes')
    await vaultSearch(dm).fill('salt')
    await expect(notesTree(dm).locator('.notes-entry')).toHaveCount(2)
    const entry = boardEntry(dm, SALT_ROAD)
    await expect(entry.locator('.cut-short')).toHaveText('The salt road')
    await expect(entry.locator('.about')).toHaveText('Story Board · Story')
    await expect(boardEntry(dm, 'The salt road.md').locator('.about')).toHaveText('')
    const [title, about, pinned] = [await box(entry.locator('.cut-short')), await box(entry.locator('.about')), await box(pinOnMap(dm, 'The salt road').first())]
    expect(right(title)).toBeLessThanOrEqual(about.x)
    expect(right(about)).toBeLessThanOrEqual(pinned.x)
    await shot(vaultWindow(dm), 'vault-search')
    await vaultSection(dm, 'All').click()
    await expect(entry).toBeVisible()
    await entry.click()
    await shows(win)
    expect(existsSync(join(folder, SALT_ROAD))).toBe(true)
  }))
