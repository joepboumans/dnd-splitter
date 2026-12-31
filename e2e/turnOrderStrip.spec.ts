import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { openTableViewSettings, selectedDetails } from './dmPanels'
import { pickTheme, resizeTableView, showTableViewWindow, startCombat, windowFor, withApp, settled } from './electronApp'
import { coloursIn, dispatch, hex, is, pixelsAt, rgb, rgba } from './pixels'
import { solidPng } from './pngFixture'

/** The colour of the Map's ground where it does not matter. */
const GREEN: Ground = [60, 90, 60]
type Ground = readonly [number, number, number]
const abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }
/** A monster with 20 HP. */
const fighter = (name: string) => ({ id: name.toLowerCase(), name, size: 'medium', ac: 12, hp: 20, speed: '30 ft.', abilities }) as const
/** The middle of a Square of the Map, 10 to a row. */
const square = (i: number) => ({ x: 35 + 70 * (i % 10), y: 35 + 70 * Math.floor(i / 10) })

/** Once the DM View is up, a 700 x 700 Map of one `ground` colour, its upper `revealed` pixels revealed; returns the id of the Area that covers those. */
async function arena(dm: Page, ground: Ground = GREEN, revealed = 700): Promise<string> {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  // The bytes go as a plain list, and are made into what a Command takes in the page.
  await dm.evaluate(async (bytes) => {
    const r = await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
    if (!r.ok) throw new Error(r.error)
  }, [...solidPng(700, 700, [...ground])])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  const area = await dispatch(dm, { type: 'addArea', name: 'Seen', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: revealed } }] })
  await dispatch(dm, { type: 'setRevealed', areaIds: [area], revealed: true })
  return area
}

/** Puts a monster on the Map with its `label` as Token Label; returns the Token's id. */
async function addMonster(dm: Page, label: string, at: { x: number; y: number }, name = label): Promise<string> {
  const id = await dispatch(dm, { type: 'addToken', statBlock: fighter(name), at })
  await dispatch(dm, { type: 'updateToken', tokenId: id, changes: { label } })
  return id
}

/** Shows the Table View window with everything Sent; gives its Turn Order Strip, a card by name and a Combatant's id by name. */
async function sentStrip(app: ElectronApplication, dm: Page) {
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  const strip = player.getByRole('list', { name: 'Turn Order Strip' })
  const cards = strip.getByRole('listitem')
  const card = (name: string) => strip.getByRole('listitem', { name, exact: true })
  const combatantId = (name: string) => player.evaluate((name) => window.__playerModel!.combat!.combatants.find((c) => c.name === name)!.id, name)
  return { player, strip, cards, card, combatantId }
}

/** `count` Goblins of 7 HP on a Map revealed all over and Sent, before Combat; also gives the Area's id. */
async function goblins(app: ElectronApplication, dm: Page, count: number) {
  const areaId = await arena(dm)
  for (let i = 0; i < count; i++) await dispatch(dm, { type: 'addToken', statBlock: { ...fighter('Goblin'), size: 'small', hp: 7 }, at: square(i) })
  return { areaId, ...(await sentStrip(app, dm)) }
}

/** The same in Combat. */
async function goblinFight(app: ElectronApplication, dm: Page, count: number) {
  const sent = await goblins(app, dm, count)
  await startCombat(dm)
  await expect(sent.cards).toHaveCount(count)
  return sent
}

const shots = process.env.E2E_SHOTS

/** The side and health colours players know, the same in every Theme (#365), and the two colours of a name. */
const SIDE = { npc: '#b3261e', friendly: '#0f7a3a', lair: '#555555', pc: '#3d8bfd' }
const HEALTH = { Healthy: '#3fb950', Hurt: '#e3c341', Bloodied: '#f0883e', 'Looking Rough': '#f85149', Dead: '#8b8b8b' }
const [NEAR_BLACK, WHITE] = ['#11111b', '#ffffff']
const css = (colour: string) => `rgb(${rgb(colour).join(', ')})`

/**
 * One Combatant of every kind on a Map of one `ground` colour, with the Strip on the bottom edge and the Ogre taking
 * its turn, everything Sent; also gives the Tokens' ids by name.
 */
