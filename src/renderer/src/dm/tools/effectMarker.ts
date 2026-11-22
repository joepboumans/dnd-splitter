import type { EffectKind } from '../../../../core/types'
import { emptyPreview, type MapTool, type ToolContext } from './context'
import { MarkerDrag } from './markerDrag'

/**
 * Sphere, Cone, Line and Cube: drag out from the Origin (length sets the size, direction the rotation), or click for
 * the kind's default size. The DM Screen then goes back to Select with the marker just placed selected, so its
 * handles can resize and turn it at once; Alt held at release keeps the tool to place another.
 */
export function effectMarkerTool(kind: EffectKind, ctx: ToolContext): MapTool {
  const drag = new MarkerDrag(ctx)
  return {
    cursor: 'crosshair',
    press(input) {
      // A press on the selected marker's handle resizes it; anywhere else places a new Effect Marker.
      if (!drag.pressHandle(input)) drag.pressCreate(kind, input)
      return true
    },
    move: (input) => drag.move(input),
    release: (input) => drag.release(input),
    cancel: () => drag.cancel(),
    busy: () => drag.active,
    modelChanged: () => drag.modelChanged(),
    preview() {
      const preview = emptyPreview()
      drag.addPreview(preview)
      return preview
    },
    draggedMarker: () => drag.inProgress(),
  }
}
