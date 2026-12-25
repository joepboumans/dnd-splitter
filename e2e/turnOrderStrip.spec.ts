import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { pickTheme, tableViewSettings, showTableViewWindow, startCombat, windowFor, withApp, settled } from './electronApp'
import { coloursIn, dispatch, hex, is, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

/** A 700 x 700 Map revealed all over, with `count` Goblin Tokens on it; returns the Area's id. */
async function arenaWithGoblins(dm: Page, count: number): Promise<string> {
  const png = [...solidPng(700, 700, [60, 90, 60])]
  return dm.evaluate(
    async ({ bytes, count }) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      for (let i = 0; i < count; i++) await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 35 + 70 * (i % 10), y: 35 + 70 * Math.floor(i / 10) } })
      return area.ok ? area.result.createdId! : ''
    },
    { bytes: png, count },
  )
}

const shots = process.env.E2E_SHOTS

/** The side and health colours players know, the same in every Theme (#365), and the two colours of a name. */
const SIDE = { npc: '#b3261e', friendly: '#0f7a3a', lair: '#555555', pc: '#3d8bfd' }
const HEALTH = { Healthy: '#3fb950', Hurt: '#e3c341', Bloodied: '#f0883e', 'Looking Rough': '#f85149', Dead: '#8b8b8b' }
const [NEAR_BLACK, WHITE] = ['#11111b', '#ffffff']
const channels = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16))
const css = (colour: string) => `rgb(${channels(colour).join(', ')})`

/**
 * One Combatant of every kind on a Map of one `ground` colour, with the Strip on the bottom edge and the Ogre taking
 * its turn; returns the Tokens' ids by name.
 */
const everyKind = (dm: Page, ground: [number, number, number]): Promise<Record<string, string>> =>
  dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    const stats = { id: 'one', name: 'One', size: 'medium', ac: 12, hp: 20, speed: '30 ft.', abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } } as const
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
    if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
    await api.dispatch({ type: 'fitTableViewRectToMap' })
    await api.dispatch({ type: 'addLairAction', name: 'Quake', text: 'The ground shakes.' })
    await api.dispatch({ type: 'setDisplay', stripEdge: 'bottom' })
    const ids: Record<string, string> = {}
    const initiatives: Record<string, number> = {}
    for (const [i, name] of ['Ogre', 'Goblin', 'Guard', 'Spy', 'Zombie'].entries()) {
      const token = await api.dispatch({ type: 'addToken', statBlock: { ...stats, id: name.toLowerCase(), name }, at: { x: 35 + 70 * i, y: 35 } })
      if (!token.ok) throw new Error(token.error)
      ids[name] = token.result.createdId!
      await api.dispatch({ type: 'updateToken', tokenId: ids[name], changes: { label: name } })
      initiatives[ids[name]] = name === 'Ogre' ? 30 : 10 - i
    }
    for (const [i, [name, colour]] of ([['Aria', null], ['Tom', '#f2e05a'], ['Nox', '#2b1b4d']] as const).entries()) {
      const pc = await api.dispatch({ type: 'addPc', name })
      if (!pc.ok) throw new Error(pc.error)
      const pcId = pc.result.createdId!
      if (colour) await api.dispatch({ type: 'setPcColour', pcId, colour })
      initiatives[pcId] = 18 - i
    }
    await api.dispatch({ type: 'setHealthHidden', tokenId: ids.Spy, hidden: true })
    await api.dispatch({ type: 'changeHp', tokenId: ids.Ogre, delta: -12 })
    await api.dispatch({ type: 'changeHp', tokenId: ids.Goblin, delta: -17 })
    await api.dispatch({ type: 'startCombat', initiatives })
    await api.dispatch({ type: 'changeHp', tokenId: ids.Zombie, delta: -20 })
    return ids
  }, [...solidPng(700, 700, ground)])

/** Shows the Table View window with everything Sent; gives its Turn Order Strip, a card by name and a Combatant's id by name. */
async function sentStrip(app: ElectronApplication, dm: Page) {
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  const strip = player.getByRole('list', { name: 'Turn Order Strip' })
  await expect(strip.getByRole('listitem')).toHaveCount(9)
  const card = (name: string) => strip.getByRole('listitem', { name, exact: true })
  const combatantId = (name: string) => player.evaluate((name) => window.__playerModel!.combat!.combatants.find((c) => c.name === name)!.id, name)
  return { player, card, combatantId }
}

test('each card is its side’s colour, its name at the start in near-black or white, and a monster’s health fills the rest below a dark line', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await everyKind(dm, [217, 206, 176])
    const { player, card, combatantId } = await sentStrip(app, dm)
    await dispatch(dm, { type: 'setFriendly', combatantId: await combatantId('Guard'), friendly: true })
    await expect(card('Guard')).toHaveCSS('background-color', css(SIDE.friendly))
    await settled(player)
    if (shots) await player.screenshot({ path: `${shots}/strip-colours.png` })

    const looks: [string, string, string, keyof typeof HEALTH | null][] = [
      ['Ogre', SIDE.npc, WHITE, 'Bloodied'],
      ['Lair', SIDE.lair, WHITE, null],
      ['Aria', SIDE.pc, NEAR_BLACK, null],
      ['Tom', '#f2e05a', NEAR_BLACK, null],
      ['Nox', '#2b1b4d', WHITE, null],
      ['Goblin', SIDE.npc, WHITE, 'Looking Rough'],
      ['Guard', SIDE.friendly, WHITE, 'Healthy'],
      ['Spy', SIDE.npc, WHITE, null],
    ]
    const screenHeight = await player.evaluate(() => innerHeight)
    for (const [name, side, ink, health] of looks) {
      await expect(card(name), name).toHaveCSS('background-color', css(side))
      const written = card(name).locator('.name')
      await expect(written).toHaveCSS('color', css(ink))
      await expect(written).toHaveCSS('font-family', /^"?Space Grotesk/)
      // At the start of the card: near its left side and its top.
      const [whole, text] = [await box(card(name)), await box(written)]
      const em = await card(name).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      expect(text.x - whole.x, name).toBeGreaterThan(0)
      expect(text.x - whole.x, name).toBeLessThan(em)
      expect(text.y - whole.y, name).toBeLessThan(em)
      await expect(written).toHaveCSS('text-align', /^(start|left)$/)

      const part = card(name).locator('.health-part')
      if (!health) {
        await expect(part, name).toHaveCount(0)
        await expect(card(name)).toHaveText(name)
        continue
      }
      await expect(part).toHaveCSS('background-color', css(HEALTH[health]))
      await expect(part.locator('.health')).toHaveText(health)
      await expect(part.locator('.health')).toHaveCSS('color', css(NEAR_BLACK))
      await expect(part).toHaveCSS('border-top-color', css(NEAR_BLACK))
      expect(await part.evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth))).toBeGreaterThanOrEqual(1)
      // The rest of the card: from under the name to the card's end or the edge of the screen, as wide as the card.
      const filled = await box(part)
      expect(filled.y).toBeGreaterThanOrEqual(text.y + text.height - 1)
      expect(filled.y + filled.height).toBeGreaterThanOrEqual(Math.min(screenHeight, whole.y + whole.height) - em * 0.4)
      expect(filled.width).toBeGreaterThan(whole.width - em)
    }
    // What players really see of the card with a hidden Health Description below its name: its side's colour only.
    const [spy, spyName] = [await box(card('Spy')), await box(card('Spy').locator('.name'))]
    const from = Math.ceil(spyName.y + spyName.height + 2)
    const seen = await coloursIn(player, dm, { x: Math.ceil(spy.x + 4), y: from, width: Math.floor(spy.width * 0.8), height: Math.floor(screenHeight - from - 1) })
    expect(seen.map(hex)).toEqual([SIDE.npc])

    // Dead: faded, and its name struck through.
    await expect(card('Zombie').locator('.name')).toHaveCSS('text-decoration-line', 'line-through')
    await expect(card('Spy').locator('.name')).toHaveCSS('text-decoration-line', 'none')
    await expect(card('Zombie').locator('.health')).toHaveText('Dead')
    const zombie = await box(card('Zombie'))
    const [ground] = await pixelsAt(player, dm, [{ x: zombie.x + zombie.width * 0.85, y: zombie.y + zombie.height * 0.08 }])
    expect(is(ground, SIDE.npc, 40), `the ground of a Dead card, ${hex(ground)}`).toBe(false)

    // The Round card stays dark with light text, its number in the font for numbers.
    const round = player.locator('.turn-order-strip .round')
    const [behind, written] = await round.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color].map((c) => c.match(/\d+/g)!.map(Number)))
    expect(Math.max(...behind)).toBeLessThan(60)
    expect(Math.min(...written)).toBeGreaterThan(200)
    await expect(round.locator('.round-number')).toHaveCSS('font-family', /^"?Space Mono/)
  }))