async function everyKind(app: ElectronApplication, dm: Page, ground: Ground = GREEN) {
  await arena(dm, ground)
  await dispatch(dm, { type: 'fitTableViewRectToMap' })
  await dispatch(dm, { type: 'addLairAction', name: 'Quake', text: 'The ground shakes.' })
  await dispatch(dm, { type: 'setDisplay', stripEdge: 'bottom' })
  const tokens: Record<string, string> = {}
  const initiatives: Record<string, number> = {}
  for (const [i, name] of ['Ogre', 'Goblin', 'Guard', 'Spy', 'Zombie'].entries()) {
    tokens[name] = await addMonster(dm, name, square(i))
    initiatives[tokens[name]] = name === 'Ogre' ? 30 : 10 - i
  }
  for (const [i, [name, colour]] of ([['Aria', null], ['Tom', '#f2e05a'], ['Nox', '#2b1b4d']] as const).entries()) {
    const pcId = await dispatch(dm, { type: 'addPc', name })
    if (colour) await dispatch(dm, { type: 'setPcColour', pcId, colour })
    initiatives[pcId] = 18 - i
  }
  await dispatch(dm, { type: 'setHealthHidden', tokenId: tokens.Spy, hidden: true })
  await dispatch(dm, { type: 'changeHp', tokenId: tokens.Ogre, delta: -12 })
  await dispatch(dm, { type: 'changeHp', tokenId: tokens.Goblin, delta: -17 })
  await dispatch(dm, { type: 'startCombat', initiatives })
  await dispatch(dm, { type: 'changeHp', tokenId: tokens.Zombie, delta: -20 })
  const sent = await sentStrip(app, dm)
  await expect(sent.cards).toHaveCount(9)
  return { tokens, ...sent }
}

test('each card is its side’s colour, its name at the start in near-black or white, and a monster’s health fills the rest below a dark line', () =>
  withApp(async (app, dm) => {
    const { player, card, combatantId } = await everyKind(app, dm, [217, 206, 176])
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
    const [behind, written] = (await round.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color])).map((c) => rgba(c).slice(0, 3))
    expect(Math.max(...behind)).toBeLessThan(60)
    expect(Math.min(...written)).toBeGreaterThan(200)
    await expect(round.locator('.round-number')).toHaveCSS('font-family', /^"?Space Mono/)
  }))

for (const [map, ground] of [['light', [238, 232, 214]], ['dark', [24, 22, 28]]] as const) {
  test(`cards have a light edge inside a dark one, and the one taking its turn an outline in the Theme's turn ring colour with a point toward the Map, on a ${map} Map`, () =>
    withApp(async (app, dm) => {
      const { player, card } = await everyKind(app, dm, ground)
      const before = await box(card('Ogre'))
      await dispatch(dm, { type: 'setDisplay', stripSize: 3 })
      // Both are whole pixels.
      await expect.poll(async () => Math.abs((await box(card('Ogre'))).height - before.height * 3)).toBeLessThanOrEqual(2)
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
    const { player, card, combatantId } = await everyKind(app, dm)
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
  await arena(dm, GREEN, 490)
  await dispatch(dm, { type: 'fitTableViewRectToMap' })
  await dispatch(dm, { type: 'setDisplay', stripEdge: 'bottom', stripSize: 3 })
  const tokenIds: string[] = []
  // The last one stands in Fog.
  for (let i = 0; i <= count; i++) tokenIds.push(await addMonster(dm, `G${i + 1}`, i === count ? square(90) : square(i), 'Goblin'))
  const guardToken = await addMonster(dm, 'Guard', square(60))
  const aria = await dispatch(dm, { type: 'addPc', name: 'Aria' })
  await dispatch(dm, { type: 'startCombat', groups: [{ tokenIds, initiative: 20 }], initiatives: { [guardToken]: 1, [aria]: 30 } })
  for (const [i, delta] of [-8, -20, -17, -20].entries()) await dispatch(dm, { type: 'changeHp', tokenId: tokenIds[i], delta })
  for (const i of [2, 3]) await dispatch(dm, { type: 'setHealthHidden', tokenId: tokenIds[i], hidden: true })
  const { player, cards, card } = await sentStrip(app, dm)
  await expect(cards).toHaveCount(3)
  const ids = await player.evaluate(() => window.__playerModel!.combat!.combatants.filter((c) => c.groupId).map((c) => c.id))
  return { player, ids, group: card('Goblins'), guard: card('Guard') }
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
    const { player, card } = await everyKind(app, dm)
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
    const slides = await recordSlides(strip)
    await dispatch(dm, { type: 'nextTurn' })
    await expect(card(names[1])).toHaveAttribute('aria-current', 'step')
    await expect.poll(() => slides.jsonValue()).toEqual(expect.arrayContaining([`${names[1]} top`, `${names[1]} left`, 'Ogre top']))
  }))

test('a waiting card writes one Condition and shows more as square icons with their turns left below its whole name; the card taking its turn writes them all', () =>
  withApp(async (app, dm) => {
    const { tokens, player, card, combatantId } = await everyKind(app, dm)
    const [goblin, guard, spy, ogre] = [await combatantId('Goblin'), await combatantId('Guard'), await combatantId('Spy'), await combatantId('Ogre')]
    await dispatch(dm, { type: 'updateToken', tokenId: tokens.Goblin, changes: { label: 'Hobgoblin' } })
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
    const { tokens, player, card, combatantId } = await everyKind(app, dm)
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
    await dispatch(dm, { type: 'updateToken', tokenId: tokens.Ogre, changes: { label: 'Ogre Battering Ram' } })
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect(card('Ogre Battering Ram')).toBeVisible()
    await turnTo('Ogre Battering Ram')
    if (shots) await player.screenshot({ path: `${shots}/strip-long-name.png` })
    const long = card('Ogre Battering Ram').locator('.name')
    expect(await long.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1)).toBe(true)
    expect((await box(long)).height).toBeGreaterThan(withHealth * 2)
    expect((await box(card('Ogre Battering Ram').locator('.health'))).y).toBeGreaterThanOrEqual((await box(long)).y + (await box(long)).height)
  }))

