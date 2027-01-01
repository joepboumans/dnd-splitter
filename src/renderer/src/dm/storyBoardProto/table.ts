/** PROTOTYPE (#297): a Map with a few Tokens and pins, so the board is judged in the app as it is at the table. */
import type { StatBlock } from '../../../../core/library'
import type { Command, DmViewModel } from '../../../../core/types'
import { api } from '../../api'
import forest from '../../../../../prototypes/demo-map.png?url'
import { BOARD_PATH } from './demo'

const settled = () => new Promise((r) => setTimeout(r, 250))
const at = (col: number, row: number) => ({ x: col * 40, y: row * 40 })
async function send(command: Command) {
  const r = await api.dispatch(command)
  if (!r.ok) throw new Error(`${command.type}: ${JSON.stringify(r)}`)
}
export async function buildTable(_model: DmViewModel) {
  // A new Project takes the demo Notes folder scripts/protoData.mjs wrote.
  await api.newProject()
  await settled()
  const bytes = new Uint8Array(await (await fetch(forest)).arrayBuffer())
  await send({ type: 'importImageMap', bytes, name: 'The old watch' })
  await send({ type: 'setCalibration', calibration: { pixelsPerSquare: 40, offsetX: 0, offsetY: 0 } })
  const list = (await api.loadLibrary()) as unknown as { library: { statBlocks: StatBlock[] } }
  const goblin = list.library.statBlocks.find((s) => s.id === 'goblin')
  if (goblin) for (const [c, r] of [[13.5, 5.5], [15.5, 7.5], [17.5, 5.5]]) await send({ type: 'addToken', statBlock: goblin, at: at(c, r) })
  await send({ type: 'addNotePin', path: BOARD_PATH, ...at(10, 9) })
  await send({ type: 'addNotePin', path: 'Story/Lamp Keepers.md', ...at(20, 4.5) })
}