for (const [map, ground] of [['light', [238, 232, 214]], ['dark', [24, 22, 28]]] as const) {
  test(`cards have a light edge inside a dark one, and the one taking its turn an outline in the Theme's turn ring colour with a point toward the Map, on a ${map} Map`, () =>
    withApp(async (app, dm) => {
      await expect(dm.locator('.map-host canvas')).toBeVisible()
      await everyKind(dm, [...ground])
      const { player, card } = await sentStrip(app, dm)
      const before = await box(card('Ogre'))
      await dispatch(dm, { type: 'setDisplay', stripSize: 3 })
      await expect.poll(async () => (await box(card('Ogre'))).height).toBeCloseTo(before.height * 3, 0)
      await settled(player)
      if (shots) await player.screenshot({ path: `${shots}/strip-edges-${map}.png` })

      /** What a line down onto the top of a card crosses, at a fraction of its width, from `above` px over the card. */
      const crossed = async (of: Locator, at: number, above: number) => {
        const b = await box(of)
        return pixelsAt(player, dm, Array.from({ length: above + 14 }, (_, i) => ({ x: b.x + b.width * at, y: b.y - above + i })))
      }
      const first = (pixels: number[][], matches: (p: number[]) => boolean) => pixels.findIndex(matches)
      const waiting = await crossed(card('Spy'), 0.15, 6)
      const seen = waiting.map(hex).join()
      const light = waiting.findIndex((p, i) => i >= 5 && Math.min(...p) > 200)
      expect(first(waiting.slice(0, light), (p) => Math.max(...p) < 90), seen).toBeGreaterThanOrEqual(0)
      expect(light, seen).toBeGreaterThan(0)
      expect(first(waiting.slice(light), (p) => is(p, SIDE.npc)), seen).toBeGreaterThan(0)

      // Its turn: the edge is the turn ring's colour, and above its middle a point in it reaches over the Map.
      const turnsIn = async (turn: string) => {
        await expect(card('Ogre')).toHaveCSS('outline-color', css(turn))
        await expect(card('Aria')).not.toHaveCSS('outline-color', css(turn))
        const [middle, side] = [await crossed(card('Ogre'), 0.5, 6), await crossed(card('Ogre'), 0.2, 6)]
        const reached = first(middle, (p) => is(p, turn))
        expect(reached, middle.map(hex).join()).toBeGreaterThanOrEqual(0)
        expect(reached, middle.map(hex).join()).toBeLessThan(4)
        expect(first(side, (p) => is(p, turn)), side.map(hex).join()).toBeGreaterThanOrEqual(5)
      }
      await turnsIn('#f9e2af')
      // Slid out in full: down to the edge of the screen, as deep as every card.
      const [ogre, whole] = [await box(card('Ogre')), await box(player.locator('.turn-order-strip'))]
      expect(ogre.y + ogre.height).toBeCloseTo(whole.y + whole.height, 0)
      expect(ogre.height).toBeCloseTo((await box(card('Aria'))).height, 0)

      // Another Theme changes the turn's colour at once, and no side or health colour.
      await pickTheme(dm, 'Dark')
      await turnsIn('#ffc83d')
      await expect(card('Ogre')).toHaveCSS('background-color', css(SIDE.npc))
      await expect(card('Ogre').locator('.health-part')).toHaveCSS('background-color', css(HEALTH.Bloodied))
    }))
}

test('a waiting Group’s card is its side’s colour with a chip per member in its health colour, Conditions sit below a card’s name, and flipped every card reads from the other side', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await everyKind(dm, [60, 90, 60])
    const { player, card, combatantId } = await sentStrip(app, dm)
    const [goblin, guard, spy, aria, ogre] = [await combatantId('Goblin'), await combatantId('Guard'), await combatantId('Spy'), await combatantId('Aria'), await combatantId('Ogre')]
    await dispatch(dm, { type: 'groupCombatants', combatantIds: [goblin, guard, spy] })
    await dispatch(dm, { type: 'renameGroup', groupId: await player.evaluate(() => window.__playerModel!.combat!.groups[0].id), name: 'Raiders' })
    await expect(card('Raiders')).toBeVisible()
    for (const [combatantId, condition] of [[aria, 'poisoned'], [ogre, 'prone'], [ogre, 'restrained'], [ogre, 'frightened']] as const)
      await dispatch(dm, { type: 'addCondition', combatantId, condition, ends: { combatantId, at: 'end', rounds: 3 } })
    await expect(card('Ogre').locator('.line')).toHaveCount(3)
    await dispatch(dm, { type: 'setDisplay', stripSize: 2 })
    await settled(player)
    if (shots) await player.screenshot({ path: `${shots}/strip-group.png` })

    const raiders = card('Raiders')
    await expect(raiders).toHaveCSS('background-color', css(SIDE.npc))
    await expect(raiders.locator(':scope .name').first()).toHaveCSS('color', css(WHITE))
    const chips = raiders.locator('.chip')
    await expect(chips).toHaveText(['Goblin', 'Guard', 'Spy'])
    // The Spy's Health Description is hidden: its chip has the card's own colours.
    const filled = [HEALTH['Looking Rough'], HEALTH.Healthy, null]
    for (const [i, fill] of filled.entries()) {
      await expect(chips.nth(i)).toHaveCSS('background-color', fill ? css(fill) : 'rgba(0, 0, 0, 0)')
      await expect(chips.nth(i)).toHaveCSS('color', css(fill ? NEAR_BLACK : WHITE))
      expect(await chips.nth(i).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    }
    // On its own turn's card every Condition is inside it, below the name; a PC's are in its name's colour.
    const [ogreBox, lastLine] = [await box(card('Ogre')), await box(card('Ogre').locator('.line').last())]
    expect(lastLine.y + lastLine.height).toBeLessThan(ogreBox.y + ogreBox.height)
    await expect(card('Aria').locator('.line')).toHaveText('Poisoned · 3')
    await expect(card('Aria').locator('.line')).toHaveCSS('color', css(NEAR_BLACK))
    await expect(card('Aria').locator('.turns')).toHaveCSS('font-family', /^"?Space Mono/)

    // Flipped, the text reads from the Map's side: each name starts at the card's right, at the edge of the screen,
    // with its health toward the Map; the hand runs from the other end.
    await dispatch(dm, { type: 'setDisplay', stripFlipped: true })
    await expect.poll(async () => (await box(card('Ogre'))).x).toBeGreaterThan((await box(card('Aria'))).x)
    await settled(player)
    if (shots) await player.screenshot({ path: `${shots}/strip-flipped.png` })
    const bottom = await box(player.locator('.turn-order-strip'))
    for (const name of ['Ogre', 'Raiders', 'Zombie']) {
      const [whole, written, below] = [await box(card(name)), await box(card(name).locator('.name').first()), await box(card(name).locator('.below'))]
      const em = await card(name).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      expect(whole.x + whole.width - (written.x + written.width), name).toBeLessThan(em)
      expect(bottom.y + bottom.height - (written.y + written.height), name).toBeLessThan(em)
      expect(bottom.y + bottom.height - (written.y + written.height), name).toBeGreaterThan(-1)
      expect(below.y + below.height, name).toBeLessThanOrEqual(written.y + 1)
    }

    // On the Group's turn, long Token Labels, a long name and many Conditions stay inside the card too.
    await dispatch(dm, { type: 'renameGroup', groupId: await player.evaluate(() => window.__playerModel!.combat!.groups[0].id), name: 'Raiders of the Red Hand' })
    for (const condition of ['prone', 'blinded', 'charmed', 'deafened', 'frightened', 'grappled'] as const)
      await dispatch(dm, { type: 'addCondition', combatantId: goblin, condition, ends: { combatantId: goblin, at: 'end', rounds: 10 } })
    const long = card('Raiders of the Red Hand')
    for (let i = 0; i < 9 && (await long.getAttribute('aria-current')) !== 'step'; i++) await dispatch(dm, { type: 'nextTurn' })
    await expect(long).toHaveAttribute('aria-current', 'step')
    await expect(long.locator('.condition')).toHaveCount(6)
    await settled(player)
    if (shots) await player.screenshot({ path: `${shots}/strip-group-long.png` })
    expect(await long.locator('.name-row .name').evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
    const whole = await box(long)
    const name = await box(long.locator('.name-row .name'))
    for (const row of await long.locator('.member').all()) {
      const b = await box(row)
      expect(within(b, whole)).toBe(true)
      // The Token Label leaves room for the rest, which stays large enough to read.
      expect((await box(row.locator('.chip'))).width).toBeLessThan(b.width * 0.5)
      for (const word of await row.locator('.member-health').all()) expect(await word.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(b.height * 0.2)
      expect(apart(b, name)).toBeGreaterThan(-1)
      const parts = await Promise.all((await row.locator('.chip, .member-health, .condition').all()).map(box))
      for (const [i, part] of parts.entries()) {
        expect(within(part, b)).toBe(true)
        for (const other of parts.slice(i + 1)) expect(apart(part, other)).toBeGreaterThan(-0.5)
      }
      const label = row.locator('.label')
      expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), (await label.textContent())!).toBe(true)
    }
  }))

/** How far apart two boxes are, on the side where they are furthest apart; below 0 they overlap. */
const apart = (a: Box, b: Box) => Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width), a.y - (b.y + b.height), b.y - (a.y + a.height))
type Box = { x: number; y: number; width: number; height: number }

/**
 * Aria, taking her turn, then a Group of `count` Goblins and one more in Fog, then a Guard, with the Strip on the bottom
 * edge at Strip size 3, everything Sent. The Goblins are G1, G2… in turn order: G1 Hurt, G2 Dead, G3 Looking Rough and G4 Dead, both with
 * a hidden Health Description, and the others Healthy. Gives the seen Goblins' Combatant ids.
 */