test('a name on the card taking its turn is whole and larger than on a waiting card, never broken within a word, with ◎ below it where it does not fit beside it', () =>
  withApp(async (app, dm) => {
    const { tokens, player, card, combatantId } = await everyKind(app, dm)
    const ogreId = await combatantId('Ogre')
    const isWhole = async (name: string, atLeast: number) => {
      await expect(card(name)).toHaveAttribute('aria-current', 'step')
      await settled(player)
      const lines = await card(name).locator('.name').evaluate((el) => {
        const text = el.firstChild as Text
        const rows = (from: number, to: number) => {
          const range = document.createRange()
          range.setStart(text, from)
          range.setEnd(text, to)
          return new Set([...range.getClientRects()].map((r) => Math.round(r.y))).size
        }
        const { fontSize } = getComputedStyle(el)
        const waiting = parseFloat(getComputedStyle(el.closest('.card')!).fontSize)
        return {
          broken: [...text.data.matchAll(/\S+/g)].filter(({ 0: word, index }) => rows(index, index + word.length) > 1).map(([word]) => word),
          cut: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
          size: parseFloat(fontSize) / waiting,
        }
      })
      expect(lines, name).toMatchObject({ broken: [], cut: false })
      expect(lines.size, name).toBeGreaterThan(atLeast)
      // All of it is on the card, and nothing over anything else.
      const whole = await box(card(name))
      const parts = await Promise.all((await card(name).locator('.name, .concentrating, .health, .line').all()).map(box))
      for (const [i, part] of parts.entries()) {
        expect(within(part, whole), `part ${i + 1} of ${name}`).toBe(true)
        for (const other of parts.slice(i + 1)) expect(apart(part, other), `part ${i + 1} of ${name}`).toBeGreaterThan(-1)
      }
    }
    const names: [label: string, atLeast: number, concentrating?: true][] = [
      ['Shaman', 1.2], ['Mammoth', 1.2], ['WARG', 1.2], ['Bandit Captain of the Marsh', 1], ['Bandit Captain of the Great Salt Marsh', 0.8], ['Bartholomewsson', 0.7],
      ['Shaman', 1.2, true], ['Mammoth', 1.2, true], ['Elowen Nightbreeze', 1, true], ['Bandit Captain of the Marsh', 1, true],
    ]
    for (const [i, [label, atLeast, concentrating]] of names.entries()) {
      const shot = async (as: string) => shots && (await player.screenshot({ path: `${shots}/strip-name-${i + 1}${as}.png` }))
      if (concentrating && !names[i - 1][2]) await dispatch(dm, { type: 'setConcentration', combatantId: ogreId })
      await dispatch(dm, { type: 'updateToken', tokenId: tokens.Ogre, changes: { label } })
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(card(label)).toBeVisible()
      await expect(card(label).getByRole('img', { name: 'Concentrating' })).toHaveCount(concentrating ? 1 : 0)
      await isWhole(label, atLeast)
      await shot('')
      // Without its Health Description only the name is on the card, and largest.
      await dispatch(dm, { type: 'setHealthHidden', tokenId: tokens.Ogre, hidden: true })
      await expect(card(label).locator('.health-part')).toHaveCount(0)
      await isWhole(label, atLeast)
      await shot('-alone')
      await dispatch(dm, { type: 'setHealthHidden', tokenId: tokens.Ogre, hidden: false })
    }
    // With its Conditions written out below it too.
    for (const condition of ['prone', 'blinded', 'charmed'] as const) await dispatch(dm, { type: 'addCondition', combatantId: ogreId, condition })
    const captain = 'Bandit Captain of the Marsh'
    await expect(card(captain).locator('.line')).toHaveCount(3)
    await isWhole(captain, 0.75)
    if (shots) await player.screenshot({ path: `${shots}/strip-name-conditions-concentrating.png` })
    await dispatch(dm, { type: 'clearConcentration', combatantId: ogreId })
    await expect(card(captain).getByRole('img', { name: 'Concentrating' })).toHaveCount(0)
    await isWhole(captain, 1)
    if (shots) await player.screenshot({ path: `${shots}/strip-name-conditions.png` })
  }))

