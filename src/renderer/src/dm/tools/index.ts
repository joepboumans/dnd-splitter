import { placeAreaTool } from './area'
import { calibrateTool } from './calibrate'
import type { MapTool, ToolContext } from './context'
import { cornersTool } from './corners'
import { effectMarkerTool } from './effectMarker'
import { fogTool } from './fog'
import { notePinTool } from './notePin'
import { pathTool } from './path'
import { pingTool } from './ping'
import { polygonTool } from './polygon'
import { mapPiecesTool } from './mapPieces'
import { isMarkerTool, type Tool } from './rail'
import { rectangleTool } from './rectangle'
import { rulerTool } from './ruler'
import { selectTool } from './select'
import { placeTokenTool } from './token'
import { tableViewRectTool } from './tableViewRect'

export type { MapTool, MapViewCallbacks, MovingToken, Placing, Preview, ToolContext } from './context'
export { pastDragThreshold, run } from './context'
export { markersAsDragged } from './markerDrag'
export { pingAt } from './ping'

/** A fresh Tool, with nothing in progress, for the DM's pick in the Hotbar. */
export function createTool(tool: Tool, ctx: ToolContext): MapTool {
  if (isMarkerTool(tool)) return effectMarkerTool(tool, ctx)
  switch (tool) {
    case 'select':
      return selectTool(ctx)
    case 'tableViewRect':
      return tableViewRectTool(ctx)
    case 'path':
      return pathTool(ctx)
    case 'ping':
      return pingTool(ctx)
    case 'ruler':
      return rulerTool(ctx)
    case 'polygon':
      return polygonTool(ctx)
    case 'rectangle':
      return rectangleTool(ctx)
    case 'corners':
      return cornersTool(ctx)
    case 'fogRectangle':
    case 'fogBrush':
      return fogTool(tool, ctx)
    case 'pieces':
      return mapPiecesTool(ctx)
    case 'calibrate':
      return calibrateTool(ctx)
    case 'token':
      return placeTokenTool(ctx)
    case 'notePin':
      return notePinTool(ctx)
    case 'area':
      return placeAreaTool(ctx)
  }
}