async function groupFight(app: ElectronApplication, dm: Page, count: number) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await dm.evaluate(
    async ({ bytes, count }) => {
      const run = async (command: Parameters<typeof window.dndSplitter.dispatch>[0]) => {
        const r = await window.dndSplitter.dispatch(command)
        if (!r.ok) throw new Error(`${command.type}: ${r.error}`)
        return r.result.createdId!
      }
      const stats = { id: 'goblin', name: 'Goblin', size: 'medium', ac: 12, hp: 20, speed: '30 ft.', abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } } as const
      await run({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await run({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const seen = await run({ type: 'addArea', name: 'Seen', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 490 } }] })
      await run({ type: 'setRevealed', areaIds: [seen], revealed: true })
      await run({ type: 'fitTableViewRectToMap' })
      await run({ type: 'setDisplay', stripEdge: 'bottom', stripSize: 3 })
      const goblins: string[] = []
      for (let i = 0; i <= count; i++) {
        const inFog = i === count
        const id = await run({ type: 'addToken', statBlock: stats, at: inFog ? { x: 35, y: 665 } : { x: 35 + 70 * (i % 10), y: 35 + 70 * Math.floor(i / 10) } })
        await run({ type: 'updateToken', tokenId: id, changes: { label: `G${i + 1}` } })
        goblins.push(id)
      }
      const guard = await run({ type: 'addToken', statBlock: { ...stats, id: 'guard', name: 'Guard' }, at: { x: 35, y: 455 } })
      await run({ type: 'updateToken', tokenId: guard, changes: { label: 'Guard' } })
      const aria = await run({ type: 'addPc', name: 'Aria' })
      await run({ type: 'startCombat', groups: [{ tokenIds: goblins, initiative: 20 }], initiatives: { [guard]: 1, [aria]: 30 } })
      for (const [i, delta] of [-8, -20, -17, -20].entries()) await run({ type: 'changeHp', tokenId: goblins[i], delta })
      for (const i of [2, 3]) await run({ type: 'setHealthHidden', tokenId: goblins[i], hidden: true })
    },
    { bytes: [...solidPng(700, 700, [60, 90, 60])], count },
  )
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  const strip = player.getByRole('list', { name: 'Turn Order Strip' })
  await expect(strip.getByRole('listitem')).toHaveCount(3)
  const ids = await player.evaluate(() => window.__playerModel!.combat!.combatants.filter((c) => c.groupId).map((c) => c.id))
  return { player, ids, group: strip.getByRole('listitem', { name: 'Goblins', exact: true }), guard: strip.getByRole('listitem', { name: 'Guard', exact: true }) }
}

/** Whether `inner` lies within `outer`, give or take a pixel. */
const within = (inner: Box, outer: Box) =>
  inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.width <= outer.x + outer.width + 1 && inner.y + inner.height <= outer.y + outer.height + 1

/** What of a card is on the screen and not under the next card, its outline left out. */
const seenOf = async (player: Page, card: Locator): Promise<Box> => {
  const b = await box(card)
  const covered = await card.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--covered')))
  return { ...b, width: b.width - covered, height: Math.min(b.height, (await player.evaluate(() => innerHeight)) - b.y) }
}

