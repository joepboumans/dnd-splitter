import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { box as boxOf, inside, windowBox } from './boxes'
import { nextFrame } from './clocks'
import { notesTree, openNotes, vaultFold, vaultWindow } from './dmPanels'
import { resizeDm, withApp } from './electronApp'
import { importMap, setFolder, withNotes, type NotesFiles } from './notesFolder'

// Story Boards (#523): the demo board the prototype was judged by, as Obsidian would write it, and where things on a board are found.

type Box = [x: number, y: number, width: number, height: number]
const box = ([x, y, width, height]: Box) => ({ x, y, width, height })
const colour = (color?: string) => (color ? { color } : {})
export const noteCard = (id: string, file: string, at: Box, color?: string) => ({ id, type: 'file', file, ...box(at), ...colour(color) })
export const textCard = (id: string, text: string, at: Box, color?: string) => ({ id, type: 'text', text, ...box(at), ...colour(color) })
export const webCard = (id: string, url: string, at: Box) => ({ id, type: 'link', url, ...box(at) })
export const frame = (id: string, label: string, at: Box, color?: string) => ({ id, type: 'group', ...box(at), label, ...colour(color) })
/** From one card to another, at the sides `right left` names, if it does. */
export const line = (fromNode: string, toNode: string, label?: string, { sides, ...more }: { sides?: string } & Record<string, string> = {}) => {
  const [fromSide, toSide] = sides?.split(' ') ?? []
  return { id: `${fromNode}-${toNode}`, fromNode, ...(fromSide && { fromSide }), toNode, ...(toSide && { toSide }), ...(label && { label }), ...more }
}
/** A board's text as Obsidian writes it: with tabs, one card or line on each line of the file, and no line end at the end. */
export const canvas = (nodes: object[], edges: object[] = []) => {
  const list = (all: object[]) => (all.length ? `[\n\t\t${all.map((o) => JSON.stringify(o)).join(',\n\t\t')}\n\t]` : '[]')
  return `{\n\t"nodes":${list(nodes)},\n\t"edges":${list(edges)}\n}`
}

const FERRY = `# The missing ferry

Left at dusk with nine aboard. The lamp was found floating, still lit.

## Clues

- Salt-white rope, cut from **below**
- A crate stamped with a bell
- Wet footprints that start in the middle of the deck

## If they search the wreck

DC 14 Investigation finds the cargo list: one bronze bell, paid for by the [[Lamp Keepers]].

| Roll | They find |
|---|---|
| 1 | Nothing |
| 2 | The bell |
`
const WITCH = `Trades drowned sailors for calm seas. Wants [[The drowned bell]] back before the spring tide.

## Her offer

1. The bell for the nine from the ferry
2. Or one of the party, for a year and a day

## If they refuse

The sea goes still. Then it rises.
`

export const SALT_ROAD = 'Story/The salt road.canvas'
/** The demo: names, except where the DM wants to read along. */
export const SALT_ROAD_BOARD = canvas(
  [
    frame('f1', 'Saltmere', [0, 0, 660, 400], '5'),
    frame('f2', 'The old forest', [820, 0, 640, 400], '4'),
    frame('f3', 'The reef', [370, 580, 770, 410], '6'),
    noteCard('ilse', 'Story/Ilse, harbour master.md', [30, 50, 200, 48]),
    noteCard('ferry', 'Story/The missing ferry.md', [370, 40, 260, 330]),
    textCard('favour', 'Ilse now owes the party **a favour**', [30, 240, 200, 64], '4'),
    noteCard('watch', 'Story/The old watch.png', [850, 40, 260, 180]),
    noteCard('bram', 'Story/Bram the guide.md', [1230, 106, 200, 48]),
    noteCard('keepers', 'Story/Lamp Keepers.md', [880, 320, 200, 48]),
    noteCard('bell', 'Story/The drowned bell.md', [400, 640, 200, 48]),
    noteCard('witch', 'Story/The Reef Witch.md', [850, 620, 260, 280], '1'),
    textCard('tide', 'Spring tide in **3 days**', [400, 790, 200, 48], '3'),
    webCard('tables', 'https://www.example.com/tides', [390, 900, 220, 64]),
  ],
  [
    line('ilse', 'ferry', 'asks for help', { sides: 'right left', color: '4' }),
    line('ilse', 'favour', 'in return', { sides: 'bottom top', color: '4' }),
    line('ferry', 'watch', 'its lamp was seen at', { sides: 'right left' }),
    line('bram', 'watch', 'knows the way'),
    line('watch', 'keepers', 'is held by'),
    line('keepers', 'witch', 'light false lamps for', { sides: 'bottom top', color: '1' }),
    line('witch', 'bell', 'wants it back', { sides: 'left right', color: '1' }),
    line('ferry', 'bell', 'was carrying', { sides: 'bottom top' }),
    line('bell', 'tide', 'rings at', { sides: 'bottom top' }),
    line('tide', 'tables', undefined, { sides: 'bottom top', toEnd: 'none' }),
  ],
)
export const SALT_ROAD_NOTES: NotesFiles = {
  [SALT_ROAD]: SALT_ROAD_BOARD,
  'Story/Ilse, harbour master.md': '# Ilse, harbour master\n\nKnows every ship.\n',
  'Story/The missing ferry.md': FERRY,
  'Story/The old watch.png': readFileSync(join(__dirname, '../prototypes/demo-map.png')),
  'Story/Bram the guide.md': 'Afraid of the dark.\n',
  'Story/Lamp Keepers.md': 'Keep the lamps lit.\n',
  'Story/The drowned bell.md': 'Rings by itself.\n',
  'Story/The Reef Witch.md': WITCH,
}