test('Concentrating is a white-edged blue disc with ◎ after the name, on every colour of card', () =>
  withApp(async (app, dm) => {
    const { player, card, combatantId } = await everyKind(app, dm)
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
    const { tokens, player, card } = await everyKind(app, dm)
    await settled(player)
    // Bloodied at 8 of 20: healed to 13 it is Hurt, and hurt back to 8 Bloodied again.
    for (const [delta, flash, colour] of [[5, 'flash-better', '#34c759'], [-5, 'flash-worse', '#ff3b30']] as const) {
      await dispatch(dm, { type: 'changeHp', tokenId: tokens.Ogre, delta })
      await expect(card('Ogre')).toHaveClass(new RegExp(flash))
      const look = await holdGlow(card('Ogre'))
      expect(look.ms).toBe(1400)
      expect(look.shadow).toContain(css(colour))
      expect(look.shadow).not.toContain('inset')
      if (shots) await player.screenshot({ path: `${shots}/strip-${flash}.png` })
      // On the Map around the card: to its right and above it.
      const b = await box(card('Ogre'))
      const seen = await pixelsAt(player, dm, [{ x: b.x + b.width + 3, y: b.y + b.height * 0.2 }, { x: b.x + b.width * 0.2, y: b.y - 4 }])
      const [strong, weak] = flash === 'flash-worse' ? [0, 1] : [1, 0]
      for (const p of seen) expect(p[strong] - p[weak], hex(p)).toBeGreaterThan(70)
      await releaseGlow(card('Ogre'))
      // What is left of this glow fades over the start of the next one.
      await settled(player)
    }
  }))

test('a waiting card’s glow goes all around what shows of it, over the next card’s edge but not its name, also flipped and turned', () =>
  withApp(async (app, dm) => {
    const { tokens, player, card, combatantId } = await everyKind(app, dm)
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
      await holdGlow(card('Goblin'))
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
      await releaseGlow(card('Goblin'))
    }
  }))

/**
 * Six cards: the Ogre taking its turn, Aria, a Group of four Goblins, a Shaman, a Bandit Captain with a long name and three
 * Conditions, and Tom with one, everything Sent. `crowd` adds PCs after them live, `thin` takes those out again.
 */
async function growingFight(app: ElectronApplication, dm: Page) {
  await arena(dm, [217, 206, 176])
  await dispatch(dm, { type: 'fitTableViewRectToMap' })
  await dispatch(dm, { type: 'setDisplay', stripEdge: 'bottom', stripSize: 2 })
  const tokens: string[] = []
  for (const [i, label] of ['Ogre', 'Shaman', 'Bandit Captain of the Marsh', 'G1', 'G2', 'G3', 'G4'].entries()) tokens.push(await addMonster(dm, label, square(i), /^G\d/.test(label) ? 'Goblin' : label))
  const [ogre, shaman, leader, ...tokenIds] = tokens
  const [ariaPc, tomPc] = [await dispatch(dm, { type: 'addPc', name: 'Aria' }), await dispatch(dm, { type: 'addPc', name: 'Tom' })]
  await dispatch(dm, { type: 'startCombat', groups: [{ tokenIds, initiative: 25 }], initiatives: { [ogre]: 30, [ariaPc]: 28, [shaman]: 22, [leader]: 20, [tomPc]: 18 } })
  for (const [tokenId, delta] of [[shaman, -17], [leader, -4], [tokenIds[1], -4], [tokenIds[3], -20]] as const) await dispatch(dm, { type: 'changeHp', tokenId, delta })
  const { player, strip, cards, card, combatantId } = await sentStrip(app, dm)
  await expect(cards).toHaveCount(6)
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

/** The Table Display's part of the window: windowed, it is centred there, and what is past its edges is cut off. */
const displayBox = (player: Page): Promise<Box> =>
  player.evaluate(() => {
    const { widthPx, heightPx } = window.__playerModel!.display
    const fit = Math.min(innerWidth / widthPx, innerHeight / heightPx)
    const [width, height] = [widthPx * fit, heightPx * fit]
    return { x: (innerWidth - width) / 2, y: (innerHeight - height) / 2, width, height }
  })

/** What of `b` is inside the Table Display's part of the window. */
const insideDisplay = async (player: Page, b: Box): Promise<Box> => {
  const display = await displayBox(player)
  const [x, y] = [Math.max(b.x, display.x), Math.max(b.y, display.y)]
  return { x, y, width: Math.min(b.x + b.width, display.x + display.width) - x, height: Math.min(b.y + b.height, display.y + display.height) - y }
}

/** Writes down which cards start to slide from now on, and which way: "Ogre top". */
const recordSlides = (strip: Locator) =>
  strip.evaluateHandle((list) => {
    const seen: string[] = []
    list.addEventListener('transitionrun', (e) => seen.push(`${(e.target as HTMLElement).getAttribute('aria-label')} ${(e as TransitionEvent).propertyName}`))
    return seen
  })

/** Holds a card's health flash at its brightest, for as long as it takes to look at it; gives how long it lasts in ms and its glow. */
const holdGlow = (card: Locator) =>
  card.evaluate((el) => {
    const glow = el.getAnimations().find((a) => a instanceof CSSAnimation)!
    glow.pause()
    glow.currentTime = 500
    return { ms: glow.effect!.getTiming().duration, shadow: getComputedStyle(el).boxShadow }
  })
/** Lets a held flash go on to its end. */
const releaseGlow = async (card: Locator) => {
  await card.evaluate((el) => el.getAnimations().forEach((a) => a.play()))
  await expect(card).not.toHaveClass(/flash-/)
}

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
      const out = async (name: string) => (await insideDisplay(player, await box(card(name))))[across] / whole[across]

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

      const slides = await recordSlides(strip)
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
        // Each a whole number of pixels, so one can be a pixel wider than another.
        expect(Math.abs(boxes.get(name)![along] - boxes.get(waiting[0])![along]), name).toBeLessThanOrEqual(1)
        // All that is written is on what shows of its card.
        const seen = await insideDisplay(player, boxes.get(name)!)
        for (const part of await card(name).locator('.name, .health, .condition, .chip, .health-part').all()) expect(within(await box(part), seen), `${name}: ${await part.getAttribute('class')}`).toBe(true)
      }
      // The card taking its turn is upright, whole and as wide as before; the Round card is as it was.
      expect(await runs(card('Ogre').locator('.name'))).toBe(upright)
      expect(Math.abs(boxes.get('Ogre')![along] - whole[along])).toBeLessThanOrEqual(1)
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