for (const count of [4, 8, 12]) {
  test(`a waiting Group of ${count} shows a health-coloured chip per member players have seen, all inside its card`, () =>
    withApp(async (app, dm) => {
      const { player, ids, group } = await groupFight(app, dm, count)
      await dispatch(dm, { type: 'addCondition', combatantId: ids[0], condition: 'poisoned' })
      await dispatch(dm, { type: 'setConcentration', combatantId: ids[0] })
      await expect(group.locator('.chip').getByRole('img', { name: 'Concentrating' })).toBeVisible()
      await settled(player)
      if (shots) await player.screenshot({ path: `${shots}/strip-group-${count}-waiting.png` })

      await expect(group).toHaveCSS('background-color', css(SIDE.npc))
      const chips = group.locator('.chip')
      await expect(chips.locator('.label')).toHaveText(Array.from({ length: count }, (_, i) => `${i + 1}`))
      await expect(group.locator('.member, .line, .condition')).toHaveCount(0)

      // Healthy, or as hurt as it is; a hidden Health Description, also Dead, leaves the card's own colours.
      const fills = [HEALTH.Hurt, HEALTH.Dead, null, null, ...Array.from({ length: count - 4 }, () => HEALTH.Healthy)]
      for (const [i, fill] of fills.entries()) {
        await expect(chips.nth(i)).toHaveCSS('background-color', fill ? css(fill) : 'rgba(0, 0, 0, 0)')
        await expect(chips.nth(i)).toHaveCSS('color', css(fill ? NEAR_BLACK : WHITE))
        await expect(chips.nth(i)).toHaveCSS('text-decoration-line', i === 1 ? 'line-through' : 'none')
      }
      expect(await chips.nth(3).evaluate((el) => el.className)).toBe(await chips.nth(2).evaluate((el) => el.className))

      // Below the whole name and inside what shows of the card, none over another: four on one line, more on two.
      const name = group.locator('.name-row .name')
      expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      const [seen, written] = [await seenOf(player, group), await box(name)]
      const boxes = await Promise.all((await chips.all()).map(box))
      for (const [i, b] of boxes.entries()) {
        expect(within(b, seen), `chip ${i + 1}`).toBe(true)
        expect(b.y).toBeGreaterThanOrEqual(written.y + written.height - 1)
        for (const other of boxes.slice(i + 1)) expect(apart(b, other)).toBeGreaterThan(0)
      }
      expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(count === 4 ? 1 : 2)
      const em = await group.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      expect(boxes[0].height).toBeGreaterThan(em * (count === 12 ? 0.75 : 1))
      await expect(chips.first()).toHaveCSS('font-family', /^"?Space Mono/)
    }))

  test(`a Group of ${count} taking its turn lists each member with its chip, Health Description and Condition Icons inside its card, and the highlight moves with their turns`, () =>
    withApp(async (app, dm) => {
      const { player, ids, group, guard } = await groupFight(app, dm, count)
      for (const combatantId of [ids[0], ids[2]]) {
        await dispatch(dm, { type: 'addCondition', combatantId, condition: 'poisoned', ends: { combatantId, at: 'end', rounds: 10 } })
        await dispatch(dm, { type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
        await dispatch(dm, { type: 'addCondition', combatantId, condition: 'prone' })
      }
      await dispatch(dm, { type: 'nextTurn' })
      await expect(group).toHaveAttribute('aria-current', 'step')
      await expect(group.locator('.condition')).toHaveCount(6)
      await settled(player)
      if (shots) await player.screenshot({ path: `${shots}/strip-group-${count}-turn.png` })

      const rows = group.locator('.member')
      const health = ['Hurt', 'Dead', '', '', ...Array.from({ length: count - 4 }, () => 'Healthy')]
      await expect(rows.locator('.label')).toHaveText(Array.from({ length: count }, (_, i) => `${i + 1}`))
      expect(await rows.evaluateAll((els) => els.map((el) => el.querySelector('.member-health')?.textContent ?? ''))).toEqual(health)
      await expect(rows.nth(0).locator('.chip')).toHaveCSS('background-color', css(HEALTH.Hurt))
      await expect(rows.nth(1).locator('.chip')).toHaveCSS('background-color', css(HEALTH.Dead))
      await expect(rows.nth(1).locator('.member-health')).toHaveCSS('text-decoration-line', 'line-through')
      // The one that is Dead with a hidden Health Description looks as any other with one.
      await expect(rows.nth(3)).toHaveClass('member')
      await expect(rows.nth(3).locator('.chip')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await expect(rows.nth(3).locator('.chip')).toHaveCSS('text-decoration-line', 'none')
      await expect(rows.nth(2).locator('.condition').first()).toHaveAttribute('aria-label', 'Poisoned, 10 turns left')

      // Inside the card, below its larger name, in turn order, and each row's parts beside or below one another in it.
      const em = await group.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      const [whole, written] = [await box(group), await box(group.locator('.name-row .name'))]
      expect(written.height).toBeGreaterThan(em * 1.2)
      let after = written.y + written.height
      for (const [i, row] of (await rows.all()).entries()) {
        const b = await box(row)
        expect(within(b, whole), `row ${i + 1}`).toBe(true)
        expect(b.y, `row ${i + 1}`).toBeGreaterThan(after - 1)
        after = b.y + b.height
        const parts = await Promise.all((await row.locator('.chip, .member-health, .condition').all()).map(box))
        for (const [j, part] of parts.entries()) {
          expect(within(part, b), `part ${j + 1} of row ${i + 1}`).toBe(true)
          for (const other of parts.slice(j + 1)) expect(apart(part, other), `part ${j + 1} of row ${i + 1}`).toBeGreaterThan(-0.5)
        }
        // As large as fits: the rows share the height below the name.
        expect(parts[0].height).toBeGreaterThan(b.height * 0.7)
      }
      expect(after).toBeGreaterThan(whole.y + whole.height - em * (count === 4 ? 1.5 : 0.8))
      expect(after).toBeLessThan(whole.y + whole.height - em * 0.15)
      // A Health Description next to no Conditions is written in full.
      for (const row of [rows.nth(1), rows.last()]) {
        const word = row.locator('.member-health')
        if (await word.count()) expect(await word.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      }

      // The member taking its turn stands out in the turn ring's colour, and only that one.
      const turnOf = async (index: number) => {
        await expect(group.locator('.member.active')).toHaveCount(1)
        await expect(group.locator('.member.active')).toHaveAttribute('data-combatant-id', ids[index])
        await expect(rows.nth(index)).toHaveCSS('background-color', css('#f9e2af'))
        await expect(rows.nth(index)).toHaveCSS('color', css(NEAR_BLACK))
      }
      await turnOf(0)
      await expect(rows.nth(2)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      // G2 is Dead and has no turn.
      await dispatch(dm, { type: 'nextTurn' })
      await turnOf(2)
      await expect(rows.nth(0)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      if (shots) await player.screenshot({ path: `${shots}/strip-group-${count}-next.png` })

      // After the last member the card slides back and shows chips again.
      for (let i = 0; i < count && (await guard.getAttribute('aria-current')) !== 'step'; i++) await dispatch(dm, { type: 'nextTurn' })
      await expect(guard).toHaveAttribute('aria-current', 'step')
      await expect(group.locator('.member')).toHaveCount(0)
      await expect(group.locator('.chip')).toHaveCount(count)
    }))
}

test('the card taking its turn covers no other, the next one starts where it ends, and the cards slide as the turn changes', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await everyKind(dm, [60, 90, 60])
    const { player, card } = await sentStrip(app, dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    const names = await strip.getByRole('listitem').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')!))
    expect(names[0]).toBe('Ogre')

    for (const [edge, flipped] of [['bottom', false], ['bottom', true], ['left', false], ['right', true]] as const) {
      await dispatch(dm, { type: 'setDisplay', stripEdge: edge, stripFlipped: flipped })
      // The third in the order takes its turn, with cards on both sides of its own.
      for (let i = 0; i < 2; i++) await dispatch(dm, { type: 'nextTurn' })
      await expect(card(names[2])).toHaveAttribute('aria-current', 'step')
      await settled(player)
      const at = `${edge}${flipped ? ' flipped' : ''}`
      if (shots) await player.screenshot({ path: `${shots}/strip-raised-${at.replace(' ', '-')}.png` })
      const raised = await box(card(names[2]))
      const [along, size] = edge === 'bottom' ? (['x', 'width'] as const) : (['y', 'height'] as const)
      for (const name of names.filter((n) => n !== names[2])) {
        expect(apart(await box(card(name)), raised), `${name}, ${at}`).toBeGreaterThanOrEqual(-1)
        expect(apart(await box(card(name).locator('.name')), raised), `the name of ${name}, ${at}`).toBeGreaterThan(0)
      }
      expect(apart(await box(player.locator('.turn-order-strip .round')), raised), at).toBeGreaterThanOrEqual(-1)
      const next = await box(card(names[3]))
      const gap = Math.min(Math.abs(next[along] - raised[along] - raised[size]), Math.abs(raised[along] - next[along] - next[size]))
      expect(gap, at).toBeLessThan(1)
      for (let i = 0; i < 2; i++) await dispatch(dm, { type: 'previousTurn' })
      await expect(card('Ogre')).toHaveAttribute('aria-current', 'step')
    }

    // The next turn: the card before it slides back and makes room for the next one along the edge, which slides out.
    await settled(player)
    const slides = await strip.evaluateHandle((list) => {
      const seen: string[] = []
      list.addEventListener('transitionrun', (e) => seen.push(`${(e.target as HTMLElement).getAttribute('aria-label')} ${(e as TransitionEvent).propertyName}`))
      return seen
    })
    await dispatch(dm, { type: 'nextTurn' })
    await expect(card(names[1])).toHaveAttribute('aria-current', 'step')
    await expect.poll(() => slides.jsonValue()).toEqual(expect.arrayContaining([`${names[1]} top`, `${names[1]} left`, 'Ogre top']))
  }))

test('a waiting card writes one Condition and shows more as square icons with their turns left below its whole name; the card taking its turn writes them all', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await everyKind(dm, [60, 90, 60])
    const { player, card, combatantId } = await sentStrip(app, dm)
    const [goblin, guard, spy, ogre] = [await combatantId('Goblin'), await combatantId('Guard'), await combatantId('Spy'), await combatantId('Ogre')]
    await dispatch(dm, { type: 'updateToken', tokenId: await player.evaluate(() => window.__playerModel!.tokens.find((t) => t.label === 'Goblin')!.id), changes: { label: 'Hobgoblin' } })
    await dm.getByRole('button', { name: /^Send/ }).click()
    await dispatch(dm, { type: 'addCondition', combatantId: guard, condition: 'prone' })
    for (const combatantId of [goblin, ogre, spy]) {
      await dispatch(dm, { type: 'addCondition', combatantId, condition: 'restrained', ends: { combatantId, at: 'end', rounds: 2 } })
      await dispatch(dm, { type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
      await dispatch(dm, { type: 'addCondition', combatantId, condition: 'poisoned', ends: { combatantId, at: 'end', rounds: 10 } })
    }
    for (const condition of ['prone', 'blinded', 'charmed'] as const) await dispatch(dm, { type: 'addCondition', combatantId: spy, condition })
    const boss = card('Hobgoblin')
    await expect(boss).toBeVisible()
    await settled(player)
    if (shots) await player.screenshot({ path: `${shots}/strip-conditions.png` })

    // The whole name, inside its card and what the next one leaves of it.
    const name = boss.locator('.name')
    await expect(name).toHaveText('Hobgoblin')
    expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const [whole, written, next] = [await box(boss), await box(name), await box(card('Guard'))]
    const screenHeight = await player.evaluate(() => innerHeight)
    expect(written.x).toBeGreaterThan(whole.x)
    expect(written.x + written.width).toBeLessThanOrEqual(next.x)
    expect(written.y).toBeGreaterThan(whole.y)

    // Three square icons in a row below the health word, on the screen, each in the Token's look with its turns left.
    await expect(boss.locator('.line')).toHaveCount(0)
    const icons = boss.locator('.condition')
    expect(await icons.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))).toEqual(['Restrained, 2 turns left', 'Hexed', 'Poisoned, 10 turns left'])
    await expect(icons).toHaveText(['2', 'He', '10'])
    await expect(icons.nth(0).locator('svg path')).toHaveAttribute('d', builtInPath('restrained'))
    await expect(icons.nth(0).locator('.turns')).toHaveCSS('font-family', /^"?Space Mono/)
    const [em, health] = [await boss.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), await box(boss.locator('.health'))]
    let after = whole.x
    for (const icon of await icons.all()) {
      const b = await box(icon)
      expect(b.x).toBeGreaterThan(after)
      after = b.x + b.width
      expect(after).toBeLessThanOrEqual(next.x)
      expect(b.y).toBeGreaterThanOrEqual(health.y + health.height - 1)
      expect(b.y + b.height).toBeLessThanOrEqual(screenHeight)
      expect(b.height).toBeGreaterThan(em)
      await expect(icon).toHaveCSS('color', css(WHITE))
      await expect(icon).toHaveCSS('border-top-color', css(WHITE))
      const picture = await box(icon.locator('.icon'))
      expect(picture.width).toBeCloseTo(picture.height, 0)
      expect(picture.width).toBeGreaterThan(em * 0.8)
    }
    // The Theme's grounds, as on a Token: a Custom Condition without an image has its own.
    await expect(icons.nth(0)).toHaveCSS('background-color', css('#1e1e2e'))
    await expect(icons.nth(1)).toHaveCSS('background-color', css('#574a78'))

    // Many, smaller so that they all fit, below a health word too; one, written out.
    for (const condition of ['prone', 'blinded', 'charmed'] as const) await dispatch(dm, { type: 'addCondition', combatantId: goblin, condition })
    for (const [name, after] of [['Spy', 'Zombie'], ['Hobgoblin', 'Guard']]) {
      await expect(card(name).locator('.condition')).toHaveCount(6)
      const [whole, next] = [await box(card(name)), await box(card(after))]
      for (const icon of await card(name).locator('.condition').all()) {
        const b = await box(icon)
        expect(b.x, name).toBeGreaterThan(whole.x)
        expect(b.x + b.width, name).toBeLessThanOrEqual(next.x)
        expect(b.y + b.height, name).toBeLessThanOrEqual(screenHeight)
      }
    }
    await expect(card('Guard').locator('.condition')).toHaveCount(0)
    await expect(card('Guard').locator('.line')).toHaveText('Prone')

    // Its turn: every Condition written out inside the card, and a larger name.
    await expect(card('Ogre').locator('.condition')).toHaveCount(0)
    await expect(card('Ogre').locator('.line')).toHaveText(['Restrained · 2', 'He Hexed', 'Poisoned · 10'])
    const size = (name: string) => card(name).locator('.name').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    expect(await size('Ogre')).toBeGreaterThan((await size('Hobgoblin')) * 1.2)
    const [ogreCard, last] = [await box(card('Ogre')), await box(card('Ogre').locator('.line').last())]
    expect(last.y + last.height).toBeLessThan(ogreCard.y + ogreCard.height)

    // However many there are.
    for (const condition of ['prone', 'blinded', 'charmed', 'deafened', 'frightened', 'grappled', 'incapacitated'] as const) await dispatch(dm, { type: 'addCondition', combatantId: ogre, condition })
    await expect(card('Ogre').locator('.line')).toHaveCount(10)
    const tenth = await box(card('Ogre').locator('.line').last())
    if (shots) await player.screenshot({ path: `${shots}/strip-conditions-ten.png` })
    expect(tenth.y + tenth.height).toBeLessThan(ogreCard.y + ogreCard.height)
  }))

test('with nothing else to show, the name on the card taking its turn is larger and in the middle, and a long one goes on to more lines', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await everyKind(dm, [60, 90, 60])
    const { player, card, combatantId } = await sentStrip(app, dm)
    const size = (name: string) => card(name).locator('.name').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    const turnTo = async (name: string) => {
      const now = () => player.locator('.turn-order-strip [aria-current="step"]').getAttribute('aria-label')
      for (let turn = await now(); turn !== name; turn = await now()) {
        await dispatch(dm, { type: 'nextTurn' })
        await expect.poll(now).not.toBe(turn)
      }
      await settled(player)
    }
    const withHealth = await size('Ogre')
    await turnTo('Aria')
    if (shots) await player.screenshot({ path: `${shots}/strip-alone.png` })
    expect(await size('Aria')).toBeGreaterThan(withHealth * 1.2)
    const middle = async (name: string) => {
      const [whole, written] = [await box(card(name)), await box(card(name).locator('.name'))]
      expect(written.x + written.width / 2).toBeCloseTo(whole.x + whole.width / 2, -1)
      expect(written.y + written.height / 2).toBeCloseTo(whole.y + whole.height / 2, -1)
      expect(written.x).toBeGreaterThan(whole.x)
      expect(written.x + written.width).toBeLessThan(whole.x + whole.width)
    }
    await middle('Aria')

    // A Condition below it: smaller, and back at the start of the card.
    const aria = await combatantId('Aria')
    await dispatch(dm, { type: 'addCondition', combatantId: aria, condition: 'prone' })
    await expect(card('Aria').locator('.line')).toHaveText('Prone')
    expect(await size('Aria')).toBeCloseTo(withHealth, 1)
    const [whole, written] = [await box(card('Aria')), await box(card('Aria').locator('.name'))]
    expect(written.x - whole.x).toBeLessThan(withHealth)

    // The whole of a long name, on the Ogre's card with its health below it.
    const ogre = await player.evaluate(() => window.__playerModel!.tokens.find((t) => t.label === 'Ogre')!.id)
    await dispatch(dm, { type: 'updateToken', tokenId: ogre, changes: { label: 'Ogre Battering Ram' } })
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect(card('Ogre Battering Ram')).toBeVisible()
    await turnTo('Ogre Battering Ram')
    if (shots) await player.screenshot({ path: `${shots}/strip-long-name.png` })
    const long = card('Ogre Battering Ram').locator('.name')
    expect(await long.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1)).toBe(true)
    expect((await box(long)).height).toBeGreaterThan(withHealth * 2)
    expect((await box(card('Ogre Battering Ram').locator('.health'))).y).toBeGreaterThanOrEqual((await box(long)).y + (await box(long)).height)
  }))

test('a name on the card taking its turn is never broken in the middle of a word, also beside ◎', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await everyKind(dm, [60, 90, 60])
    const { player, card, combatantId } = await sentStrip(app, dm)
    const ogreId = await combatantId('Ogre')
    const ogre = await player.evaluate(() => window.__playerModel!.tokens.find((t) => t.label === 'Ogre')!.id)
    const wholeWords = async (name: string) => {
      await expect(card(name)).toHaveAttribute('aria-current', 'step')
      await settled(player)
      if (shots) await player.screenshot({ path: `${shots}/strip-name-${name.split(' ')[0].toLowerCase()}.png` })
      const broken = await card(name).locator('.name').evaluate((el) => {
        const text = el.firstChild as Text
        return [...text.data.matchAll(/\S+/g)].filter(({ 0: word, index }) => {
          const range = document.createRange()
          range.setStart(text, index)
          range.setEnd(text, index + word.length)
          return new Set([...range.getClientRects()].map((r) => Math.round(r.y))).size > 1
        }).map(([word]) => word)
      })
      expect(broken).toEqual([])
      expect(await card(name).locator('.name').evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
    }
    for (const [label, concentrating] of [['Shaman'], ['Mammoth'], ['WARG'], ['Shaman', true], ['Mammoth', true], ['Elowen Nightbreeze', true]] as [string, true?][]) {
      if (concentrating) await dispatch(dm, { type: 'setConcentration', combatantId: ogreId })
      await dispatch(dm, { type: 'updateToken', tokenId: ogre, changes: { label } })
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(card(label)).toBeVisible()
      await expect(card(label).getByRole('img', { name: 'Concentrating' })).toHaveCount(concentrating ? 1 : 0)
      await wholeWords(label)
      // Without its Health Description only the name is on the card, and largest.
      await dispatch(dm, { type: 'setHealthHidden', tokenId: ogre, hidden: true })
      await expect(card(label).locator('.health-part')).toHaveCount(0)
      await wholeWords(label)
      await dispatch(dm, { type: 'setHealthHidden', tokenId: ogre, hidden: false })
    }
  }))

