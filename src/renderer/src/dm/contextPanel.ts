import type { AreaView, Command, DmViewModel, EffectMarkerView, ShapeInput } from '../../../core/types'
import type { Selection } from './selectTool'
import type { Tool } from './tools/rail'

export type PanelView =
  | { kind: 'area'; area: AreaView }
  | { kind: 'areas'; areas: AreaView[] }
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
 * What the DM View's right panel shows: the selected Areas if there are any, else the Areas and Effect Markers lists. A
 * selected Token, PC or Lair is shown in the detail window beside the Combat Tracker instead (ADR-0015, `detailView`).
 */
export function panelView(model: Pick<DmViewModel, 'areas'>, selection: Selection): PanelView {
  const areas = model.areas.filter((a) => selection.areaIds.includes(a.id))
  if (areas.length === 1) return { kind: 'area', area: areas[0] }
  return areas.length > 1 ? { kind: 'areas', areas } : { kind: 'lists' }
}

/** What sits right above the Hotbar: a selected Effect Marker's Map box, or a tool's options. */
export type AboveHotbar = { kind: 'marker'; marker: EffectMarkerView } | { kind: 'tool'; tool: Tool }

/**
 * The one thing that sits right above the Hotbar (ADR-0038), if any: what the DM did last, so the options of the tool in
 * hand, or the selected Effect Marker's Map box if that was selected with this tool in hand (`selectedWithTool`). Select has
 * no options.
 */
export function aboveHotbar(model: Pick<DmViewModel, 'effectMarkers'>, selection: Selection, tool: Tool, selectedWithTool = false): AboveHotbar | null {
  const marker = model.effectMarkers.find((m) => m.id === selection.markerId)
  if (marker && (tool === 'select' || selectedWithTool)) return { kind: 'marker', marker }
  return tool === 'select' ? null : { kind: 'tool', tool }
}
