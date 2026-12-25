import { expect, test, type Locator, type Page } from '@playwright/test'
import { showTableViewWindow, windowFor, withApp, settled } from './electronApp'
import { solidPng } from './pngFixture'

// Dragging rows and whole Groups by their Grip (ADR-0018): the row follows the pointer and the list opens a gap where
// it will land; the gap's place decides joining or leaving a Group; Escape cancels; players see only the drop.

const box = async (l: Locator) => (await l.boundingBox())!

/**
 * Presses `grip` and moves the pointer in steps by `dy`, without letting go. Returns how to let go, or to cancel with
 * Escape first.
 */
async function lift(dm: Page, grip: Locator) {
  // Rows slide after a drop or Escape; press the grip where it ends up, not where it is mid-slide.
  await settled(dm)
  // The list takes no new drag until the last one is over, a moment after its rows stop sliding.
  await expect(dm.locator('.drag-sliding, .drag-dropped')).toHaveCount(0)
  const g = await box(grip)
  const x = g.x + g.width / 2
  const y = g.y + g.height / 2
  await dm.mouse.move(x, y)
  await dm.mouse.down()
  return {
    /** Moves the dragged line by `dy` from where it was pressed. */
    by: async (dy: number) => dm.mouse.move(x, y + dy, { steps: 4 }),
    drop: () => dm.mouse.up(),
    cancel: async () => {
      await dm.keyboard.press('Escape')
      await dm.mouse.up()
    },
  }
}

/** How far to move `line` for its top to come to `target`'s top, measured now, plus `extra`. */
const offset = async (line: Locator, target: Locator, extra = 0) => (await box(target)).y - (await box(line)).y + extra

const labels = (list: Locator) => list.getByRole('listitem').evaluateAll((items) => items.flatMap((i) => (i.getAttribute('aria-label') ? [i.getAttribute('aria-label')!] : [])))

/** A revealed 700 x 700 Map with Goblins 1 to 3 and the PC Aria; returns their ids. */
async function arena(dm: Page): Promise<{ goblins: string[]; aria: string }> {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  const png = [...solidPng(700, 700, [60, 90, 60])]
  return dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
    if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
    const goblins: string[] = []
    for (const x of [105, 245, 385]) {
      const r = await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 105 } })
      if (r.ok) goblins.push(r.result.createdId!)
    }
    const pc = await api.dispatch({ type: 'addPc', name: 'Aria' })
    return { goblins, aria: pc.ok ? pc.result.createdId! : '' }
  }, png)
}

test('on the Start combat screen a dragged row joins or leaves a Group by its gap, a Group moves whole, Escape cancels', () =>
  withApp(async (_app, dm) => {
    await arena(dm)
    // The Start combat screen: Goblin 1 15, Goblin 2 10, Goblin 3 5, Aria 1; Goblins 1 and 2 grouped at 20.
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await tracker.getByRole('button', { name: 'Start combat' }).click()
    const screen = dm.getByRole('dialog', { name: 'Start combat' })
    const rows = screen.getByRole('list', { name: 'Combatants' })
    const setupLine = (name: string) => rows.getByRole('listitem', { name, exact: true })
    for (const [name, initiative] of [['Goblin 1', '15'], ['Goblin 2', '10'], ['Goblin 3', '5'], ['Aria', '1']]) {
      await screen.getByRole('textbox', { name: `Initiative of ${name}` }).fill(initiative)
      await screen.getByRole('textbox', { name: `Initiative of ${name}` }).press('Enter')
    }
    await setupLine('Goblin 1').locator('.row-name').click()
    await setupLine('Goblin 2').locator('.row-name').click({ modifiers: ['Control'] })
    await dm.keyboard.press('g')
    await screen.getByRole('textbox', { name: 'Initiative of Goblins' }).fill('20')
    await screen.getByRole('textbox', { name: 'Initiative of Goblins' }).press('Enter')
    expect(await labels(rows)).toEqual(['Group Goblins', 'Goblin 1', 'Goblin 2', 'Goblin 3', 'Aria'])

    // Goblin 3 dragged up into Goblin 2's place: its gap is between two members, so it joins the Group there.
    let drag = await lift(dm, rows.getByRole('button', { name: 'Drag Goblin 3' }))
    await drag.by(await offset(setupLine('Goblin 3'), setupLine('Goblin 2')))
    // While the gap is inside the Group, the row shows indented and the Group's header lights up.
    await expect(setupLine('Goblin 3')).toHaveClass(/in-group/)
    await expect(setupLine('Group Goblins')).toHaveClass(/gap-inside/)
    // Nothing changes until the drop.
    expect(await labels(rows)).toEqual(['Group Goblins', 'Goblin 1', 'Goblin 2', 'Goblin 3', 'Aria'])
    await drag.drop()
    await expect.poll(() => labels(rows)).toEqual(['Group Goblins', 'Goblin 1', 'Goblin 3', 'Goblin 2', 'Aria'])
    await expect(screen.getByRole('textbox', { name: 'Initiative of Goblin 3' })).toHaveCount(0)

    // Escape cancels: Aria dragged to the top slides back, with no change.
    drag = await lift(dm, rows.getByRole('button', { name: 'Drag Aria' }))
    await drag.by(await offset(setupLine('Aria'), setupLine('Group Goblins')))
    await expect(setupLine('Aria')).toHaveClass(/lifted/)
    await drag.cancel()
    await expect(setupLine('Aria')).not.toHaveClass(/lifted/)
    await expect(screen).toBeVisible()
    expect(await labels(rows)).toEqual(['Group Goblins', 'Goblin 1', 'Goblin 3', 'Goblin 2', 'Aria'])

    // The whole Group dragged below Aria: while dragged it is its header with "+3 members"; it lands as one block.
    drag = await lift(dm, rows.getByRole('button', { name: 'Drag Group Goblins' }))
    await expect(setupLine('Group Goblins')).toContainText('+3 members')
    await expect(setupLine('Goblin 1')).toBeHidden()
    await drag.by(await offset(setupLine('Group Goblins'), setupLine('Aria'), 12))
    await drag.drop()
    await expect.poll(() => labels(rows)).toEqual(['Aria', 'Group Goblins', 'Goblin 1', 'Goblin 3', 'Goblin 2'])
    await expect(screen.getByRole('textbox', { name: 'Initiative of Goblins' })).toHaveValue('20')

    // A member dragged out above its Group's header leaves it, landing right there.
    drag = await lift(dm, rows.getByRole('button', { name: 'Drag Goblin 2' }))
    await drag.by(await offset(setupLine('Goblin 2'), setupLine('Group Goblins')))
    await expect(setupLine('Goblin 2')).not.toHaveClass(/in-group/)
    await drag.drop()
    await expect.poll(() => labels(rows)).toEqual(['Aria', 'Goblin 2', 'Group Goblins', 'Goblin 1', 'Goblin 3'])

    // Begin keeps the order.
    await screen.getByRole('button', { name: /^Begin/ }).click()
    await expect(screen).toHaveCount(0)
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    expect(await labels(turnOrder)).toEqual(['Aria', 'Goblin 2', 'Group Goblins', 'Goblin 1', 'Goblin 3'])
  }))

