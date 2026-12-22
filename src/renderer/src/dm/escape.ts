// What Esc does on the DM Screen once nothing open takes it: the tool it leaves, the selection it clears, and the Ruler it
// takes off. Pure; the keyboard handler is in App.tsx.
import type { PlacingEffect } from './placeEffect'
import { emptySelection, selectedTokenIds, type Selection } from './selectTool'
import { MARKER_TOOLS, type Tool } from './tools/rail'

/** The tools Esc leaves for Select; it stays in any other. */
const LEFT_BY_ESC: ReadonlySet<Tool> = new Set<Tool>([...MARKER_TOOLS, 'token', 'area', 'pieces', 'calibrate', 'ping', 'ruler'])

/**
 * The tool and selection after Esc: back to the tool a Spell was picked in, keeping the selection (the caster); else
 * Select from a tool in `LEFT_BY_ESC`, any other tool staying, with nothing selected.
 */
export function afterEscape(tool: Tool, placing: PlacingEffect | null, selection: Selection): { tool: Tool; selection: Selection } {
  if (tool === 'area' && placing?.spell) return { tool: placing.spell.returnTo, selection }
  return { tool: LEFT_BY_ESC.has(tool) ? 'select' : tool, selection: emptySelection }
}

/**
 * Whether Esc, going from tool `from` to `to` with nothing in progress, takes the Ruler off: only when it leaves no tool
 * and clears no other selection. A Map Piece does not count: outside its own tools its selection does not show.
 */
export function escapeClearsRuler(from: Tool, to: Tool, selection: Selection): boolean {
  const { areaIds, markerId, pcId, combatantId } = selection
  return from === to && !(areaIds.length || markerId || selectedTokenIds(selection).length || pcId || combatantId)
}
