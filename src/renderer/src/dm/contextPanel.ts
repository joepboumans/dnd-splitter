import type { AreaView, DmScreenModel, EffectMarkerView } from '../../../core/types'
import type { Selection } from './selectTool'
import { keepsOwnPanel, type RailTool } from './tools'

export type PanelView =
  | { kind: 'area'; area: AreaView }
  | { kind: 'areas'; areas: AreaView[] }
  | { kind: 'marker'; marker: EffectMarkerView }
  | { kind: 'tool'; tool: RailTool }
  | { kind: 'lists' }

/** Where a Shape drawn with Polygon or Rectangle goes: into the one selected Area, else into a new Area. */
export function drawTarget(areas: { id: string; name: string }[], selectedAreaIds: string[]): string {
  const target = selectedAreaIds.length === 1 ? areas.find((a) => a.id === selectedAreaIds[0]) : undefined
  return target ? `Adds a Shape to ${target.name}.` : 'Creates a new Area.'
}

/**
 * What the DM Screen's right panel shows: the selection if there is one, else the active tool's options, else (in
 * the Select tool) the Areas and Effect Markers lists. Calibrate and Player Viewport always show their options.
 */
export function panelView(model: Pick<DmScreenModel, 'areas' | 'effectMarkers'>, selection: Selection, tool: RailTool): PanelView {
  // These tools never act on (or change) the selection, so their options matter more than it does.
  if (keepsOwnPanel(tool)) return { kind: 'tool', tool }
  const marker = model.effectMarkers.find((m) => m.id === selection.markerId)
  if (marker) return { kind: 'marker', marker }
  const areas = model.areas.filter((a) => selection.areaIds.includes(a.id))
  if (areas.length === 1) return { kind: 'area', area: areas[0] }
  if (areas.length > 1) return { kind: 'areas', areas }
  if (tool !== 'select') return { kind: 'tool', tool }
  return { kind: 'lists' }
}