test('Concentrating is a white-edged blue disc with ◎ after the name, on every colour of card', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await everyKind(dm, [60, 90, 60])
    const { player, card, combatantId } = await sentStrip(app, dm)
    const names = ['Ogre', 'Aria', 'Tom', 'Nox', 'Guard', 'Spy']
    for (const name of names) await dispatch(dm, { type: 'setConcentration', combatantId: await combatantId(name) })
    await expect(card('Spy').getByRole('img', { name: 'Concentrating' })).toBeVisible()
    await settled(player)
    if (shots) await player.screenshot({ path: `${shots}/strip-concentrating.png` })
    for (const name of names) {
      const disc = card(name).getByRole('img', { name: 'Concentrating' })
      await expect(disc).toHaveText('◎')
      await expect(disc).toHaveCSS('background-color', css('#24489a'))
      await expect(disc).toHaveCSS('color', css(WHITE))
      await expect(disc).toHaveCSS('border-top-color', css(WHITE))
      await expect(disc).toHaveCSS('border-top-left-radius', '50%')
      const [d, n, c] = [await box(disc), await box(card(name).locator('.name')), await box(card(name))]
      expect(d.width).toBeCloseTo(d.height, 0)
      expect(d.height).toBeGreaterThan(n.height * 0.7)
      expect(d.x).toBeGreaterThanOrEqual(n.x + n.width)
      expect(d.x + d.width).toBeLessThan(c.x + c.width)
    }

  }))

test('a card glows around itself for 1.4 s, green as its health gets better and red as it gets worse', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tokens = await everyKind(dm, [60, 90, 60])
    const { player, card } = await sentStrip(app, dm)
    await settled(player)
    // Bloodied at 8 of 20: healed to 13 it is Hurt, and hurt back to 8 Bloodied again.
    for (const [delta, flash, colour] of [[5, 'flash-better', '#34c759'], [-5, 'flash-worse', '#ff3b30']] as const) {
      await dispatch(dm, { type: 'changeHp', tokenId: tokens.Ogre, delta })
      await expect(card('Ogre')).toHaveClass(new RegExp(flash))
      // Held at its brightest, for as long as it takes to look at it.
      const look = await card('Ogre').evaluate((el) => {
        const glow = el.getAnimations().find((a) => a instanceof CSSAnimation)!
        glow.pause()
        glow.currentTime = 500
        return { ms: glow.effect!.getTiming().duration, shadow: getComputedStyle(el).boxShadow }
      })
      expect(look.ms).toBe(1400)
      expect(look.shadow).toContain(css(colour))
      expect(look.shadow).not.toContain('inset')
      if (shots) await player.screenshot({ path: `${shots}/strip-${flash}.png` })
      // On the Map around the card: to its right and above it.
      const b = await box(card('Ogre'))
      const seen = await pixelsAt(player, dm, [{ x: b.x + b.width + 3, y: b.y + b.height * 0.2 }, { x: b.x + b.width * 0.2, y: b.y - 4 }])
      const [strong, weak] = flash === 'flash-worse' ? [0, 1] : [1, 0]
      for (const p of seen) expect(p[strong] - p[weak], hex(p)).toBeGreaterThan(70)
      await card('Ogre').evaluate((el) => el.getAnimations().forEach((a) => a.play()))
      await expect(card('Ogre')).not.toHaveClass(new RegExp(flash))
    }
  }))

test('a waiting card’s glow goes all around what shows of it, over the next card’s edge but not its name, also flipped and turned', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tokens = await everyKind(dm, [60, 90, 60])
    const { player, card, combatantId } = await sentStrip(app, dm)
    // One less, so that at Strip size 2 the others are still upright.
    await dispatch(dm, { type: 'removeCombatant', combatantId: await combatantId('Zombie') })
    for (const [flipped, delta, stripSize] of [[false, 6, 2], [true, 5, 2], [false, 6, 3], [true, -16, 3]] as const) {
      const turned = stripSize === 3
      await dispatch(dm, { type: 'setDisplay', stripFlipped: flipped, stripSize })
      await expect.poll(async () => (await box(card('Goblin'))).x > (await box(card('Guard'))).x).toBe(flipped)
      expect(await runs(card('Goblin').locator('.name'))).toBe(turned ? (flipped ? 'down' : 'up') : flipped ? 'left' : 'right')
      await settled(player)
      const [text, guard] = [await box(card('Goblin').locator('.name')), await box(card('Guard'))]
      // The Goblin gets better, so its glow is green, over the red of the cards at both sides.
      if (delta < 0) {
        await dispatch(dm, { type: 'changeHp', tokenId: tokens.Goblin, delta })
        await expect(card('Goblin')).toHaveClass(/flash-worse/)
      }
      await dispatch(dm, { type: 'changeHp', tokenId: tokens.Goblin, delta: Math.abs(delta) })
      await expect(card('Goblin')).toHaveClass(/flash-better/)
      await card('Goblin').evaluate((el) => {
        const glow = el.getAnimations().find((a) => a instanceof CSSAnimation)!
        glow.pause()
        glow.currentTime = 500
      })
      if (shots) await player.screenshot({ path: `${shots}/strip-flash-waiting${turned ? '-turned' : ''}${flipped ? '-flipped' : ''}.png` })
      const b = await box(card('Goblin'))
      const y = turned ? b.y + b.height * 0.3 : text.y + text.height / 2
      const seen = await pixelsAt(player, dm, [{ x: b.x - 4, y }, { x: b.x + b.width + 4, y }, { x: b.x + b.width / 2, y: b.y - 4 }])
      for (const p of seen) expect(p[1] - p[0], seen.map(hex).join()).toBeGreaterThan(70)
      // It ends where the next card starts to show, clear of that card's name; its own name stays where it was.
      const next = await box(card('Guard').locator('.name'))
      const em = await card('Goblin').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      if (flipped) expect(b.x).toBeCloseTo(guard.x + guard.width, 0)
      else expect(b.x + b.width).toBeCloseTo(guard.x, 0)
      if (turned) {
        // A turned card's name starts closer to its edge: there the glow has faded before the middle of the letters.
        const [ground] = await pixelsAt(player, dm, [{ x: next.x + next.width / 2, y: flipped ? b.y + b.height * 0.7 : b.y + em }])
        expect(is(ground, SIDE.npc, 30), hex(ground)).toBe(true)
      } else expect(apart(b, next)).toBeGreaterThan(em * 0.4)
      expect((await box(card('Goblin').locator('.name'))).x).toBeCloseTo(text.x, 0)
      await card('Goblin').evaluate((el) => el.getAnimations().forEach((a) => a.play()))
      await expect(card('Goblin')).not.toHaveClass(/flash-better/)
    }
  }))

/**
 * Six cards: the Ogre taking its turn, Aria, a Group of four Goblins, a Shaman, a Bandit Captain with a long name and three
 * Conditions, and Tom with one, everything Sent. `crowd` adds PCs after them live, `thin` takes those out again.
 */
