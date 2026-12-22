// Place Area: an Effect Marker picked from a Stat Block action or spell (ADR-0013). Cones and lines start at the
// caster's Token and point at the mouse; spheres and cubes follow the mouse. Players watch it live (ADR-0008) until a
// click drops it.
import { markerFromAreaEffect, placeAreaEffect } from '../../../../core/areaEffects'
import { effectMarkerView } from '../../../../core/effectMarkers'
import type { EffectMarkerInput } from '../../../../core/types'
import { emptyPreview, type MapTool, type PointerInput, type ToolContext } from './context'
import { LiveMarkerDrag } from './liveMarkerDrag'

export function placeAreaTool(ctx: ToolContext): MapTool {
  const live = new LiveMarkerDrag(ctx.dispatch, (message) => ctx.callbacks.onError(message))
  let pointer: PointerInput | null = null

  /** The Effect Marker a click at `input` would place, or null when nothing is picked. */
  function marker(input: PointerInput): EffectMarkerInput | null {
    const placing = ctx.placingEffect()
    if (!placing) return null
    const { tokens, calibration } = ctx.model()
    const caster = tokens.find((t) => t.id === placing.casterTokenId) ?? null
    const placement = placeAreaEffect(placing.effect, input.map, caster, calibration, input.shift)
    return markerFromAreaEffect(placing.effect, placement, caster?.id)
  }

  /** Shows players where it would land; its duration and its caster's Concentrating only matter once it is placed. */
  function show() {
    const m = pointer && marker(pointer)
    if (!m) return live.cancel()
    const { duration: _duration, concentration: _concentration, ...shape } = m
    live.show({ marker: shape }, ctx.model().effectMarkers)
  }

  return {
    cursor: 'crosshair',
    // Dragging pans, as everywhere; a click drops the marker.
    press: () => false,
    move(input) {
      pointer = input
      show()
    },
    release() {},
    click(input) {
      const m = marker(input)
      if (!m) return
      pointer = null
      void live.commit({ marker: m }).then((id) => {
        if (id) ctx.callbacks.onAreaPlaced(id)
        ctx.refresh()
      })
    },
    cancel() {
      pointer = null
      live.cancel()
    },
    busy: () => false,
    modelChanged() {
      live.resync()
      show()
    },
    preview() {
      const preview = emptyPreview()
      const m = pointer && marker(pointer)
      if (!m) return preview
      const view = effectMarkerView(
        { id: '', kind: m.kind, origin: m.origin, sizeFt: m.sizeFt, widthFt: m.widthFt ?? 5, rotation: m.rotation ?? 0, colour: '', label: '', hiddenFromPlayers: false },
        ctx.model().calibration.pixelsPerSquare,
      )
      preview.lines.push(m.kind === 'sphere' ? { points: [m.origin], closed: true, fill: true, radius: view.radiusPx } : { points: view.outline, closed: true, fill: true })
      preview.dots.push({ at: m.origin, radius: 4, style: 'solid' })
      preview.label = { text: `${m.label} ${m.sizeFt} ft`, at: pointer!.map }
      return preview
    },
  }
}