for (const scale of [1, 1.5])
  test(`the cards lie on the pixels of the screen on every edge, upright, turned and flipped, so nothing on them is smeared, at ${scale * 100}%`, () =>
    withApp(async (app, dm) => {
      const { player, cards } = await goblinFight(app, dm, 5)
      await resizeTableView(app, player, Math.round(1100 / scale), Math.round(700 / scale))
      const [width, height] = await player.evaluate(() => [innerWidth * devicePixelRatio, innerHeight * devicePixelRatio].map(Math.round))
      // The Table Display starts halfway through a pixel of the window, and a card stands out a third of a pixel more than 130.
      const display = { widthPx: width, heightPx: height - 61 }
      await dm.evaluate((display) => window.dndSplitter.setResolutionOverride(display), display)
      await dispatch(dm, { type: 'setDisplay', diagonalCm: (Math.hypot(display.widthPx, display.heightPx) * 1.5 * 2.54) / 130.3 })

      /** Pixels of the screen, clear of all that is written: across the last card, from its health into its side's colour, and along the whole hand. */
      const lines = () =>
        player.evaluate(() => {
          type Axis = 'x' | 'y'
          const box = (el: Element) => {
            const { left, top, right, bottom } = el.getBoundingClientRect()
            return { x: [left, right].map((v) => v * devicePixelRatio), y: [top, bottom].map((v) => v * devicePixelRatio) }
          }
          const middle = ([from, to]: number[]) => (from + to) / 2
          const line = (axis: Axis, ends: number[], at: number) => {
            const [from, to] = [Math.floor(Math.min(...ends)), Math.floor(Math.max(...ends))]
            return Array.from({ length: to - from }, (_, i) => (axis === 'x' ? { x: from + i, y: Math.floor(at) } : { x: Math.floor(at), y: from + i }))
          }
          const card = [...document.querySelectorAll('.turn-order-strip li')].at(-1)!
          const [face, name, health, word] = ['.face', '.name-row', '.health-part', '.name'].map((c) => box(card.querySelector(c)!))
          /** A share of the way from what is nearest to `to` in `range` to what is furthest from it. */
          const away = (range: number[], to: number[], share: number) => {
            const [near, far] = [...range].sort((a, b) => Math.abs(a - middle(to)) - Math.abs(b - middle(to)))
            return near + share * (far - near)
          }
          const strip = box(document.querySelector('.turn-order-strip ol')!)
          const [along, across]: Axis[] = strip.x[1] - strip.x[0] > strip.y[1] - strip.y[0] ? ['x', 'y'] : ['y', 'x']
          // On an upright card the health lies past the name as seen from the edge, on a turned one beside it.
          const [to, text]: Axis[] = card.querySelector('.turned') ? [along, across] : [across, along]
          const bare = away(face[text], word[text], 0.9)
          return { card: line(to, [middle(health[to]), middle(name[to])], bare), hand: line(along, strip[along], text === across ? bare : away(health[across], name[across], 0.75)), clear: Math.floor(to === 'x' ? middle(health.x) : bare) }
        })
      const [side, health, ink, light] = [SIDE.npc, HEALTH.Healthy, NEAR_BLACK, '#f4f1ea']
      const solid = (pixel: number[], ...colours: string[]) => colours.some((c) => is(pixel, c, 3))
      for (const count of [5, 14]) {
        if (count > 5) {
          const tokenIds: string[] = []
          for (let i = 5; i < count; i++) tokenIds.push(await dispatch(dm, { type: 'addToken', statBlock: { ...fighter('Goblin'), size: 'small', hp: 7 }, at: square(i) }))
          await dispatch(dm, { type: 'addToCombat', tokenIds })
          await dispatch(dm, { type: 'send' })
          await expect(cards).toHaveCount(count)
        }
        for (const stripFlipped of [false, true]) {
          for (const stripEdge of ['left', 'right', 'top', 'bottom'] as const) {
            await dispatch(dm, { type: 'setDisplay', stripEdge, stripFlipped })
            await expect(cards.last().locator('.turned')).toHaveCount(count > 5 ? 1 : 0)
            await settled(player)
            const at = `${count} cards on the ${stripEdge} edge${stripFlipped ? ', flipped' : ''}`
            if (shots) await player.screenshot({ path: `${shots}/strip-pixels-${scale}-${at}.png` })
            const { card, hand, clear } = await lines()
            const pixels = await pixelsAt(player, dm, [...card, ...hand])
            const across = pixels.slice(0, card.length)
            expect(solid(across[0], health, side) && solid(across.at(-1)!, health, side), `${at}: from ${hex(across[0])} to ${hex(across.at(-1)!)}`).toBe(true)
            expect(across.filter((p) => !solid(p, side, health, ink)).map(hex), `${at}: colours that are neither the health, the line nor the side`).toEqual([])
            // Beside the light edge of each waiting card is its health or its side, and no shade between the two.
            const along = pixels.slice(card.length)
            const sharp = along.filter((p, i) => solid(p, light) && [along[i - 1], along[i + 1]].some((next) => next && solid(next, side, health)))
            expect(sharp.length, `${at}: cards with a sharp edge`).toBeGreaterThanOrEqual(count - 1)
            if (stripEdge === 'left' || stripEdge === 'right') continue
            // The Map does not show between the cards and the black bar beside the Table Display, though that ends halfway through a pixel.
            const rows = stripEdge === 'top' ? [28, 29, 30, 31, 32] : [height - 29, height - 30, height - 31, height - 32, height - 33]
            const beside = await pixelsAt(player, dm, rows.map((y) => ({ x: clear, y })))
            expect(beside.map((p) => (Math.max(...p) <= 3 ? 'black' : solid(p, side, health, ink, light) ? 'card' : hex(p))), `${at}: across the end of the Table Display`).toEqual(['black', 'black', 'card', 'card', 'card'])
          }
        }
      }
    }, undefined, { scale }))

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
      const seen = await insideDisplay(player, await box(card(name)))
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

    // At Strip size 3 the same cards no longer get 0.4 in each: the ones furthest from the turn, either way round the order, lie on one another.
    await dispatch(dm, { type: 'setDisplay', stripSize: 3 })
    /** The cards that share a place with another, and which of them lies on top. */
    const pile = async () => {
      const at = await cards.evaluateAll((els) => els.map((el) => ({ x: Math.round(el.getBoundingClientRect().x), z: Number(getComputedStyle(el).zIndex) })))
      const inPile = at.flatMap(({ x }, i) => (at.some((o, j) => j !== i && Math.abs(o.x - x) <= 1) ? [i] : []))
      return { cards: inPile, top: inPile.reduce((a, b) => (at[b].z > at[a].z ? b : a), inPile[0]) }
    }
    await expect.poll(async () => (await pile()).cards.length).toBeGreaterThan(3)
    await settled(player)
    if (shots) await player.screenshot({ path: `${shots}/strip-turned-pile.png` })
    const onlyPiled = async () => {
      const piled = await pile()
      const boxes = await Promise.all((await cards.all()).map(box))
      for (let i = 1; i < boxes.length; i++) if (!piled.cards.includes(i) || !piled.cards.includes(i - 1)) expect(boxes[i].x - boxes[i - 1].x - boxes[i - 1].width, `card ${i + 1}`).toBeCloseTo(0, 0)
      return piled
    }
    // The Ogre's turn, the first: the next ones and the last ones keep their places, and the pile lies between them.
    const first = await onlyPiled()
    expect(first.cards[0]).toBeGreaterThan(2)
    expect(first.cards.at(-1)).toBeLessThan(15)
    expect([first.cards[0], first.cards.at(-1)]).toContain(first.top)

    // The last one's turn: the Ogre is next, at the other end of the edge, and its card can be read whole.
    for (let i = 0; i < 25 && (await cards.last().getAttribute('aria-current')) !== 'step'; i++) await dispatch(dm, { type: 'nextTurn' })
    await expect(cards.last()).toHaveAttribute('aria-current', 'step')
    await settled(player)
    if (shots) await player.screenshot({ path: `${shots}/strip-turned-pile-last.png` })
    const last = await onlyPiled()
    expect(last.cards.length).toBeGreaterThan(3)
    expect(last.cards[0]).toBeGreaterThan(1)
    expect(await runs(card('Ogre').locator('.name'))).toBe('up')
    await inside('Ogre')
    for (const name of ['Bandit Captain of the Marsh', 'Goblins']) await inside(name)
  }))