async function growingFight(app: ElectronApplication, dm: Page) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await dm.evaluate(async (bytes) => {
    const run = async (command: Parameters<typeof window.dndSplitter.dispatch>[0]) => {
      const r = await window.dndSplitter.dispatch(command)
      if (!r.ok) throw new Error(`${command.type}: ${r.error}`)
      return r.result.createdId!
    }
    const stats = { id: 'goblin', name: 'Goblin', size: 'medium', ac: 12, hp: 20, speed: '30 ft.', abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } } as const
    await run({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
    await run({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    const area = await run({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
    await run({ type: 'setRevealed', areaIds: [area], revealed: true })
    await run({ type: 'fitTableViewRectToMap' })
    await run({ type: 'setDisplay', stripEdge: 'bottom', stripSize: 2 })
    const token = async (label: string, i: number) => {
      const id = await run({ type: 'addToken', statBlock: stats, at: { x: 35 + 70 * i, y: 35 } })
      await run({ type: 'updateToken', tokenId: id, changes: { label } })
      return id
    }
    const [ogre, shaman, captain] = [await token('Ogre', 0), await token('Shaman', 1), await token('Bandit Captain of the Marsh', 2)]
    const goblins: string[] = []
    for (let i = 1; i <= 4; i++) goblins.push(await token(`G${i}`, 2 + i))
    const [aria, tom] = [await run({ type: 'addPc', name: 'Aria' }), await run({ type: 'addPc', name: 'Tom' })]
    await run({ type: 'startCombat', groups: [{ tokenIds: goblins, initiative: 25 }], initiatives: { [ogre]: 30, [aria]: 28, [shaman]: 22, [captain]: 20, [tom]: 18 } })
    for (const [tokenId, delta] of [[shaman, -17], [captain, -4], [goblins[1], -4], [goblins[3], -20]] as const) await run({ type: 'changeHp', tokenId, delta })
  }, [...solidPng(700, 700, [217, 206, 176])])
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  const strip = player.getByRole('list', { name: 'Turn Order Strip' })
  const cards = strip.getByRole('listitem')
  await expect(cards).toHaveCount(6)
  const card = (name: string) => strip.getByRole('listitem', { name, exact: true })
  const combatantId = (name: string) => player.evaluate((name) => window.__playerModel!.combat!.combatants.find((c) => c.name === name)!.id, name)
  const [captain, tom, goblin] = [await combatantId('Bandit Captain of the Marsh'), await combatantId('Tom'), await combatantId('G1')]
  await dispatch(dm, { type: 'addCondition', combatantId: tom, condition: 'restrained', ends: { combatantId: tom, at: 'end', rounds: 2 } })
  await dispatch(dm, { type: 'addCondition', combatantId: captain, condition: 'poisoned', ends: { combatantId: captain, at: 'end', rounds: 10 } })
  await dispatch(dm, { type: 'addCondition', combatantId: captain, condition: 'prone' })
  await dispatch(dm, { type: 'addCondition', combatantId: captain, custom: { name: 'Hexed' } })
  await dispatch(dm, { type: 'setConcentration', combatantId: goblin })
  await expect(card('Goblins').getByRole('img', { name: 'Concentrating' })).toBeVisible()
  let added = 0
  const crowd = async (count: number) => {
    for (; added < count; added++) await dispatch(dm, { type: 'addPc', name: `Hero ${String.fromCharCode(65 + added)}`, initiative: 15 - added })
    await expect(cards).toHaveCount(6 + added)
  }
  const thin = async () => {
    for (; added > 0; added--) await dispatch(dm, { type: 'removeCombatant', combatantId: await combatantId(`Hero ${String.fromCharCode(64 + added)}`) })
    await expect(cards).toHaveCount(6)
  }
  return { player, strip, cards, card, crowd, thin }
}

/** Which way the text of `written` runs on the screen, from its first letter to its last. */
const runs = (written: Locator): Promise<'right' | 'left' | 'up' | 'down'> =>
  written.evaluate((el) => {
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!
    const middle = (at: number) => {
      const range = document.createRange()
      range.setStart(text, at)
      range.setEnd(text, at + 1)
      const r = range.getBoundingClientRect()
      return [r.x + r.width / 2, r.y + r.height / 2]
    }
    const [from, to] = [middle(0), middle(2)]
    const [x, y] = [to[0] - from[0], to[1] - from[1]]
    return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up'
  })

/** The edges a Strip is looked at on: which way its text runs on an upright card, and on a turned one, away from that edge. */
const FACINGS = [
  { edge: 'bottom', flipped: false, upright: 'right', turned: 'up' },
  { edge: 'bottom', flipped: true, upright: 'left', turned: 'down' },
  { edge: 'left', flipped: false, upright: 'down', turned: 'right' },
  { edge: 'right', flipped: true, upright: 'down', turned: 'right' },
] as const

/** What of `b` is inside the Table Display's part of the window. */
const onScreen = (player: Page, b: Box): Promise<Box> =>
  player.evaluate((b) => {
    const { widthPx, heightPx } = window.__playerModel!.display
    const fit = Math.min(innerWidth / widthPx, innerHeight / heightPx)
    const [left, top] = [(innerWidth - widthPx * fit) / 2, (innerHeight - heightPx * fit) / 2]
    const [x, y] = [Math.max(b.x, left), Math.max(b.y, top)]
    return { x, y, width: Math.min(b.x + b.width, innerWidth - left) - x, height: Math.min(b.y + b.height, innerHeight - top) - y }
  }, b)

for (const { edge, flipped, upright, turned } of FACINGS) {
  const at = `${edge}${flipped ? '-flipped' : ''}`
  test(`a small fight stays upright; as Combatants join, every waiting card turns its text and none covers another, and they turn back as they leave (${at})`, () =>
    withApp(async (app, dm) => {
      const { player, strip, cards, card, crowd, thin } = await growingFight(app, dm)
      const vertical = edge !== 'bottom'
      // A short edge holds fewer cards: at Strip size 1 it is as crowded as a long one is at 2.
      await dispatch(dm, { type: 'setDisplay', stripEdge: edge, stripFlipped: flipped, stripSize: vertical ? 1 : 2 })
      await settled(player)
      const names = async () => cards.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')!))
      const [along, across] = vertical ? (['height', 'width'] as const) : (['width', 'height'] as const)
      const whole = await box(card('Ogre'))
      /** How far a card stands out from the edge, as a share of its depth of 1.5 in. */
      const out = async (name: string) => (await onScreen(player, await box(card(name))))[across] / whole[across]

      const isUpright = async () => {
        await settled(player)
        for (const name of await names()) {
          expect(await runs(card(name).locator('.name').first()), name).toBe(upright)
          if (name !== 'Ogre') expect(await out(name), name).toBeCloseTo(0.5, 1)
        }
        await expect(card('Tom').locator('.line')).toHaveText('Restrained · 2')
        // The first waiting card lies over the end of the Round card, not over its text.
        await dispatch(dm, { type: 'nextTurn' })
        await expect(card('Aria')).toHaveAttribute('aria-current', 'step')
        await settled(player)
        if (shots) await player.screenshot({ path: `${shots}/strip-round-${at}.png` })
        const round = player.locator('.turn-order-strip .round')
        const word = await round.locator('.face').evaluate((el) => {
          const range = document.createRange()
          range.selectNodeContents(el.firstChild!)
          const { x, y, width, height } = range.getBoundingClientRect()
          return { x, y, width, height }
        })
        expect(apart(await box(round), await box(card('Ogre')))).toBeLessThan(0)
        expect(apart(word, await box(card('Ogre')))).toBeGreaterThan(0)
        await dispatch(dm, { type: 'previousTurn' })
        await expect(card('Ogre')).toHaveAttribute('aria-current', 'step')
        await settled(player)
      }
      await isUpright()
      if (shots) await player.screenshot({ path: `${shots}/strip-turned-${at}-before.png` })

      const slides = await strip.evaluateHandle((list) => {
        const seen: string[] = []
        list.addEventListener('transitionrun', (e) => seen.push(`${(e.target as HTMLElement).getAttribute('aria-label')} ${(e as TransitionEvent).propertyName}`))
        return seen
      })
      await crowd(5)
      await expect.poll(() => slides.jsonValue()).toEqual(expect.arrayContaining(['Shaman top', 'Shaman left', 'Tom top', 'Tom left']))
      await settled(player)
      if (shots) await player.screenshot({ path: `${shots}/strip-turned-${at}.png` })

      const waiting = (await names()).filter((n) => n !== 'Ogre')
      const boxes = new Map<string, Box>()
      for (const name of [...waiting, 'Ogre']) boxes.set(name, await box(card(name)))
      for (const name of waiting) {
        expect(await runs(card(name).locator('.name').first()), name).toBe(turned)
        // 1.15 of 1.5 in, instead of 0.75.
        expect(await out(name), name).toBeCloseTo(1.15 / 1.5, 1)
        expect(await out(name), name).toBeGreaterThan(0.72)
        for (const [other, b] of boxes) if (other !== name) expect(apart(boxes.get(name)!, b), `${name} and ${other}`).toBeGreaterThan(-0.5)
        expect(boxes.get(name)![along], name).toBeCloseTo(boxes.get(waiting[0])![along], 0)
        // All that is written is on what shows of its card.
        const seen = await onScreen(player, boxes.get(name)!)
        for (const part of await card(name).locator('.name, .health, .condition, .chip, .health-part').all()) expect(within(await box(part), seen), `${name}: ${await part.getAttribute('class')}`).toBe(true)
      }
      // The card taking its turn is upright, whole and as wide as before; the Round card is as it was.
      expect(await runs(card('Ogre').locator('.name'))).toBe(upright)
      expect(boxes.get('Ogre')![along]).toBeCloseTo(whole[along], 0)
      expect(await out('Ogre')).toBeCloseTo(1, 1)
      expect(await runs(player.locator('.turn-order-strip .round .face'))).toBe(upright)

      // Beside one another, in the way the hand runs: the name, the health word on its colour, and the icons.
      const captain = card('Bandit Captain of the Marsh')
      await expect(captain.locator('.health-part')).toHaveCSS('background-color', css(HEALTH.Hurt))
      const name = captain.locator('.name')
      await expect(name).toHaveCSS('text-overflow', 'ellipsis')
      expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
      const icons = captain.locator('.condition')
      await expect(icons).toHaveCount(3)
      await expect(captain.locator('.line')).toHaveCount(0)
      const middle = (b: Box) => (vertical ? b.y + b.height / 2 : b.x + b.width / 2) * (upright === 'left' ? -1 : 1)
      const [title, word, icon] = [await box(name), await box(captain.locator('.health')), await box(icons.first())]
      expect(middle(title)).toBeLessThan(middle(word))
      expect(middle(word)).toBeLessThan(middle(icon))
      const parts = [title, word, ...(await Promise.all((await icons.all()).map(box)))]
      parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => expect(apart(a, b)).toBeGreaterThan(-1)))
      const em = await captain.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      expect(icon[along]).toBeGreaterThan(em * 0.9)
      // The icons' dark edge stays clear of the "g"s of "Looking Rough".
      expect(apart(word, icon)).toBeGreaterThan(em * 0.08)
      // One Condition is an icon too.
      await expect(card('Tom').locator('.condition')).toHaveAttribute('aria-label', 'Restrained, 2 turns left')
      await expect(card('Tom').locator('.line')).toHaveCount(0)
      expect(await card('Shaman').locator('.health').evaluate((el) => el.scrollWidth <= el.parentElement!.clientWidth)).toBe(true)

      // The Group's chips in their health colours, none over another or over its name.
      const chips = card('Goblins').locator('.chip')
      await expect(chips.locator('.label')).toHaveText(['1', '2', '3', '4'])
      for (const [i, fill] of [HEALTH.Healthy, HEALTH.Hurt, HEALTH.Healthy, HEALTH.Dead].entries()) await expect(chips.nth(i)).toHaveCSS('background-color', css(fill))
      const chipBoxes = [await box(card('Goblins').locator('.name')), ...(await Promise.all((await chips.all()).map(box)))]
      chipBoxes.forEach((a, i) => chipBoxes.slice(i + 1).forEach((b) => expect(apart(a, b)).toBeGreaterThan(-0.5)))
      expect(chipBoxes[1][along]).toBeGreaterThan(em)

      // The next turn: the Ogre's card turns, and Aria's comes out upright, with the same cards in the same order.
      await dispatch(dm, { type: 'nextTurn' })
      await expect(card('Aria')).toHaveAttribute('aria-current', 'step')
      await settled(player)
      expect(await runs(card('Aria').locator('.name'))).toBe(upright)
      expect(await runs(card('Ogre').locator('.name'))).toBe(turned)
      if (shots) await player.screenshot({ path: `${shots}/strip-turned-${at}-next.png` })
      await dispatch(dm, { type: 'previousTurn' })
      await expect(card('Ogre')).toHaveAttribute('aria-current', 'step')

      await thin()
      await isUpright()
    }))
}

test('on a fuller Strip the health word goes and its colour stays, and on the fullest the cards furthest from the turn pile up', () =>
  withApp(async (app, dm) => {
    const { player, cards, card, crowd } = await growingFight(app, dm)
    await crowd(10)
    await settled(player)
    if (shots) await player.screenshot({ path: `${shots}/strip-turned-colours.png` })
    await expect(cards.locator('.health')).toHaveCount(1)
    await expect(card('Ogre').locator('.health')).toHaveText('Healthy')
    const fills = [['Shaman', HEALTH['Looking Rough']], ['Bandit Captain of the Marsh', HEALTH.Hurt]] as const
    const inside = async (name: string) => {
      const seen = await onScreen(player, await box(card(name)))
      for (const part of await card(name).locator('.name, .condition, .chip').all()) expect(within(await box(part), seen), `${name}: ${await part.getAttribute('class')}`).toBe(true)
    }
    for (const [name, fill] of fills) {
      const part = card(name).locator('.health-part')
      await expect(part).toHaveCSS('background-color', css(fill))
      const [b, em] = [await box(part), await card(name).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))]
      expect(b.width).toBeGreaterThan(em * 0.7)
      expect(b.height).toBeGreaterThan(em * 6)
      expect(apart(b, await box(card(name).locator('.name')))).toBeGreaterThan(-1)
    }
    const boxes = await Promise.all((await cards.all()).map(box))
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(apart(a, b)).toBeGreaterThan(-0.5)))
    for (const name of ['Bandit Captain of the Marsh', 'Tom', 'Goblins']) await inside(name)

    // At Strip size 3 the same cards no longer get 0.4 in each: the last ones lie on one another at the end of the edge.
    await dispatch(dm, { type: 'setDisplay', stripSize: 3 })
    await expect.poll(async () => (await box(cards.nth(15))).x - (await box(cards.nth(14))).x).toBeCloseTo(0, 0)
    await settled(player)
    if (shots) await player.screenshot({ path: `${shots}/strip-turned-pile.png` })
    const piled = await Promise.all((await cards.all()).map(box))
    const last = piled.findIndex((b) => Math.abs(b.x - piled[15].x) < 1)
    expect(last).toBeGreaterThan(3)
    for (let i = 1; i <= last; i++) expect(apart(piled[i], piled[i - 1])).toBeGreaterThan(-0.5)
    // On top of the pile lies the one that is next in the order.
    const z = await cards.evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).zIndex)))
    expect(Math.max(...z.slice(last))).toBe(z[last])
    for (const name of ['Bandit Captain of the Marsh', 'Goblins']) await inside(name)
  }))