test('in the Combat Tracker rows and Groups drag the same way, and players see only the drop', () =>
  withApp(async (app, dm) => {
    const { goblins, aria } = await arena(dm)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    // Aria, Goblin 2, then the Group of Goblins 1 and 3 at 20.
    await dm.evaluate(
      ({ goblins: [g1, g2, g3], aria }) =>
        window.dndSplitter.dispatch({ type: 'startCombat', groups: [{ tokenIds: [g1, g3], initiative: 20 }], initiatives: { [g2]: 10, [aria]: 5 }, order: [aria, g2, g1, g3] }),
      { goblins, aria },
    )
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const turnOrder = tracker.getByRole('list', { name: 'Turn order' })
    const trackerLine = (name: string) => turnOrder.getByRole('listitem', { name, exact: true })
    await expect.poll(() => labels(turnOrder)).toEqual(['Aria', 'Goblin 2', 'Group Goblins', 'Goblin 1', 'Goblin 3'])
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect.poll(() => labels(strip)).toEqual(['Aria', 'G2', 'Goblins'])

    // In the tracker: the Group dragged to the top. The players' strip stays as it was until the drop.
    let drag = await lift(dm, turnOrder.getByRole('button', { name: 'Drag Group Goblins' }))
    await expect(trackerLine('Group Goblins')).toContainText('+2 members')
    await drag.by(await offset(trackerLine('Group Goblins'), trackerLine('Aria')))
    await expect(trackerLine('Group Goblins')).toHaveClass(/lifted/)
    expect(await labels(strip)).toEqual(['Aria', 'G2', 'Goblins'])
    await drag.drop()
    await expect.poll(() => labels(turnOrder)).toEqual(['Group Goblins', 'Goblin 1', 'Goblin 3', 'Aria', 'Goblin 2'])
    await expect.poll(() => labels(strip)).toEqual(['Goblins', 'Aria', 'G2'])

    // A row dragged in the tracker, then Escape: nothing changes, and there is nothing to undo.
    const undoBefore = await dm.getByRole('button', { name: 'Undo' }).getAttribute('title')
    drag = await lift(dm, turnOrder.getByRole('button', { name: 'Drag Goblin 2' }))
    await drag.by(await offset(trackerLine('Goblin 2'), trackerLine('Goblin 1')))
    await expect(trackerLine('Goblin 2')).toHaveClass(/in-group/)
    await drag.cancel()
    await expect(trackerLine('Goblin 2')).not.toHaveClass(/lifted/)
    expect(await labels(turnOrder)).toEqual(['Group Goblins', 'Goblin 1', 'Goblin 3', 'Aria', 'Goblin 2'])
    expect(await dm.getByRole('button', { name: 'Undo' }).getAttribute('title')).toBe(undoBefore)

    // Goblin 2 dragged in between the members joins the Group, taking its initiative; the strip follows on the drop.
    drag = await lift(dm, turnOrder.getByRole('button', { name: 'Drag Goblin 2' }))
    await drag.by(await offset(trackerLine('Goblin 2'), trackerLine('Goblin 3')))
    await expect(trackerLine('Goblin 2')).toHaveClass(/in-gap-group/)
    expect(await labels(strip)).toEqual(['Goblins', 'Aria', 'G2'])
    await drag.drop()
    await expect.poll(() => labels(turnOrder)).toEqual(['Group Goblins', 'Goblin 1', 'Goblin 2', 'Goblin 3', 'Aria'])
    await expect(trackerLine('Goblin 2').locator('.row-init')).toHaveText('20')
    await expect.poll(() => labels(strip)).toEqual(['Goblins', 'Aria'])
  }))