const box = async (l: Locator) => (await l.boundingBox())!

/** A built-in Condition Icon's path, read from the art the app ships (ADR-0032). */
const builtInPath = (condition: string) =>
  readFileSync(join(__dirname, '../src/renderer/src/assets/condition-icons', `${condition}.svg`), 'utf8').match(/<path[^>]* d="([^"]+)"/)![1]

test('a Strip card reads each Condition as "icon Name · N", with the bare Condition Icon and no timing (ADR-0032)', () =>
  withApp(async (app, dm) => {
    const { player, strip } = await goblinFight(app, dm, 1)
    // Goblin 1, the only Combatant.
    const goblin = await player.evaluate(() => window.__playerModel!.combat!.combatants[0].id)
    await dispatch(dm, { type: 'addCondition', combatantId: goblin, condition: 'restrained', ends: { combatantId: goblin, at: 'end', rounds: 2 } })
    await dispatch(dm, { type: 'addCondition', combatantId: goblin, custom: { name: 'Hexed' } })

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

test('the Turn Order Strip shows Combat live on the edge the DM picks, and stays there when the Table View rectangle turns', { tag: '@core' }, () =>
  withApp(async (app, dm) => {
    const { player, strip } = await goblins(app, dm, 3)
    await expect(strip).toHaveCount(0)
    await startCombat(dm)
    // Live: no Send needed.
    await expect(strip.getByRole('listitem')).toHaveCount(3)
    await expect(player.getByText('Round 1')).toBeVisible()
    // Order only: never an initiative number on a card.
    await expect(strip.getByRole('listitem').first()).toHaveText(/^G\d+Healthy$/)
    // 5e conditions show as a line each, live; free-text tags stay with the DM.
    const firstId = await player.evaluate(() => window.__playerModel!.combat!.combatants[0].id)
    await dispatch(dm, { type: 'addCondition', combatantId: firstId, condition: 'poisoned' })
    await dispatch(dm, { type: 'addCondition', combatantId: firstId, tag: 'Hexed' })
    await expect(strip.getByRole('listitem').first().locator('.line')).toHaveText(['Poisoned'])
    await expect(strip.getByText('Hexed')).toHaveCount(0)
    // A Custom Condition (ADR-0025): players see its name, never its description.
    const blessed = await dispatch(dm, { type: 'addCondition', combatantId: firstId, custom: { name: 'Blessed', description: '+1d4' } })
    await expect(strip.getByRole('listitem').first().getByText('Blessed', { exact: true })).toBeVisible()
    await expect(strip.getByText('+1d4')).toHaveCount(0)
    await dispatch(dm, { type: 'removeCondition', conditionId: blessed })
    await expect(strip.getByText('Blessed')).toHaveCount(0)

    // Default: the left (short) edge of a landscape Table Display, reading upright for players on that side.
    const onLeft = await box(strip)
    const screen = await player.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    expect(onLeft.x).toBeLessThan(screen.width / 4)
    expect(onLeft.height).toBeGreaterThan(onLeft.width)

    // Rotating the Table View rectangle leaves it on the same edge.
    await dispatch(dm, { type: 'rotateTableViewRect', rotation: 90 })
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tableViewRect.rotation)).toBe(90)
    expect(await box(strip)).toEqual(onLeft)

    // The DM picks another edge in Settings, Table View.
    const settings = await openTableViewSettings(dm)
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
    const { areaId, player, strip } = await goblinFight(app, dm, 3)

    // Group the first two in the turn order: one card.
    const combat = () => player.evaluate(() => window.__playerModel!.combat!)
    const ids = (await combat()).combatants.map((c) => c.id)
    await dispatch(dm, { type: 'groupCombatants', combatantIds: ids.slice(0, 2) })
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
    await dispatch(dm, { type: 'changeHp', tokenId, delta: -20 })
    await expect(group.locator('.member.dead')).toHaveText(`${member.name.replace(/\D/g, '')}Dead`)

    // Fog everything and Send: no Tokens on the Map, but the cards stay.
    await dispatch(dm, { type: 'setRevealed', areaIds: [areaId], revealed: false })
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel!.tokens.length)).toBe(0)
    await expect(strip.getByRole('listitem')).toHaveCount(2)
  }))