const box = async (l: Locator) => (await l.boundingBox())!

/** A built-in Condition Icon's path, read from the art the app ships (ADR-0032). */
const builtInPath = (condition: string) =>
  readFileSync(join(__dirname, '../src/renderer/src/assets/condition-icons', `${condition}.svg`), 'utf8').match(/<path[^>]* d="([^"]+)"/)![1]

test('a Strip card reads each Condition as "icon Name · N", with the bare Condition Icon and no timing (ADR-0032)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 1)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip.getByRole('listitem')).toHaveCount(1)
    // Goblin 1, the only Combatant.
    const goblin = await player.evaluate(() => window.__playerModel!.combat!.combatants[0].id)
    await dm.evaluate(async (combatantId) => {
      await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, condition: 'restrained', ends: { combatantId, at: 'end', rounds: 2 } })
      await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
    }, goblin)

    const lines = strip.getByRole('listitem').first().locator('.line')
    await expect(lines).toHaveText(['Restrained · 2', 'He Hexed'])
    // Restrained: its built-in icon, bare, in the card's text colour and at about the height of the text.
    const restrained = lines.nth(0).locator('.icon')
    await expect(restrained.locator('svg path')).toHaveAttribute('d', builtInPath('restrained'))
    const look = await restrained.evaluate((el) => {
      const icon = getComputedStyle(el)
      const line = getComputedStyle(el.parentElement!)
      return { colour: icon.color, lineColour: line.color, fill: el.querySelector('svg')!.getAttribute('fill'), height: el.getBoundingClientRect().height, font: parseFloat(line.fontSize), background: icon.backgroundColor, border: icon.borderTopWidth }
    })
    expect(look.fill).toBe('currentColor')
    expect(look.colour).toBe(look.lineColour)
    expect(look.height / look.font).toBeCloseTo(1.2, 1)
    expect(look.background).toBe('rgba(0, 0, 0, 0)')
    expect(look.border).toBe('0px')
    // Hexed, a Custom Condition with no image: its two letters, underlined, and its name neither in italics nor marked ✦.
    await expect(lines.nth(1).locator('.letters')).toHaveText('He')
    await expect(lines.nth(1).locator('.letters')).toHaveCSS('border-bottom-style', 'solid')
    await expect(lines.nth(1).getByText('Hexed', { exact: true })).toHaveCSS('font-style', 'normal')
    await expect(strip.getByText('✦')).toHaveCount(0)
  }))