export const boardWindow = (dm: Page, name: string): Locator => dm.getByRole('dialog', { name: `Item window ${name}`, exact: true })
export const boardCard = (board: Locator, name: string): Locator => board.getByRole('article', { name, exact: true })
export const boardFrame = (board: Locator, title: string): Locator => board.getByRole('region', { name: `Frame ${title}`, exact: true })
/** A line, by the id `line` gave it. */
export const boardLine = (board: Locator, id: string): Locator => board.locator(`.react-flow__edge[data-id="${id}"] .board-line`)
export const showAll = (board: Locator): Locator => board.getByRole('button', { name: 'Show all' })
/** Presses Show all or Full screen, and waits until the board has moved: it does in the next frame, so what is measured right after the press is where it was. */
export async function pressToMove(button: Locator): Promise<void> {
  await button.click()
  await nextFrame(button.page())
}
/** How large the board is drawn: 1 at 100%. */
export const zoomOf = (board: Locator): Promise<number> => board.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)

/** Zooms the board with the wheel until it is drawn `to` times its size, with the mouse right above the upper left corner of `over`. */
export async function zoomTo(dm: Page, board: Locator, to: number, over?: Locator) {
  const at = await boxOf(over ?? board.locator('.board-canvas'))
  await dm.mouse.move(at.x + 10, at.y + (over ? -4 : 10))
  await expect(async () => {
    const off = Math.log2(to / (await zoomOf(board)))
    if (Math.abs(off) > 0.005) await dm.mouse.wheel(0, -off * 500)
    await expect.poll(async () => Math.abs((await zoomOf(board)) / to - 1), { timeout: 300 }).toBeLessThan(0.02)
  }).toPass()
  // A move ends a moment after the last turn of the wheel; until then a card's text is a picture.
  await expect(board.locator('.board-canvas')).not.toHaveAttribute('data-moving')
}

/** The editor in the card the DM types in, the only one of its board. */
export const typedText = (board: Locator): Locator => board.getByRole('textbox', { name: 'Note text' })

/** Where the editor's list of suggestions is, whole in the window. Its first place, for a moment in which nothing is drawn, is far above it. */
export async function listBox(list: Locator) {
  await expect.poll(async () => inside(await boxOf(list), await windowBox(list.page()))).toBe(true)
  return boxOf(list)
}

/** A file's row in the Notes tree, by its path: a Note can have the same name. */
export const boardEntry = (dm: Page, path: string): Locator => notesTree(dm).locator(`[data-path="${path}"]`)

/** Clicks it there, with the Vault open at the Notes. */
export async function openFromTree(dm: Page, path: string) {
  if (!(await notesTree(dm).isVisible())) await ((await vaultWindow(dm).isVisible()) ? vaultFold(dm).click() : openNotes(dm))
  await boardEntry(dm, path).click()
}

/** Opens a board from the Notes tree, and waits until what is on it is drawn, in its place. */
export async function openBoard(dm: Page, path: string): Promise<Locator> {
  await openFromTree(dm, path)
  const win = boardWindow(dm, path.slice(path.lastIndexOf('/') + 1).replace('.canvas', ''))
  await expect(win.locator('.react-flow__viewport')).toBeVisible()
  await nextFrame(dm)
  return win
}

/** Runs `body` with these files as the Notes folder, a Map open, and the DM View at `size`. */
export const withBoards = (files: NotesFiles, [width, height]: [number, number], body: (dm: Page, folder: string, app: ElectronApplication) => Promise<void>) =>
  withNotes(files, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, width, height)
      await setFolder(dm, folder)
      await importMap(dm)
      try {
        await body(dm, folder, app)
      } finally {
        // A test that fails with a change that can't be saved: the app would wait for an answer (#525), and the test for the app.
        if (!dm.isClosed())
          await app.evaluate(({ BrowserWindow }) =>
            BrowserWindow.getAllWindows().forEach((w) => {
              w.removeAllListeners('close')
              w.webContents.on('will-prevent-unload', (e) => e.preventDefault())
            }),
          )
      }
    }),
  )