test('with 22 Combatants, the whole hand stays on the edge in turn order: narrow turned cards that stand 1.15 in out, and the active card slid out in full between them', () =>
  withApp(async (app, dm) => {
    const { player, cards } = await goblinFight(app, dm, 22)
    // Move the turn into the middle of the order.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    for (let i = 0; i < 8; i++) await dm.keyboard.press('n')
    await expect(cards.nth(8)).toHaveAttribute('aria-current', 'step')

    // The cards slide to their new places; measure them once they are there.
    await settled(player)
    if (process.env.STRIP_SCREENSHOT) await player.screenshot({ path: process.env.STRIP_SCREENSHOT })
    const screen = await player.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    const boxes = await Promise.all((await cards.all()).map(box))
    // Its left edge is the window's only when their shapes match: a Windows title bar takes some of the height.
    await expect(player.locator('.turn-order-strip')).toHaveCSS('clip-path', /^inset\(-[\d.]+px 0px 0px\)$/)
    const edge = (await box(player.locator('.turn-order-strip'))).x
    // On the whole pixel the Table Display starts in.
    const beside = (await displayBox(player)).x - edge
    expect(beside).toBeGreaterThan(-0.1)
    expect(beside).toBeLessThan(1)
    // On the left edge a card's depth runs across the screen, its width along the edge. The active card is a whole one,
    // 1.25 by 1.5 in; the others share what it leaves.
    const { width: depth, height: width } = boxes[8]
    expect(width / depth).toBeCloseTo(1.25 / 1.5, 1)
    const share = boxes[0].height
    expect(share).toBeLessThan(width / 2)
    for (const [i, b] of boxes.entries()) {
      expect(b.width).toBeCloseTo(depth, 0)
      // Each a whole number of pixels, so one can be a pixel wider than another.
      if (i !== 8) expect(Math.abs(b.height - share)).toBeLessThanOrEqual(1)
    }
    // The active card shows in full; of every other card 1.15 of 1.5 in does.
    boxes.forEach((b, i) => {
      if (i === 8) {
        expect(b.x).toBeGreaterThanOrEqual(edge - 1)
        expect(b.x + b.width).toBeCloseTo(edge + depth, 0)
      } else {
        // To a whole pixel, and so is the depth.
        expect(Math.abs(b.x - edge + (depth * 0.35) / 1.5)).toBeLessThan(1)
      }
    })
    // In turn order along the edge, each where the one before it ends.
    for (let i = 1; i < boxes.length; i++) expect(Math.abs(boxes[i].y - boxes[i - 1].y - boxes[i - 1].height), `card ${i + 1}`).toBeLessThan(1)
    expect(boxes[0].y).toBeGreaterThanOrEqual(-1)
    expect(boxes[21].y + boxes[21].height).toBeLessThanOrEqual(screen.height + 1)
    // The active card is drawn on top of every other.
    const z = await cards.evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).zIndex)))
    expect(Math.max(...z)).toBe(z[8])
    expect(z.filter((v) => v === z[8])).toHaveLength(1)
  }))

