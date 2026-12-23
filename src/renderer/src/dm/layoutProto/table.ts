/** PROTOTYPE (#354): a session in full swing on the demo Map, so a layout is judged with everything in it. */
import type { StatBlock } from '../../../../core/library'
import type { Command, DmScreenModel } from '../../../../core/types'
import { api } from '../../api'
import forest from '../../../../../prototypes/demo-map.png?url'

let model: DmScreenModel | null = null
export const seeModel = (m: DmScreenModel | null) => (model = m)
const settled = () => new Promise((r) => setTimeout(r, 300))
const at = (col: number, row: number) => ({ x: col * 40, y: row * 40 })

async function send(command: Command) {
  const r = await api.dispatch(command)
  if (!r.ok) throw new Error(`${command.type}: ${JSON.stringify(r)}`)
  return r.result.createdId!
}

export async function buildTable() {
  // A new Project takes the demo Notes folder scripts/proto.mjs wrote.
  await api.newProject()
  await settled()
  const bytes = new Uint8Array(await (await fetch(forest)).arrayBuffer())
  await send({ type: 'importImageMap', bytes, name: 'Forest ruins' })
  await send({ type: 'setCalibration', calibration: { pixelsPerSquare: 40, offsetX: 0, offsetY: 0 } })
  await send({ type: 'addMap', bytes, name: 'Crypt' })
  await settled()
  await send({ type: 'openMap', mapId: model!.maps[0].id })
  const area = (name: string, c: number, r: number, cc: number, rr: number) => send({ type: 'addArea', name, shapes: [{ kind: 'rectangle', from: at(c, r), to: at(cc, rr) }] })
  const open = [await area('Ruined hall', 12, 4, 21, 12), await area('Clearing', 10, 12, 22, 18)]
  await send({ type: 'setRevealed', areaIds: open, revealed: true })
  await area('Cellar', 3, 12, 9, 18)
  await area('Old well', 23, 3, 28, 8)
  const list = (await api.loadLibrary()) as unknown as { library: { statBlocks: StatBlock[] } }
  const block = (id: string) => list.library.statBlocks.find((s) => s.id === id)!
  const goblins: string[] = []
  for (const [c, r] of [[13.5, 5.5], [15.5, 7.5], [17.5, 5.5]]) goblins.push(await send({ type: 'addToken', statBlock: block('goblin'), at: at(c, r) }))
  const dragon = await send({ type: 'addToken', statBlock: block('ancient-red-dragon'), at: at(18, 10) })
  for (const name of ['Aria', 'Bram', 'Zaso Bogheart']) await send({ type: 'addPc', name })
  await send({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: at(12, 14), sizeFt: 15, colour: '#ff7a1a', damageType: 'fire', label: 'Fireball' } })
  await send({ type: 'addEffectMarker', marker: { kind: 'cube', origin: at(19, 14), sizeFt: 10, label: 'Fog Cloud' } })
  await send({ type: 'addNotePin', path: 'The Ruined Hall.md', ...at(20.5, 4.6) })
  await send({ type: 'addLairActions', heading: 'Volcanic lair', actions: [{ name: 'Tremor', text: 'Each creature on the ground within 60 feet makes a DC 15 Dexterity saving throw or falls prone.' }, { name: 'Volcanic gas', text: 'A 20-foot-radius sphere of gas appears. DC 13 Constitution saving throw or poisoned.' }] })
  await api.choosePlayerDisplay(null)
  await api.showPlayerScreen()
  await new Promise((r) => setTimeout(r, 1200))
  await send({ type: 'centrePlayerViewport', centre: at(16, 10) })
  await send({ type: 'send' })
  await send({ type: 'startCombat', groups: [{ tokenIds: goblins, name: 'Goblins' }], lair: true })
  await settled()
  const of = (tokenId: string) => model!.combat!.combatants.find((c) => c.tokenId === tokenId)!.id
  await send({ type: 'setHp', tokenId: goblins[0], hp: { current: 3 } })
  await send({ type: 'addCondition', combatantId: of(goblins[0]), condition: 'poisoned', ends: { combatantId: of(goblins[0]), rounds: 3, at: 'end' } })
  await send({ type: 'addCondition', combatantId: of(dragon), condition: 'prone' })
  await settled()
  // The dragon's turn: the longest Turn box there is.
  for (let i = 0; i < 12 && !model!.combat!.combatants.find((c) => c.tokenId === dragon)?.active; i++) {
    await send({ type: 'nextTurn' })
    await settled()
  }
  await send({ type: 'updateToken', tokenId: goblins[1], changes: { hidden: true } as never }).catch(() => {})
  await send({ type: 'setRevealed', areaIds: [open[1]], revealed: false })
}
