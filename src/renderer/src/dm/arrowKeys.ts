import type { Command } from '../../../core/types'
import type { SquarePosition } from '../../../core/grid'
import { selectedTokenIds, type Selection } from './selectTool'
import type { Tool } from './tools/rail'

/** What an arrow key moves one Square: the Table View rectangle, the selected Tokens and Effect Marker, or the DM's view. */
export type ArrowMove =
  | { kind: 'tableViewRect'; by: SquarePosition }
  | { kind: 'selection'; command: Extract<Command, { type: 'nudge' }> }
  | { kind: 'pan'; by: SquarePosition }

const DIRECTIONS: Record<string, SquarePosition> = {
  ArrowLeft: { col: -1, row: 0 },
  ArrowRight: { col: 1, row: 0 },
  ArrowUp: { col: 0, row: -1 },
  ArrowDown: { col: 0, row: 1 },
}

/**
 * The arrow keys, the same in every tool but the Table View tool: there they nudge the Table View rectangle; else they
 * move the selected Tokens and Effect Marker; with neither selected they pan the DM Screen's view. Null for other keys.
 */
export function arrowMove(key: string, tool: Tool, selection: Selection): ArrowMove | null {
  const by = DIRECTIONS[key]
  if (!by) return null
  if (tool === 'tableViewRect') return { kind: 'tableViewRect', by }
  const tokenIds = selectedTokenIds(selection)
  const markerId = selection.markerId ?? null
  if (tokenIds.length > 0 || markerId) return { kind: 'selection', command: { type: 'nudge', tokenIds, markerId, by } }
  return { kind: 'pan', by }
}
