// What Esc does on the DM View once nothing open takes it: the tool it leaves, the selection it clears, and the Ruler or
// place under the Dock it closes. Pure; the keyboard handler is in App.tsx.
import type { PlacingEffect } from './placeEffect'
import { emptySelection, selectedTokenIds, type Selection } from './selectTool'
import { MARKER_TOOLS, type Tool } from './tools/rail'

/** The tools Esc leaves for Select; it stays in any other. */
const LEFT_BY_ESC: ReadonlySet<Tool> = new Set<Tool>([...MARKER_TOOLS, 'token', 'area', 'pieces', 'calibrate', 'ping', 'ruler'])

/**
 * The tool and selection after Esc: back to the tool a Spell was picked in, keeping the selection (the caster, or the PC whose sheet it is on); else
 * Select from a tool in `LEFT_BY_ESC`, any other tool staying, with nothing selected.
 */
export function afterEscape(tool: Tool, placing: PlacingEffect | null, selection: Selection): { tool: Tool; selection: Selection } {
  if (tool === 'area' && placing?.returnTo) return { tool: placing.returnTo, selection }
  return { tool: LEFT_BY_ESC.has(tool) ? 'select' : tool, selection: emptySelection }
}

/** Where the focus is when Esc reaches the DM View's shortcuts: a text field outside the drawers, a drawer (or its search with text in it), or neither. */
export type EscFocus = 'map' | 'field' | 'drawer' | 'filled search'

/**
 * Whose the Esc is: the drawer's from inside it, unless the DM is placing something picked in it or is mid-drag on the
 * Map; nobody's (null) in another text field, or in a search the browser clears first; else the Map's (`afterEscape`,
 * `escapeCloses`). An Item window with the focus has taken it before this (`closedByEsc`).
 */
export function escapeTakenBy(focus: EscFocus, now: { busy: boolean; placing: boolean }): 'map' | 'drawer' | null {
  if (focus === 'field') return null
  if (focus === 'map' || now.busy || now.placing) return 'map'
  return focus === 'drawer' ? 'drawer' : null
}

/**
 * What Esc takes off or closes, going from tool `from` to `to` with nothing in progress: nothing when it leaves a tool or
 * clears another selection; else the selected Ruler, then the Reading window, then what is open under the Dock or the
 * floating Notes (`panel`), then an unselected Ruler. A Map Piece does not
 * count: outside its own tools its selection does not show.
 */
export function escapeCloses(from: Tool, to: Tool, selection: Selection, open: { reading: boolean; panel: boolean }): 'ruler' | 'reading' | 'opened' | null {
  const { areaIds, markerId, pcId, combatantId } = selection
  if (from !== to || areaIds.length || markerId || selectedTokenIds(selection).length || pcId || combatantId) return null
  if (selection.ruler) return 'ruler'
  return open.reading ? 'reading' : open.panel ? 'opened' : 'ruler'
}
