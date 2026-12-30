import { CircleIcon, CubeIcon, MinusIcon } from '@phosphor-icons/react'
import type { EffectKind } from '../../../../core/types'
import { ConeIcon, type InterfaceIcon } from '../keptLucideIcons'

/** A tool in the DM View's Hotbar. Each Effect Marker kind is its own tool. */
export type Tool = 'select' | 'tableViewRect' | 'path' | 'ping' | 'ruler' | 'polygon' | 'rectangle' | 'corners' | FogTool | EffectKind | 'pieces' | 'calibrate' | PlacingTool

/** The tools that put on the Map what the DM picked elsewhere: meanwhile the Vault and the Item windows let clicks through, and Esc ends only that. */
const PLACING_TOOLS = ['token', 'area', 'notePin'] as const
export type PlacingTool = (typeof PLACING_TOOLS)[number]
export const isPlacingTool = (tool: Tool): tool is PlacingTool => PLACING_TOOLS.some((t) => t === tool)

/** The Fog tool's two modes (ADR-0030): one Hotbar button and key F, which switches between them. */
export type FogTool = 'fogRectangle' | 'fogBrush'

export interface ToolInfo {
  tool: Tool
  name: string
  /** Lower-case shortcut key. The Effect Marker tools share `m`, which cycles through them. */
  key: string
  hint: string
}

/** The Effect Marker tools, in Hotbar order, which is also the order M cycles through them. */
export const MARKER_TOOLS: readonly EffectKind[] = ['sphere', 'cone', 'line', 'cube']

export const MARKER_NAMES: Record<EffectKind, string> = { sphere: 'Sphere', cone: 'Cone', line: 'Line', cube: 'Cube' }

/** The icon for each kind of Effect Marker, in the Hotbar and wherever a marker is listed. */
export const MARKER_ICONS: Record<EffectKind, InterfaceIcon> = { sphere: CircleIcon, cone: ConeIcon, line: MinusIcon, cube: CubeIcon }

const MARKER_HINT = 'Drag from the Origin: length sets the size, direction the rotation. Hold Shift to place it Off-Grid with free rotation. Click for the default size. Then it is back to Select with the new marker selected; hold Alt as you let go to keep the tool. To place a Spell, find it in the Spells section of the Vault (L). Esc returns to Select.'

/** The Fog tool, in the Hotbar as its Fog rectangle mode, the one it starts in. */
const FOG_INFO: ToolInfo = {
  tool: 'fogRectangle',
  name: 'Fog',
  key: 'f',
  hint: 'Drag to clear Fog without an Area; Shift+drag brushes Fog back over Clearings (never over a revealed Area). Press F again to switch between Fog rectangle (snaps to the Grid) and Fog brush (a click clears one circle; [ and ] change its size).',
}

/** The one list of tools (ADR-0038): the Hotbar's, left to right in groups, and their keys and help: what the DM uses during play (ADR-0033). */
export const RAIL_GROUPS: ToolInfo[][] = [
  [
    { tool: 'select', name: 'Select', key: 's', hint: 'Click an Area, Token or Effect Marker to select it; Shift-click to select several. Double-click an Area to reveal/hide it. Drag to pan; drag a Token or Effect Marker to move it (Shift: Off-Grid). A click on several Tokens or Effect Markers opens the Stack picker; Alt+click picks the Effect Marker under a Token.' },
    { tool: 'tableViewRect', name: 'Table View', key: 'v', hint: 'Drag the Table View rectangle; at Table Scale it snaps to whole Squares. Arrow keys nudge it one Square. Scroll over it to zoom (Shift: no snapping); + and - step the zoom, 0 goes back to Table Scale.' },
    {
      tool: 'path',
      name: 'Path',
      key: 'w',
      hint: 'With one Token selected, click to add waypoints from where it is; they snap to Square centres (an Off-Grid Token takes free points). Enter or a double-click moves the Token along the Path, which players see it travel on Send; Esc cancels, Ctrl+Z or Backspace takes back the last waypoint. Without a Token selected, click one to select it.',
    },
  ],
  [
    { tool: 'polygon', name: 'Polygon', key: 'p', hint: 'Click Grid corners (Shift: place a corner Off-Grid); click the first corner, double-click or press Enter to finish. Right-click or Backspace takes back the last corner; Esc cancels.' },
    { tool: 'rectangle', name: 'Rectangle', key: 'b', hint: 'Drag from one corner to the opposite corner; the label shows Squares across × down.' },
    { tool: 'corners', name: 'Edit corners', key: 'e', hint: 'Drag the corners of the selected Area. Corners snap to the Grid (Shift: place a corner Off-Grid).' },
  ],
  [FOG_INFO],
  [
    { tool: 'ping', name: 'Ping', key: 'k', hint: 'Click a Token or the Map to Ping it; players see it at once. Ctrl+click pings from any tool.' },
    { tool: 'ruler', name: 'Ruler', key: 'r', hint: 'Drag to measure a distance between Square centres, corners or edge midpoints, every second diagonal counting 10 ft (Shift: Off-Grid, in a straight line to 0.1 ft); players see it at once, over Fog too. Then it is back to Select with the Ruler selected: drag an end or its line to change it; Delete, Esc or its ✕ removes it.' },
  ],
  MARKER_TOOLS.map((kind) => ({ tool: kind, name: MARKER_NAMES[kind], key: 'm', hint: MARKER_HINT })),
]

