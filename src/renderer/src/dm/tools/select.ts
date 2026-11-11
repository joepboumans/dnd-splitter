import type { Point } from '../../../../core/types'
import { markerContains } from '../../render/geometry'
import { areaAt } from '../areaHit'
import { emptyPreview, type MapTool, type ToolContext } from './context'
import { MarkerDrag } from './markerDrag'
import { TokenDrag } from './token'

/**
 * Select: a click selects an Area or Effect Marker (Shift adds or removes), a double-click reveals or hides an Area,
 * dragging an Effect Marker moves it, its handles resize and turn it, and dragging anywhere else pans.
 */
export function selectTool(ctx: ToolContext): MapTool {
  const drag = new MarkerDrag(ctx)
  const tokenDrag = new TokenDrag(ctx)

  /** The top Effect Marker under a point; its Origin dot counts at a constant size on screen. */
  const markerAt = (p: Point) =>
    [...ctx.model().effectMarkers].reverse().find((m) => markerContains(m, p, 10 * ctx.screenPx()))?.id ?? null
  /** The Area under a point; see `areaAt` in areaHit.ts for which one wins. */
  const areaUnder = (p: Point) => areaAt(ctx.model().areas, p, ctx.selection().areaIds, ctx.model().map)

  return {
    cursor: 'pointer',
    press(input) {
      // A handle wins over the marker body: a cone's or cube's far end is inside its outline.
      if (drag.pressHandle(input)) return true
      // Tokens sit under Effect Markers on the Map, but a spell's area so often covers them that they win the press.
      if (tokenDrag.press(input)) return true
      const marker = markerAt(input.map)
      if (!marker) return false
      ctx.callbacks.onMarkerSelect(marker)
      drag.pressMarker(marker, input)
      return true
    },
    move(input) {
      if (tokenDrag.active) tokenDrag.move(input)
      else drag.move(input)
    },
    release(input) {
      if (tokenDrag.active) tokenDrag.release(input)
      else drag.release(input)
    },
    click(input) {
      const area = areaUnder(input.map)
      if (area) ctx.callbacks.onAreaClick(area, input.shift)
      else ctx.callbacks.onEmptyClick(input.shift)
    },
    doubleClick(p) {
      if (markerAt(p) || tokenDrag.tokenAt(p)) return
      const area = areaUnder(p)
      if (area) ctx.callbacks.onAreaDoubleClick(area)
    },
    cancel() {
      drag.cancel()
      tokenDrag.cancel()
    },
    busy: () => drag.active || tokenDrag.active,
    modelChanged: () => drag.modelChanged(),
    preview() {
      const preview = emptyPreview()
      drag.addPreview(preview)
      tokenDrag.addPreview(preview)
      return preview
    },
    draggedMarker: () => drag.inProgress(),
  }
}