test('the Turn Order Strip shows Combat live on the edge the DM picks, and stays there when the Table View rectangle turns', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 3)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()

    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip).toHaveCount(0)
    await startCombat(dm)
    // Live: no Send needed.
    await expect(strip.getByRole('listitem')).toHaveCount(3)
    await expect(player.getByText('Round 1')).toBeVisible()
    // Order only: never an initiative number on a card.
    await expect(strip.getByRole('listitem').first()).toHaveText(/^G\d+Healthy$/)
    // 5e conditions show as a line each, live; free-text tags stay with the DM.
    const firstId = await player.evaluate(() => window.__playerModel!.combat!.combatants[0].id)
    await dm.evaluate(async (combatantId) => {
      await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, condition: 'poisoned' })
      await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, tag: 'Hexed' })
    }, firstId)
    await expect(strip.getByRole('listitem').first().locator('.line')).toHaveText(['Poisoned'])
    await expect(strip.getByText('Hexed')).toHaveCount(0)
    // A Custom Condition (ADR-0025): players see its name, never its description.
    const blessed = await dm.evaluate(async (combatantId) => {
      const r = await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Blessed', description: '+1d4' } })
      return r.ok ? r.result.createdId! : null
    }, firstId)
    await expect(strip.getByRole('listitem').first().getByText('Blessed', { exact: true })).toBeVisible()
    await expect(strip.getByText('+1d4')).toHaveCount(0)
    await dm.evaluate((conditionId) => window.dndSplitter.dispatch({ type: 'removeCondition', conditionId: conditionId! }), blessed)
    await expect(strip.getByText('Blessed')).toHaveCount(0)

    // Default: the left (short) edge of a landscape Table Display, reading upright for players on that side.
    const onLeft = await box(strip)
    const screen = await player.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    expect(onLeft.x).toBeLessThan(screen.width / 4)
    expect(onLeft.height).toBeGreaterThan(onLeft.width)

    // Rotating the Table View rectangle leaves it on the same edge.
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'rotateTableViewRect', rotation: 90 }))
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tableViewRect.rotation)).toBe(90)
    expect(await box(strip)).toEqual(onLeft)

    // The DM picks another edge in the Table View settings.
    const settings = await tableViewSettings(dm)
    await settings.getByRole('group', { name: 'Turn Order Strip edge' }).getByRole('button', { name: 'Bottom' }).click()
    await expect.poll(async () => (await box(strip)).y).toBeGreaterThan(screen.height / 2)
    const onBottom = await box(strip)
    expect(onBottom.width).toBeGreaterThan(onBottom.height)
    await dm.keyboard.press('Escape')

    // Next turn, then Undo: the strip follows at once.
    const activeCard = strip.locator('[aria-current="step"]')
    const first = await activeCard.getAttribute('aria-label')
    // Mark the card elements, to see that the turn moves the same ones (so the active card slides) rather than new ones.
    await strip.getByRole('listitem').evaluateAll((els) => els.forEach((el) => ((el as HTMLElement).dataset.marked = el.getAttribute('aria-label')!)))
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('n')
    await expect(activeCard).not.toHaveAttribute('aria-label', first!)
    const marks = await strip.getByRole('listitem').evaluateAll((els) => els.map((el) => [(el as HTMLElement).dataset.marked, el.getAttribute('aria-label')]))
    expect(marks.every(([mark, label]) => mark === label)).toBe(true)
    // The newly active card slides out rather than jumping.
    expect(await activeCard.evaluate((el) => getComputedStyle(el).transitionProperty)).toContain('top')
    expect(await strip.getByRole('listitem', { name: first! }).getAttribute('aria-current')).toBeNull()
    await dm.keyboard.press('Control+z')
    await expect(activeCard).toHaveAttribute('aria-label', first!)
  }))

test('a Group has one card with a row per member on its turn, and a card once shown stays when its Token goes under Fog', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const areaId = await arenaWithGoblins(dm, 3)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip.getByRole('listitem')).toHaveCount(3)

    // Group the first two in the turn order: one card.
    const combat = () => player.evaluate(() => window.__playerModel!.combat!)
    const ids = (await combat()).combatants.map((c) => c.id)
    await dm.evaluate((combatantIds) => window.dndSplitter.dispatch({ type: 'groupCombatants', combatantIds }), ids.slice(0, 2))
    await expect(strip.getByRole('listitem')).toHaveCount(2)
    const group = strip.getByRole('listitem', { name: 'Goblins' })

    // The member taking its turn has its row highlighted, and the Group's card slides out.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    while (!(await combat()).combatants.find((c) => c.active)?.groupId) await dm.keyboard.press('n')
    const active = (await combat()).combatants.find((c) => c.active)!
    await expect(group).toHaveAttribute('aria-current', 'step')
    await expect(group.locator('.member')).toHaveText([/^\dHealthy$/, /^\dHealthy$/])
    await expect(group.locator('.member.active')).toHaveAttribute('data-combatant-id', active.id)

    // A Dead member stays, crossed out.
    const member = (await combat()).combatants.find((c) => c.id === ids[1])!
    const tokenId = await player.evaluate((label) => window.__playerModel!.tokens.find((t) => t.label === label)!.id, member.name)
    await dm.evaluate((tokenId) => window.dndSplitter.dispatch({ type: 'changeHp', tokenId, delta: -20 }), tokenId)
    await expect(group.locator('.member.dead')).toHaveText(`${member.name.replace(/\D/g, '')}Dead`)

    // Fog everything and Send: no Tokens on the Map, but the cards stay.
    await dm.evaluate((areaId) => window.dndSplitter.dispatch({ type: 'setRevealed', areaIds: [areaId], revealed: false }), areaId)
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel!.tokens.length)).toBe(0)
    await expect(strip.getByRole('listitem')).toHaveCount(2)
  }))

test('with 22 Combatants, the whole hand stays on the edge in turn order: narrow turned cards that stand 1.15 in out, and the active card slid out in full between them', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 22)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)

    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    const cards = strip.getByRole('listitem')
    await expect(cards).toHaveCount(22)
    // Move the turn into the middle of the order.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    for (let i = 0; i < 8; i++) await dm.keyboard.press('n')
    await expect(cards.nth(8)).toHaveAttribute('aria-current', 'step')

    // The cards slide to their new places; measure them once they are there.
    await settled(player)
    if (process.env.STRIP_SCREENSHOT) await player.screenshot({ path: process.env.STRIP_SCREENSHOT })
    const screen = await player.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    const boxes = await Promise.all((await cards.all()).map(box))
    // Windowed, the Table Display is centred in the window, so its left edge is the window's only when their shapes
    // match (a Windows title bar takes some of the height). What is past that edge is cut off.
    const edge = await player.evaluate(() => {
      const { widthPx, heightPx } = window.__playerModel!.display
      return (innerWidth - widthPx * Math.min(innerWidth / widthPx, innerHeight / heightPx)) / 2
    })
    await expect(player.locator('.turn-order-strip')).toHaveCSS('clip-path', /^inset\(-[\d.]+px 0px 0px\)$/)
    expect((await box(player.locator('.turn-order-strip'))).x).toBeCloseTo(edge, 0)
    // On the left edge a card's depth runs across the screen, its width along the edge. The active card is a whole one,
    // 1.25 by 1.5 in; the others share what it leaves.
    const { width: depth, height: width } = boxes[8]
    expect(width / depth).toBeCloseTo(1.25 / 1.5, 1)
    const share = boxes[0].height
    expect(share).toBeLessThan(width / 2)
    for (const [i, b] of boxes.entries()) {
      expect(b.width).toBeCloseTo(depth, 0)
      if (i !== 8) expect(b.height).toBeCloseTo(share, 0)
    }
    // The active card shows in full; of every other card 1.15 of 1.5 in does.
    boxes.forEach((b, i) => {
      if (i === 8) {
        expect(b.x).toBeGreaterThanOrEqual(edge - 1)
        expect(b.x + b.width).toBeCloseTo(edge + depth, 0)
      } else {
        expect(b.x).toBeCloseTo(edge - (depth * 0.35) / 1.5, 0)
      }
    })
    // In turn order along the edge, each where the one before it ends.
    for (let i = 1; i < boxes.length; i++) expect(Math.abs(boxes[i].y - boxes[i - 1].y - boxes[i - 1].height), `card ${i + 1}`).toBeLessThan(1)
    expect(boxes[0].y).toBeGreaterThanOrEqual(-1)
    expect(boxes[21].y + share).toBeLessThanOrEqual(screen.height + 1)
    // The active card is drawn on top of every other.
    const z = await cards.evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).zIndex)))
    expect(Math.max(...z)).toBe(z[8])
    expect(z.filter((v) => v === z[8])).toHaveLength(1)
  }))

test('the DM sets "Strip size" to 2 and the Turn Order Strip grows on the Table View window, live', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 2)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip.getByRole('listitem')).toHaveCount(2)
    const card = strip.getByRole('listitem').last()
    const before = await box(card)
    const textBefore = await card.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))

    const settings = await tableViewSettings(dm)
    const size = settings.getByRole('group', { name: 'Strip size' })
    await expect(size.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true')
    await size.getByRole('button', { name: '2×' }).click()

    // On the left edge a card's width runs down the screen and its depth across it: both double, and so does its text.
    await expect.poll(async () => (await box(card)).height).toBeCloseTo(before.height * 2, 0)
    expect((await box(card)).width).toBeCloseTo(before.width * 2, 0)
    expect(await card.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(textBefore * 2, 1)
    await expect(size.getByRole('button', { name: '2×' })).toHaveAttribute('aria-pressed', 'true')
  }))

test('a Goblin marked Friendly gets a green card on the Table View window, and its health part turns from green to yellow when hurt', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 2)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip.getByRole('listitem')).toHaveCount(2)
    const card = strip.getByRole('listitem', { name: 'G1' })
    const health = card.locator('.health-part')
    // An enemy: a red card, its health part Healthy green.
    await expect(card).toHaveCSS('background-color', css(SIDE.npc))
    await expect(health).toHaveCSS('background-color', css(HEALTH.Healthy))

    // Marked Friendly in its detail window: a green card, live, without Send; its tracker row shows the green mark.
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const row = tracker.getByRole('list', { name: 'Turn order' }).getByRole('listitem', { name: 'Goblin 1', exact: true })
    await expect(row.getByRole('img', { name: 'Friendly' })).toHaveCount(0)
    await row.locator('.row-name').click()
    const friendly = dm.getByRole('region', { name: 'Detail window' }).getByRole('button', { name: 'Friendly: Goblin 1' })
    await friendly.click()
    await expect(friendly).toHaveAttribute('aria-pressed', 'true')
    await expect(card).toHaveCSS('background-color', css(SIDE.friendly))
    await expect(friendly).toHaveAttribute('title', /green on the Turn Order Strip/)
    await expect(row.getByRole('img', { name: 'Friendly' })).toBeVisible()
    await expect(tracker.getByRole('button', { name: /^Friendly/ })).toHaveCount(0)

    // 1 damage of 7 HP: Hurt, so the health part turns yellow, and the card flashes red as it gets worse.
    // Through the Combat Tracker's row: another panel can show a box of the same name.
    await tracker.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).fill('1')
    await tracker.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).press('Enter')
    await expect(health).toHaveCSS('background-color', css(HEALTH.Hurt))
    await expect(card).toHaveText(/^G1Hurt$/)
    await expect(card).toHaveClass(/flash-worse/)
  }))