const ALL_TOOLS = RAIL_GROUPS.flat()

/** Placing Tokens is not in the Hotbar: it starts from a Stat Block in the Vault or Search all and Esc ends it. */
const PLACE_TOKEN: ToolInfo = {
  tool: 'token',
  name: 'Place Token',
  key: '',
  hint: 'Click the Map to place a Token; each click places another. Tokens snap to the Grid (Shift: Off-Grid). Esc stops.',
}

/**
 * Placing an area is not in the Hotbar either: it starts from a "place" button on a Token's Stat Block (ADR-0013) or from
 * a Spell placed from the Spell search in the Vault (ADR-0022, ADR-0031) or from Search all (#343).
 */
const PLACE_AREA: ToolInfo = {
  tool: 'area',
  name: 'Place Area',
  key: '',
  hint: 'Cones and lines start at the Token that casts them and point at the mouse; everything else, and all from a PC’s Combat options, follows the mouse (Shift: Off-Grid). Click to drop it, then turn a cone or line by the handle at its end. Esc cancels, back to the tool you were using when you placed a Spell.',
}

/** Nor is pinning a Note: it starts from Pin on Map on its row in the Vault (#399). */
const PIN_ON_MAP: ToolInfo = {
  tool: 'notePin',
  name: 'Pin on Map',
  key: '',
  hint: 'Click the Map to put a Note Pin there, which only you see. Esc cancels.',
}

/** Setting up a Map is not in the Hotbar: both start from the ▾ menu on its Map tab, and Esc ends them (#345). */
export const MAP_SETUP_TOOLS = [
  {
    tool: 'pieces',
    name: 'Map Pieces',
    key: '',
    hint: 'Click a Map Piece to select it; drag it to move it in whole Squares. Right-click turns it 90° clockwise, while you drag it too. Delete removes the selected one. Add Map Piece puts another image or .dd2vtt just right of the Map. Esc returns to Select.',
  },
  { tool: 'calibrate', name: 'Calibrate', key: '', hint: 'Click two Grid corners on a Map Piece, then enter how many Squares apart they are. Esc returns to Select.' },
] as const satisfies ToolInfo[]

export type MapSetupTool = (typeof MAP_SETUP_TOOLS)[number]['tool']

const OFF_HOTBAR: ToolInfo[] = [PLACE_TOKEN, PLACE_AREA, PIN_ON_MAP, ...MAP_SETUP_TOOLS]

/** Whether a button in the Hotbar lights up while the tool is in hand. */
export function hasHotbarButton(tool: Tool): boolean {
  return !OFF_HOTBAR.some((t) => t.tool === tool)
}

/** What a tool is called and how to use it, in the Hotbar or not. */
export function toolInfo(tool: Tool): ToolInfo {
  if (isFogTool(tool)) return FOG_INFO
  return [...ALL_TOOLS, ...OFF_HOTBAR].find((t) => t.tool === tool)!
}

/** The tool's name with its shortcut key, e.g. "Rectangle (B)". */
export function nameWithShortcut(info: ToolInfo): string {
  return `${info.name} (${info.key.toUpperCase()})`
}

export function isFogTool(tool: Tool): tool is FogTool {
  return tool === 'fogRectangle' || tool === 'fogBrush'
}

/** Whether the tool places Effect Markers; each such tool is named after its Effect Marker kind. */
export function isMarkerTool(tool: Tool): tool is EffectKind {
  return (MARKER_TOOLS as readonly Tool[]).includes(tool)
}

/** Whether the tool draws Shapes, which go into the one selected Area or a new one. */
export function drawsShape(tool: Tool): boolean {
  return tool === 'polygon' || tool === 'rectangle'
}

/** The tool a shortcut key switches to, or null if the key is not a tool shortcut. */
export function toolForKey(key: string, current: Tool): Tool | null {
  const k = key.toLowerCase()
  if (k === 'm') {
    const i = isMarkerTool(current) ? MARKER_TOOLS.indexOf(current) : -1
    return MARKER_TOOLS[(i + 1) % MARKER_TOOLS.length]
  }
  if (k === 'f') return current === 'fogRectangle' ? 'fogBrush' : 'fogRectangle'
  return ALL_TOOLS.find((t) => t.key === k)?.tool ?? null
}

