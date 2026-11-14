import type { AreaView, Command, DmScreenModel, EffectMarkerView, ShapeInput, TokenView } from '../../../core/types'
import type { Selection } from './selectTool'
import { keepsOwnPanel, type Tool } from './tools/rail'

export type PanelView =
  | { kind: 'area'; area: AreaView }
  | { kind: 'areas'; areas: AreaView[] }
  | { kind: 'marker'; marker: EffectMarkerView }
  | { kind: 'token'; token: TokenView }
  /** The turn order during Combat, with the selected Token: its row expands, or it is offered for Add to combat. */
  | { kind: 'combat'; token: TokenView | null }
  | { kind: 'tool'; tool: Tool }
  | { kind: 'lists' }

/** The Area a Shape drawn with Polygon or Rectangle goes into: the one selected Area, else none (a new Area). */
function shapeTarget<A extends { id: string }>(areas: A[], selectedAreaIds: string[]): A | undefined {
  return selectedAreaIds.length === 1 ? areas.find((a) => a.id === selectedAreaIds[0]) : undefined
}

/** Where a Shape drawn with Polygon or Rectangle goes: into the one selected Area, else into a new Area. */
export function drawTarget(areas: { id: string; name: string }[], selectedAreaIds: string[]): string {
  const target = shapeTarget(areas, selectedAreaIds)
  return target ? `Adds a Shape to ${target.name}.` : 'Creates a new Area.'
}

/** Whether a Shape drawn now creates a new Area, so the DM can choose to make it an Inverse Area. */
export function drawsNewArea(areas: { id: string }[], selectedAreaIds: string[]): boolean {
  return !shapeTarget(areas, selectedAreaIds)
}

/** The command that puts a drawn Shape where `drawTarget` says: into the one selected Area, else a new Area. */
export function shapeCommand(shape: ShapeInput, areas: { id: string }[], selectedAreaIds: string[], inverse: boolean): Command {
  const target = shapeTarget(areas, selectedAreaIds)
  if (target) return { type: 'addShape', areaId: target.id, shape }
  return { type: 'addArea', name: `Area ${areas.length + 1}`, shapes: [shape], inverse }
}

/**
 * What the DM Screen's right panel shows: the selection if there is one, else the active tool's options, else (in
 * the Select tool) the Areas and Effect Markers lists. Calibrate and Player Viewport always show their options. During
 * Combat the turn order takes the place of the lists and of the selected Token's panel.
 */
export function panelView(
  model: Pick<DmScreenModel, 'areas' | 'effectMarkers'> & { tokens?: TokenView[]; combat?: DmScreenModel['combat'] },
  selection: Selection,
  tool: Tool,
): PanelView {
  // These tools never act on (or change) the selection, so their options matter more than it does.
  if (keepsOwnPanel(tool)) return { kind: 'tool', tool }
  const token = selection.tokenId ? model.tokens?.find((t) => t.id === selection.tokenId) : undefined
  if (token) return model.combat ? { kind: 'combat', token } : { kind: 'token', token }
  const marker = model.effectMarkers.find((m) => m.id === selection.markerId)
  if (marker) return { kind: 'marker', marker }
  const areas = model.areas.filter((a) => selection.areaIds.includes(a.id))
  if (areas.length === 1) return { kind: 'area', area: areas[0] }
  if (areas.length > 1) return { kind: 'areas', areas }
  if (tool !== 'select') return { kind: 'tool', tool }
  return model.combat ? { kind: 'combat', token: null } : { kind: 'lists' }
}