test('the DM sets "Strip size" to 2 and the Turn Order Strip grows on the Table View window, live', () =>
  withApp(async (app, dm) => {
    const { strip } = await goblinFight(app, dm, 2)
    const card = strip.getByRole('listitem').last()
    const before = await box(card)
    const textBefore = await card.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))

    const settings = await openTableViewSettings(dm)
    const size = settings.getByRole('group', { name: 'Strip size' })
    await expect(size.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true')
    await size.getByRole('button', { name: '2×' }).click()

    // On the left edge a card's width runs down the screen and its depth across it: both double, and so does its text.
    // Each to a whole pixel, along the edge at both its ends.
    await expect.poll(async () => Math.abs((await box(card)).height - before.height * 2)).toBeLessThanOrEqual(2)
    expect(Math.abs((await box(card)).width - before.width * 2)).toBeLessThanOrEqual(1)
    expect(await card.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(textBefore * 2, 1)
    await expect(size.getByRole('button', { name: '2×' })).toHaveAttribute('aria-pressed', 'true')
  }))

test('a Goblin marked Friendly gets a green card on the Table View window, and its health part turns from green to yellow when hurt', () =>
  withApp(async (app, dm) => {
    const { strip } = await goblinFight(app, dm, 2)
    const card = strip.getByRole('listitem', { name: 'G1' })
    const health = card.locator('.health-part')
    // An enemy: a red card, its health part Healthy green.
    await expect(card).toHaveCSS('background-color', css(SIDE.npc))
    await expect(health).toHaveCSS('background-color', css(HEALTH.Healthy))

    // Marked Friendly in its Details: a green card, live, without Send; its tracker row shows the green mark.
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const row = tracker.getByRole('list', { name: 'Turn order' }).getByRole('listitem', { name: 'Goblin 1', exact: true })
    await expect(row.getByRole('img', { name: 'Friendly' })).toHaveCount(0)
    await row.locator('.row-name').click()
    const friendly = selectedDetails(dm).getByRole('button', { name: 'Friendly: Goblin 1' })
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
