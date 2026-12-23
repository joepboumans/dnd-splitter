/** PROTOTYPE (#352): one Map with everything drawn on a Map, three times: on dark, mid and light ground. */
import type { StatBlock } from '../../../../core/library'
import type { Command, Point } from '../../../../core/types'
import { api } from '../../api'
import forest from '../../../../../prototypes/demo-map.png?url'

const SQ = 70
const COLS = 16
const ROWS = 20
const at = (zone: number, col: number, row: number): Point => ({ x: (zone * COLS + col) * SQ, y: row * SQ })

const canvasOf = (w: number, h: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return { canvas, g: canvas.getContext('2d')! }
}
const bytesOf = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Uint8Array>((done) => canvas.toBlob(async (b) => done(new Uint8Array(await b!.arrayBuffer())), type, 0.95))

async function drawMap(): Promise<Uint8Array> {
  const { canvas, g } = canvasOf(3 * COLS * SQ, ROWS * SQ)
  let seed = 11
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const [w, h] = [COLS * SQ, ROWS * SQ]
  /** A stone or paper floor with walls. */
  const rooms = (x0: number, floor: number[], spread: number, wall: string, line: string) => {
    for (let c = 0; c < COLS; c++)
      for (let r = 0; r < ROWS; r++) {
        const v = (rnd() - 0.5) * spread
        g.fillStyle = `rgb(${floor.map((f) => f + v).join()})`
        g.fillRect(x0 + c * SQ, r * SQ, SQ, SQ)
        g.strokeStyle = line
        g.strokeRect(x0 + c * SQ, r * SQ, SQ, SQ)
      }
    g.fillStyle = wall
    for (const [c, r, cc, rr] of [[0, 0, 16, 0.5], [0, 13.2, 6, 0.6], [9, 13.2, 7, 0.6], [0, 0, 0.5, 20], [15.5, 0, 0.5, 20], [0, 19.5, 16, 0.5]]) g.fillRect(x0 + c * SQ, r * SQ, cc * SQ, rr * SQ)
  }
  rooms(0, [38, 38, 46], 12, '#0c0c10', '#1b1b22')
  const image = new Image()
  image.src = forest
  await image.decode()
  g.drawImage(image, 200, 0, 640, 800, w, 0, w, h)
  rooms(2 * w, [236, 226, 200], 14, '#5b4a36', '#cdbf9c')
  return bytesOf(canvas, 'image/png')
}

/** A stand-in portrait, for Tokens with a Token Image. */
async function portrait(skin: string, back: string): Promise<Uint8Array> {
  const { canvas, g } = canvasOf(256, 256)
  const sky = g.createRadialGradient(128, 90, 10, 128, 128, 180)
  sky.addColorStop(0, back)
  sky.addColorStop(1, '#15151c')
  g.fillStyle = sky
  g.fillRect(0, 0, 256, 256)
  const shape = (colour: string, points: number[]) => {
    g.fillStyle = colour
    g.beginPath()
    for (let i = 0; i < points.length; i += 2) g.lineTo(points[i], points[i + 1])
    g.fill()
  }
  shape('#3a3140', [30, 256, 70, 190, 186, 190, 226, 256])
  shape(skin, [78, 80, 20, 60, 72, 120, 84, 170, 128, 206, 172, 170, 184, 120, 236, 60, 178, 80, 128, 52])
  shape('#f6e27a', [92, 116, 118, 126, 96, 132])
  shape('#f6e27a', [164, 116, 138, 126, 160, 132])
  shape('#1c1418', [100, 164, 128, 158, 156, 164, 128, 178])
  return bytesOf(canvas, 'image/webp')
}

const block = (id: string, name: string, size: StatBlock['size'], colour?: string): StatBlock => ({ id, name, size, ac: 13, hp: 40, speed: '30 ft.', ...(colour ? { colour } : {}) })

