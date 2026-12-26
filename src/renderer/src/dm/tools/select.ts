import type { Point } from '../../../../core/types'
import { markerContains } from '../../render/geometry'
import { areaAt } from '../areaHit'
import { emptyPreview, pastDragThreshold, type MapTool, type PointerInput, type ToolContext } from './context'
import { MarkerDrag } from './markerDrag'
import { RulerDrag } from './ruler'
import { matchPicked, pickAt, type ClickPick, type Picked } from './stackPick'
import { TokenDrag, tokensAt } from './token'

/** A press on a Token or Effect Marker: dragging the top-most one at once, and what a click there would pick. */
interface StackPress {
  dragging: Picked
  pick: NonNullable<ClickPick>
  press: PointerInput
  dragged: boolean
}

/**
 * Select: a click selects an Area, Token or Effect Marker (Shift adds or removes Areas), a double-click reveals or hides
 * an Area, dragging a Token or Effect Marker moves it, a selected marker's handles resize and turn it, and dragging
 * anywhere else pans. Tokens win over Effect Markers; Alt passes over Tokens to the markers under them. A click on
 * more than one opens the Stack picker (see `pickAt`). A right-click on a Token opens its menu. The Ruler's line lies
 * between the two: under Tokens, over Effect Markers; it moves by its line, and once selected by its ends.
 */
export function selectTool(ctx: ToolContext): MapTool {
  const drag = new MarkerDrag(ctx)
  const tokenDrag = new TokenDrag(ctx)
  const rulerDrag = new RulerDrag(ctx)
  let stack: StackPress | null = null

  /** Every Effect Marker under a point, top-most first; its Origin dot counts at a constant size on screen. */
  const markersAt = (p: Point) => [...ctx.model().effectMarkers].reverse().filter((m) => markerContains(m, p, 10 * ctx.screenPx()))
  /** The Area under a point; see `areaAt` in areaHit.ts for which one wins. */
  const areaUnder = (p: Point) => areaAt(ctx.model().areas, p, ctx.selection().areaIds, ctx.model().map)
  const select = (item: Picked) => matchPicked(item, { token: (id) => ctx.callbacks.onTokenSelect(id), marker: (id) => ctx.callbacks.onMarkerSelect(id) })

  /** A press on what is on the Map, handles aside. */
  const pressThings = (input: PointerInput): boolean => {
    const tokens = tokensAt(ctx, input.map)
    if ((input.alt || tokens.length === 0) && rulerDrag.hit(input.map)) {
      rulerDrag.pressLine(input)
      ctx.callbacks.onRulerSelect()
      return true
    }
    const markers = markersAt(input.map)
    const pick = pickAt({ tokens: tokens.map((t) => t.id), markers: markers.map((m) => m.id) }, input.alt)
    if (!pick) return false
    // The top-most of the kind clicked for is dragged at once; a lone one is selected at once too.
    const token = !input.alt ? tokens[0] : undefined
    const dragging: Picked = token ? { kind: 'token', id: token.id } : { kind: 'marker', id: markers[0].id }
    if (token) tokenDrag.press(token, input)
    else drag.pressMarker(dragging.id, input)
    if ('pick' in pick) select(pick.pick)
    stack = { dragging, pick, press: input, dragged: false }
    return true
  }

  return {
    cursor: 'pointer',
    press(input) {
      // A handle wins over the marker body: a cone's or cube's far end is inside its outline.
      return drag.pressHandle(input) || rulerDrag.pressEnd(input) || pressThings(input)
    },
    move(input) {
      if (rulerDrag.active) return rulerDrag.move(input)
      if (stack && !stack.dragged && pastDragThreshold(stack.press.screen, input.screen)) {
        stack.dragged = true
        if ('picker' in stack.pick) select(stack.dragging)
      }
      if (tokenDrag.active) tokenDrag.move(input)
      else drag.move(input)
    },
    release(input) {
      if (rulerDrag.active) {
        // The selected Ruler's end often lies on the Token measured to: a click there, not a drag, picks the Token.
        if (rulerDrag.release(input) || input.alt || tokensAt(ctx, input.map).length === 0) return
        pressThings(input)
      }
      if (tokenDrag.active) tokenDrag.release(input)
      else drag.release(input)
      const pressed = stack
      stack = null
      if (!pressed || pressed.dragged) return
      if ('picker' in pressed.pick) ctx.callbacks.onStackPicker(pressed.pick.picker, input.screen)
      else if (pressed.pick.pick.kind === 'token') ctx.callbacks.onTokenClick(pressed.pick.pick.id)
    },
    click(input) {
      const area = areaUnder(input.map)
      if (area) ctx.callbacks.onAreaClick(area, input.shift)
      else ctx.callbacks.onEmptyClick(input.shift)
    },
    contextMenu(input) {
      const token = tokensAt(ctx, input.map)[0]
      if (!token) return false
      ctx.callbacks.onTokenSelect(token.id)
      ctx.callbacks.onTokenMenu(token.id, input.screen)
      return true
    },
    doubleClick(p) {
      if (rulerDrag.hit(p) || markersAt(p).length > 0 || tokensAt(ctx, p).length > 0) return
      const area = areaUnder(p)
      if (area) ctx.callbacks.onAreaDoubleClick(area)
    },
    cancel() {
      stack = null
      drag.cancel()
      tokenDrag.cancel()
      rulerDrag.cancel()
    },
    busy: () => drag.active || tokenDrag.active || rulerDrag.active,
    modelChanged() {
      drag.modelChanged()
      rulerDrag.modelChanged()
    },
    preview() {
      const preview = emptyPreview()
      drag.addPreview(preview)
      tokenDrag.addPreview(preview)
      rulerDrag.addPreview(preview)
      return preview
    },
    draggedMarker: () => drag.inProgress(),
    draggedRuler: () => rulerDrag.view,
    movingToken: () => tokenDrag.moving(),
  }
}
