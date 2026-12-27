// What Esc does on the DM View once nothing open takes it: the tool it leaves, the selection it clears, and the Ruler,
// window or place under the Dock it closes. Pure; the keyboard handler is in App.tsx.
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

/** Where the focus is when Esc reaches the DM View's shortcuts: a text field outside the drawers, a drawer or the Vault (or the search of either with text in it), an Item window, or none of these. */
export type EscFocus = 'map' | 'field' | 'drawer' | 'filled search' | 'window' | 'vault'

/**
 * Whose the Esc is: the drawer's, the Item window's or the Vault's from inside it (`closedByEsc`), unless the DM is placing something
 * or is mid-drag on the Map; nobody's (null) in another text field, or in a search the browser clears first; else the
 * Map's (`afterEscape`, `escapeCloses`).
 */
export function escapeTakenBy(focus: EscFocus, now: { busy: boolean; placing: boolean }): 'map' | 'drawer' | 'window' | 'vault' | null {
  if (focus === 'field') return null
  if (focus === 'map' || now.busy || now.placing) return 'map'
  return focus === 'filled search' ? null : focus
}

/**
 * What Esc takes off or closes, going from tool `from` to `to` with nothing in progress: nothing when it leaves a tool or
 * clears another selection; else the selected Ruler, then the Reading window or the Vault (`floating`, one at a time:
 * `closedByEsc`), then what is open under the Dock or the floating Notes (`panel`), then an unselected Ruler. A Map Piece
 * does not count: outside its own tools its selection does not show.
 */
export function escapeCloses(from: Tool, to: Tool, selection: Selection, open: { floating: boolean; panel: boolean }): 'ruler' | 'floating' | 'opened' | null {
  const { areaIds, markerId, pcId, combatantId } = selection
  if (from !== to || areaIds.length || markerId || selectedTokenIds(selection).length || pcId || combatantId) return null
  if (selection.ruler) return 'ruler'
  return open.floating ? 'floating' : open.panel ? 'opened' : 'ruler'
}
