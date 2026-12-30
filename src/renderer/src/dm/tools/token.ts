// Placing and moving Tokens (ADR-0010). Both preview where the Token would land, snapped as the Session will snap it.
import type { CreatureSize } from '../../../../core/library'
import { snapTokenCentre, tokenSquares } from '../../../../core/tokens'
import type { Calibration, Command, Point, TokenView } from '../../../../core/types'
import { emptyPreview, offGridFlag, pastDragThreshold, run, type MapTool, type MovingToken, type Placing, type PointerInput, type Preview, type ToolContext } from './context'

/** The circle a Token would cover with its centre near `p`, in Map pixels: snapped as the Session will snap it, or exactly at `p` Off-Grid. */
export const landingCircle = (p: Point, size: CreatureSize, calibration: Calibration, offGrid: boolean): { centre: Point; radius: number } => ({
  centre: offGrid ? p : snapTokenCentre(p, size, calibration),
  radius: (tokenSquares(size) * calibration.pixelsPerSquare) / 2,
})

/** That circle as a line of the preview. */
function landing(ctx: ToolContext, p: Point, size: CreatureSize, offGrid: boolean): Preview['lines'][number] {
  const { centre, radius } = landingCircle(p, size, ctx.model().calibration, offGrid)
  return { points: [centre], closed: true, radius }
}

/** Places one Token of a Stat Block at `at`: a click of Place Token, or its row dropped on the Map (#396). */
export const placeTokenCommand = ({ statBlock, tokenImage }: Placing, at: Point, offGrid: boolean): Command => ({ type: 'addToken', statBlock, ...(tokenImage ? { tokenImage } : {}), at, ...offGridFlag(offGrid) })

/**
 * Place Token: picked from a Stat Block in the Vault or Search all. Each click places one more Token of it, snapped to
 * the Grid or Off-Grid with Shift, until Esc. Dragging pans, as everywhere.
 */
export function placeTokenTool(ctx: ToolContext): MapTool {
  let pointer: PointerInput | null = null
  return {
    cursor: 'crosshair',
    press: () => false,
    move(input) {
      pointer = input
    },
    release() {},
    click(input) {
      const placing = ctx.placing()
      if (!placing) return
      void run(ctx, placeTokenCommand(placing, input.map, input.shift))
    },
    cancel() {
      pointer = null
    },
    busy: () => false,
    preview() {
      const preview = emptyPreview()
      const placing = ctx.placing()
      if (placing && pointer) preview.lines.push(landing(ctx, pointer.map, placing.statBlock.size, pointer.shift))
      return preview
    },
  }
}

/** Every Token under a point, top-most first, each at least a few screen pixels wide so a Tiny one is easy to hit. */
export function tokensAt(ctx: ToolContext, p: Point): TokenView[] {
  const minRadius = 6 * ctx.screenPx()
  const tokens = [...(ctx.model().tokens ?? [])].reverse()
  return tokens.filter((t) => Math.hypot(p.x - t.centre.x, p.y - t.centre.y) <= Math.max(t.diameterPx / 2, minRadius))
}

/** Dragging a Token in the Select tool: a drag moves it, and a click leaves it where it is. */
export class TokenDrag {
  private gesture: { token: TokenView; press: PointerInput; at: Point; shift: boolean; dragged: boolean } | null = null

  constructor(private readonly ctx: ToolContext) {}

  get active(): boolean {
    return !!this.gesture
  }

  /** Starts dragging a Token, pressed at `input`. */
  press(token: TokenView, input: PointerInput) {
    this.gesture = { token, press: input, at: token.centre, shift: input.shift, dragged: false }
  }

  move(input: PointerInput) {
    const g = this.gesture
    if (!g) return
    if (pastDragThreshold(g.press.screen, input.screen)) g.dragged = true
    if (!g.dragged) return
    g.at = { x: g.token.centre.x + input.map.x - g.press.map.x, y: g.token.centre.y + input.map.y - g.press.map.y }
    g.shift = input.shift
  }

  release(input: PointerInput) {
    const g = this.gesture
    this.gesture = null
    if (!g?.dragged) return
    void run(this.ctx, { type: 'moveToken', tokenId: g.token.id, to: g.at, ...offGridFlag(input.shift) })
  }

  cancel() {
    this.gesture = null
  }

  /** The Token being dragged and where it would land, snapped as the Session will snap it. */
  moving(): MovingToken | null {
    const g = this.gesture
    if (!g?.dragged) return null
    const { calibration } = this.ctx.model()
    return { tokenId: g.token.id, points: [g.token.centre, g.shift ? g.at : snapTokenCentre(g.at, g.token.size, calibration)] }
  }

  addPreview(preview: Preview) {
    const g = this.gesture
    if (g?.dragged) preview.lines.push(landing(this.ctx, g.at, g.token.size, g.shift))
  }
}
