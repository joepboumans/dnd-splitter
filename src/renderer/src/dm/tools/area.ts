// Place Area: an Effect Marker picked from a Stat Block action, a Spell or a PC's Combat options (ADR-0013). Cones and
// lines start at the caster's Token and point at the mouse; all else, and everything without such a Token, follows the
// mouse. Players watch its placer live (ADR-0008) until a click drops it.
import { markerFromAreaEffect, placeAreaEffect } from '../../../../core/areaEffects'
import type { EffectMarkerInput } from '../../../../core/types'
import { emptyPreview, type MapTool, type PointerInput, type ToolContext } from './context'
import { LiveMarkerDrag } from './liveMarkerDrag'

export function placeAreaTool(ctx: ToolContext): MapTool {
  const live = new LiveMarkerDrag(ctx.dispatch, (message) => ctx.callbacks.onError(message))
  let pointer: PointerInput | null = null
  /** Clicked: until the DM Screen leaves this Tool, the mouse must not show a second placer or place again. */
  let dropped = false

  /** The Effect Marker a click at `input` would place, or null when nothing is picked. */
  function marker(input: PointerInput): EffectMarkerInput | null {
    const placing = ctx.placingEffect()
    if (!placing) return null
    const { tokens, calibration } = ctx.model()
    const caster = tokens.find((t) => t.id === placing.casterTokenId) ?? null
    const placement = placeAreaEffect(placing.effect, input.map, caster, calibration, input.shift)
    return markerFromAreaEffect(placing.effect, placement, caster ? { tokenId: caster.id } : placing.casterPcId ? { pcId: placing.casterPcId } : undefined)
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
      if (dropped) return
      pointer = input
      show()
    },
    release() {},
    click(input) {
      const m = dropped ? null : marker(input)
      if (!m) return
      pointer = null
      dropped = true
      void live.commit({ marker: m }).then((id) => {
        dropped = !!id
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
      preview.label = { text: `${m.label} ${m.sizeFt} ft`, at: pointer!.map }
      return preview
    },
    draggedMarker() {
      const m = pointer && marker(pointer)
      return m && { marker: m }
    },
  }
}
