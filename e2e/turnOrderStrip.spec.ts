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

test('a Group’s card is its side’s colour with a row per member in its health colour, Conditions sit below a card’s name, and flipped every card reads from the other side', () =>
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
    const members = raiders.locator('.member')
    await expect(members).toHaveText(['Goblin Looking Rough', 'Guard Healthy', 'Spy'])
    const filled = [HEALTH['Looking Rough'], HEALTH.Healthy, null]
    for (const [i, fill] of filled.entries()) {
      await expect(members.nth(i)).toHaveCSS('background-color', fill ? css(fill) : 'rgba(0, 0, 0, 0)')
      await expect(members.nth(i)).toHaveCSS('color', css(fill ? NEAR_BLACK : WHITE))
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

test('a Group has one card with a line per member, and a card once shown stays when its Token goes under Fog', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const areaId = await arenaWithGoblins(dm, 3)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip.getByRole('listitem')).toHaveCount(3)

    // Group the first two in the turn order: one card, a line per member, Token Label and Health Description.
    const combat = () => player.evaluate(() => window.__playerModel!.combat!)
    const ids = (await combat()).combatants.map((c) => c.id)
    await dm.evaluate((combatantIds) => window.dndSplitter.dispatch({ type: 'groupCombatants', combatantIds }), ids.slice(0, 2))
    await expect(strip.getByRole('listitem')).toHaveCount(2)
    const group = strip.getByRole('listitem', { name: 'Goblins' })
    const lines = group.locator('.member')
    await expect(lines).toHaveCount(2)
    await expect(lines.first()).toHaveText(/^G\d Healthy$/)

    // The member taking its turn has its line highlighted, and the Group's card slides out.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    while (!(await combat()).combatants.find((c) => c.active)?.groupId) await dm.keyboard.press('n')
    const active = (await combat()).combatants.find((c) => c.active)!
    await expect(group).toHaveAttribute('aria-current', 'step')
    await expect(group.locator('.member.active')).toHaveAttribute('data-combatant-id', active.id)

    // A Dead member stays, crossed out.
    const member = (await combat()).combatants.find((c) => c.id === ids[1])!
    const tokenId = await player.evaluate((label) => window.__playerModel!.tokens.find((t) => t.label === label)!.id, member.name)
    await dm.evaluate((tokenId) => window.dndSplitter.dispatch({ type: 'changeHp', tokenId, delta: -20 }), tokenId)
    await expect(group.locator('.member s')).toHaveText(`${member.name} Dead`)

    // Fog everything and Send: no Tokens on the Map, but the cards stay.
    await dm.evaluate((areaId) => window.dndSplitter.dispatch({ type: 'setRevealed', areaIds: [areaId], revealed: false }), areaId)
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel!.tokens.length)).toBe(0)
    await expect(strip.getByRole('listitem')).toHaveCount(2)
  }))

test('with more Combatants than fit, the hand overlaps more, the active card slides out in full and the rest sit half off the screen', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 24)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)

    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    const cards = strip.getByRole('listitem')
    await expect(cards).toHaveCount(24)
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
    // Every card is the same size. On the left edge a card's depth runs across the screen, its width along the edge.
    for (const b of boxes) {
      expect(b.width).toBeCloseTo(boxes[0].width, 0)
      expect(b.height).toBeCloseTo(boxes[0].height, 0)
    }
    const { width: depth, height: width } = boxes[0]
    // The active card shows in full; every other card sits half off the screen.
    boxes.forEach((b, i) => {
      if (i === 8) {
        expect(b.x).toBeGreaterThanOrEqual(edge - 1)
        expect(b.x + b.width).toBeCloseTo(edge + depth, 0)
      } else {
        expect(b.x).toBeCloseTo(edge - depth / 2, 0)
      }
    })
    // In turn order along the edge, overlapping by more than the usual 10% so the whole hand stays on the screen.
    for (let i = 1; i < boxes.length; i++) {
      const step = boxes[i].y - boxes[i - 1].y
      expect(step).toBeGreaterThan(0)
      expect(step).toBeLessThan(width * 0.9)
    }
    expect(boxes[0].y).toBeGreaterThanOrEqual(-1)
    expect(boxes[23].y + width).toBeLessThanOrEqual(screen.height + 1)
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