export async function buildScene() {
  const send = async (command: Command) => {
    const r = await api.dispatch(command)
    if (!r.ok) throw new Error(`${command.type}: ${JSON.stringify(r)}`)
    return r.result.createdId!
  }
  const map = await drawMap()
  const goblin = await portrait('#7fa650', '#51603c')
  const ogre = await portrait('#c08a62', '#7a4a3a')
  await send({ type: 'importImageMap', bytes: map, name: 'Dark, forest, light' })
  await send({ type: 'setCalibration', calibration: { pixelsPerSquare: SQ, offsetX: 0, offsetY: 0 } })
  const ids: { zone: number; turn: string; hurt: string; ogre: string; conditions: string; dead: string }[] = []
  for (const zone of [0, 1, 2]) {
    const area = (name: string, c: number, r: number, cc: number, rr: number) => send({ type: 'addArea', name: `${name} ${zone + 1}`, shapes: [{ kind: 'rectangle', from: at(zone, c, r), to: at(zone, cc, rr) }] })
    const open = await area('Hall', 1, 1, 15, 13)
    await send({ type: 'setRevealed', areaIds: [open], revealed: true })
    await area('Crypt', 1, 14, 8, 19)
    const token = (b: StatBlock, c: number, r: number, label: string, tokenImage?: Uint8Array) =>
      send({ type: 'addToken', statBlock: b, tokenImage, at: at(zone, c, r) }).then(async (id) => (await send({ type: 'updateToken', tokenId: id, changes: { label } }), id))
    const turn = await token(block('guard', 'Guard', 'medium', '#4a7bb5'), 2.5, 2.5, 'Turn')
    const plain = await token(block('bandit', 'Bandit', 'medium'), 5.5, 2.5, 'B1')
    const hurt = await token(block('goblin', 'Goblin', 'medium', '#5b8c3a'), 8.5, 2.5, 'G1', goblin)
    const conditions = await token(block('bandit', 'Bandit', 'medium'), 12.5, 2.5, 'B2')
    const big = await token(block('ogre', 'Ogre', 'large', '#a0522d'), 4, 6, 'O1', ogre)
    const dead = await token(block('goblin', 'Goblin', 'medium', '#5b8c3a'), 7.5, 5.5, 'G2', goblin)
    await token(block('guard', 'Guard', 'medium', '#4a7bb5'), 4.5, 16.5, 'G3')
    ids.push({ zone, turn, hurt, ogre: big, conditions, dead })
    await send({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: at(zone, 12, 7), sizeFt: 10, label: 'Silence' } })
    await send({ type: 'addEffectMarker', marker: { kind: 'cone', origin: at(zone, 2, 9), sizeFt: 20, rotation: 0, colour: '#e8452c', damageType: 'fire', label: 'Burning Hands' } })
    await send({ type: 'addEffectMarker', marker: { kind: 'cube', origin: at(zone, 8, 9), sizeFt: 15, rotation: 0, colour: '#3fae49', damageType: 'poison', label: 'Cloud' } })
    await send({ type: 'addNotePin', path: 'The Ruined Hall.md', ...at(zone, 14, 10.2) })
    void plain
  }
  await send({ type: 'startCombat' })
  const combatants = async () => {
    const model = await latestModel()
    return new Map(model.combat!.combatants.map((c) => [c.tokenId, c.id]))
  }
  const of = await combatants()
  for (const z of ids) {
    await send({ type: 'setHp', tokenId: z.hurt, hp: { current: 12 } })
    await send({ type: 'setHp', tokenId: z.ogre, hp: { current: 26 } })
    await send({ type: 'setHp', tokenId: z.dead, hp: { current: 0 } })
    const combatantId = of.get(z.conditions)!
    await send({ type: 'addCondition', combatantId, condition: 'poisoned', ends: { combatantId, rounds: 3, at: 'end' } })
    await send({ type: 'addCondition', combatantId, condition: 'prone' })
    await send({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
    await send({ type: 'setConcentration', combatantId: of.get(z.ogre)!, spell: 'Silence' })
    await send({ type: 'addCondition', combatantId: of.get(z.ogre)!, condition: 'frightened' })
    await send({ type: 'addCondition', combatantId: of.get(z.ogre)!, condition: 'restrained' })
  }
  await api.choosePlayerDisplay(null)
  await api.showPlayerScreen()
  await new Promise((r) => setTimeout(r, 1500))
  await showGround(1)
  await putRuler()
}

/** Points the Table view at one of the three grounds and Sends; the Guards then get a new unsent Path. */
export async function showGround(zone: number) {
  const send = (command: Command) => api.dispatch(command)
  await send({ type: 'centrePlayerViewport', centre: at(zone, 8, 7) })
  await send({ type: 'send' })
  const tokens = (await latestModel()).tokens.filter((t) => t.label === 'Turn')
  for (const [z, t] of tokens.sort((a, b) => a.centre.x - b.centre.x).entries()) {
    const down = t.centre.y < 4 * SQ
    const way: [number, number][] = down ? [[1.5, 4.5], [1.5, 7.5]] : [[1.5, 4.5], [2.5, 2.5]]
    await send({ type: 'moveTokenAlongPath', tokenId: t.id, waypoints: way.map(([c, r]) => at(z, c, r)) })
  }
}

/** The Ruler, across all three grounds. */
export async function putRuler() {
  const model = await latestModel()
  if (model.map) await api.dispatch({ type: 'setRuler', mapId: model.map.id, ruler: { a: at(0, 10.5, 12.5), b: at(2, 6.5, 12.5) } })
}

type Model = import('../../../../core/types').DmScreenModel
let model: Model | null = null
export const seeModel = (m: Model | null) => (model = m)
/** The model once the last command has reached the DM Screen. */
const latestModel = async () => (await new Promise((r) => setTimeout(r, 400)), model!)
export const pingAll = () => {
  for (const zone of [0, 1, 2]) void api.dispatch({ type: 'ping', target: { point: at(zone, 10.5, 4.5) } })
}

/** PROTOTYPE (#353): one fight with everything a Turn Order Strip card can show. The Map has three grounds, as above. */
export async function buildFight() {
  const send = async (command: Command) => {
    const r = await api.dispatch(command)
    if (!r.ok) throw new Error(`${command.type}: ${JSON.stringify(r)}`)
    return r.result.createdId!
  }
  await send({ type: 'importImageMap', bytes: await drawMap(), name: 'Dark, forest, light' })
  await send({ type: 'setCalibration', calibration: { pixelsPerSquare: SQ, offsetX: 0, offsetY: 0 } })
  const all = await send({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: at(0, 0, 0), to: at(2, COLS, ROWS) }] })
  await send({ type: 'setRevealed', areaIds: [all], revealed: true })
  const goblinImage = await portrait('#7fa650', '#51603c')
  const ogreImage = await portrait('#c08a62', '#7a4a3a')
  // The same Tokens on each ground; only the forest's fight.
  const fighters: string[][] = []
  for (const zone of [0, 2, 1]) {
    const token = (b: StatBlock, c: number, r: number, label: string, tokenImage?: Uint8Array) =>
      send({ type: 'addToken', statBlock: b, tokenImage, at: at(zone, c, r) }).then(async (id) => (await send({ type: 'updateToken', tokenId: id, changes: { label } }), id))
    fighters.push([
      await token(block('goblin', 'Goblin', 'small', '#5b8c3a'), 5.5, 5.5, 'Goblin 1', goblinImage),
      await token(block('goblin', 'Goblin', 'small', '#5b8c3a'), 6.5, 6.5, 'Goblin 2', goblinImage),
      await token(block('goblin', 'Goblin', 'small', '#5b8c3a'), 5.5, 7.5, 'Goblin 3', goblinImage),
      await token(block('goblin', 'Goblin', 'small', '#5b8c3a'), 7.5, 7.5, 'Goblin 4', goblinImage),
      await token(block('ogre', 'Ogre', 'large', '#a0522d'), 10, 6, 'Ogre', ogreImage),
      await token(block('captain', 'Bandit Captain', 'medium'), 11.5, 8.5, 'Bandit Captain'),
      await token(block('shaman', 'Shaman', 'medium', '#7a4bb5'), 9.5, 9.5, 'Shaman'),
      await token(block('guard', 'Guard', 'medium', '#4a7bb5'), 4.5, 9.5, 'Guard'),
      await token(block('shade', 'Shade', 'medium', '#444a5a'), 12.5, 5.5, 'Shade'),
    ])
  }
  const [g1, g2, g3, g4, ogre, captain, shaman, guard, shade] = fighters[2]
  const pc = async (name: string, colour: string | null) => {
    const id = await send({ type: 'addPc', name })
    if (colour) await send({ type: 'setPcColour', pcId: id, colour })
    return id
  }
  const [mira, tom, eldrin, brakka] = [await pc('Mira', '#e0559b'), await pc('Tom', null), await pc('Eldrin', '#e8b923'), await pc('Brakka', '#2aa198')]
  await api.choosePlayerDisplay(null)
  await api.showPlayerScreen()
  await new Promise((r) => setTimeout(r, 1500))
  await showGround(1)
  await send({ type: 'startCombat', tokenIds: [ogre, captain, shaman, guard, shade], groups: [{ tokenIds: [g1, g2, g3, g4], name: 'Goblins' }], order: [mira, ogre, tom, g1, g2, g3, g4, shaman, eldrin, captain, guard, brakka, shade] })
  const combatants = (await latestModel()).combat!.combatants as { id: string; tokenId?: string | null; pcId?: string | null }[]
  const of = (id: string) => combatants.find((c) => c.tokenId === id || c.pcId === id)!.id
  for (const [id, current] of [[g1, 40], [g2, 25], [g3, 8], [g4, 0], [ogre, 15], [captain, 30], [shaman, 6]] as const) await send({ type: 'setHp', tokenId: id, hp: { current } })
  await send({ type: 'setHealthHidden', tokenId: shade, hidden: true })
  await send({ type: 'setFriendly', combatantId: of(guard), friendly: true })
  const condition = (id: string, c: 'poisoned' | 'prone' | 'restrained' | 'frightened', rounds?: number) => send({ type: 'addCondition', combatantId: of(id), condition: c, ...(rounds ? { ends: { combatantId: of(id), rounds, at: 'end' as const } } : {}) })
  await condition(ogre, 'poisoned', 3)
  await condition(ogre, 'prone')
  await condition(tom, 'restrained', 2)
  await condition(g2, 'frightened', 1)
  await condition(captain, 'prone')
  await send({ type: 'addCondition', combatantId: of(ogre), custom: { name: 'Hexed' } })
  await send({ type: 'setConcentration', combatantId: of(shaman), spell: 'Fog Cloud' })
  await send({ type: 'setConcentration', combatantId: of(mira), spell: 'Hex' })
}

/** Hurts the Ogre, or heals it once it is nearly down, to see the health flash. */
export async function hurtOrHeal() {
  const ogre = (await latestModel()).combat?.combatants.find((c) => c.name.startsWith('Ogre'))
  if (!ogre || !('tokenId' in ogre) || !ogre.tokenId) return
  hurt = !hurt
  await api.dispatch({ type: 'changeHp', tokenId: ogre.tokenId, delta: hurt ? -10 : 10 })
}
let hurt = false
