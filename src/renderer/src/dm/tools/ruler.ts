// The Ruler (R): measures a distance on the Map, live on both screens. Its tool drags one out; Select changes it.
import { distanceToSegment } from '../../../../core/geometry'
import { rulerView } from '../../../../core/ruler'
import type { Command, Point, RulerInput, RulerPoint, RulerView } from '../../../../core/types'
import { emptyPreview, offGridFlag, pastDragThreshold, run, samePoint, type MapTool, type PointerInput, type Preview, type ToolContext } from './context'

interface Gesture {
  /** Dragging a new one out, one of its ends, or its line, which moves all of it. */
  kind: 'create' | 'a' | 'b' | 'line'
  press: PointerInput
  mapId: string
  /** The Ruler there was at the press, which Esc puts back. */
  before: RulerView | null
  dragged: boolean
  /** The Ruler if let go now; null when that would change nothing. */
  now: RulerView | null
}

/** Every Ruler drag, shared by the Ruler and Select tools: players watch it live, and releasing leaves it there. */
export class RulerDrag {
  private gesture: Gesture | null = null
  /** The Ruler let go, drawn until the Session has it. */
  private settling: RulerView | null = null
  /** The last update meant for players in this drag. */
  private lastKey: string | null = null
  /** The update to send once the one on its way is answered: only the latest counts. */
  private next: Command | null = null
  private sending = false

  constructor(private readonly ctx: ToolContext) {}

  get active(): boolean {
    return this.gesture !== null
  }

  /** The Ruler as dragged, to draw instead of the model's; null when the model's is right. */
  get view(): RulerView | null {
    return this.gesture?.now ?? this.settling
  }

  pressCreate(input: PointerInput) {
    this.start('create', input)
  }

  /** Starts dragging the end of the selected Ruler under the pointer, if there is one. */
  pressEnd(input: PointerInput): boolean {
    const radius = 10 * this.ctx.screenPx()
    const ruler = this.ctx.selection().ruler ? this.current() : null
    const end = ruler && (['b', 'a'] as const).find((k) => Math.hypot(ruler[k].x - input.map.x, ruler[k].y - input.map.y) <= radius)
    if (!end) return false
    this.start(end, input)
    return true
  }

  pressLine(input: PointerInput) {
    this.start('line', input)
  }

  /** Whether the Ruler's line is under a point. */
  hit(p: Point): boolean {
    const ruler = this.current()
    return !!ruler && distanceToSegment(p, ruler.a, ruler.b) <= 10 * this.ctx.screenPx()
  }

  move(input: PointerInput) {
    const g = this.gesture
    if (!g) return
    if (pastDragThreshold(g.press.screen, input.screen)) g.dragged = true
    if (!g.dragged) return
    const view = rulerView(this.dragged(g, input), this.ctx.model().calibration)
    g.now = samePoint(view.a, view.b) ? null : view
    if (g.now || this.lastKey) this.show(g.now ? { ...setRuler(g.mapId, g.now), dragging: true } : restored(g))
  }

  /** Leaves the Ruler where it is dragged. Returns false for a click, which changes nothing. */
  release(input: PointerInput): boolean {
    this.move(input)
    const g = this.gesture
    if (!g?.now) {
      this.cancel()
      return !!g?.dragged
    }
    const settled = (this.settling = g.now)
    this.gesture = this.next = this.lastKey = null
    void run(this.ctx, setRuler(g.mapId, settled)).then(() => {
      if (this.settling === settled) this.settling = null
      if (g.kind === 'create') this.ctx.callbacks.onRulerPlaced()
      this.ctx.refresh()
    })
    return true
  }

  /** Drops the drag: the Ruler there was before is back. */
  cancel() {
    const g = this.gesture
    // The Session answers in order, so with nothing left to send this is the last word.
    if (g && this.lastKey) void this.ctx.dispatch(restored(g))
    this.gesture = this.next = this.lastKey = null
  }

  /** Another Map opened mid-drag (such as by an Undo): its Ruler is gone, so there is nothing to put back. */
  modelChanged() {
    if (this.gesture && this.ctx.model().map?.id !== this.gesture.mapId) this.gesture = this.next = this.lastKey = null
  }

  /** Adds the selected Ruler's handles, following it while it is dragged. */
  addPreview(preview: Preview) {
    const ruler = this.ctx.selection().ruler ? (this.view ?? this.current()) : null
    if (ruler) for (const { x, y } of [ruler.a, ruler.b]) preview.dots.push({ at: { x, y }, radius: 6, style: 'handle' })
  }

  private current(): RulerView | null {
    return this.settling ?? this.ctx.model().ruler
  }

  private start(kind: Gesture['kind'], press: PointerInput) {
    this.gesture = { kind, press, mapId: this.ctx.model().map.id, before: this.current(), dragged: false, now: null }
  }

  /** The Ruler with the pointer at `input`. Shift frees what is dragged; an end not dragged stays as it is. */
  private dragged({ kind, press, before }: Gesture, input: PointerInput): RulerInput {
    if (kind === 'create' || !before) return { a: { ...press.map, ...offGridFlag(press.shift) }, b: { ...input.map, ...offGridFlag(input.shift) } }
    const by = { x: input.map.x - press.map.x, y: input.map.y - press.map.y }
    if (kind !== 'line') return { ...before, [kind]: { x: before[kind].x + by.x, y: before[kind].y + by.y, ...offGridFlag(input.shift) } }
    // Whole Squares keep each end as it is, on its Square or free, so the distance stays the same.
    const { pixelsPerSquare } = this.ctx.model().calibration
    const step = (v: number) => (input.shift ? v : Math.round(v / pixelsPerSquare) * pixelsPerSquare)
    const moved = (p: RulerPoint): RulerPoint => ({ x: p.x + step(by.x), y: p.y + step(by.y), ...offGridFlag(input.shift || !!p.offGrid) })
    return { a: moved(before.a), b: moved(before.b) }
  }

  /** Shows players the drag, one update at a time, so a slow answer never leaves a queue behind the pointer. */
  private show(command: Command) {
    const key = JSON.stringify(command)
    if (key === this.lastKey) return
    this.lastKey = key
    this.next = command
    if (!this.sending) void this.sendNext()
  }

  private async sendNext() {
    this.sending = true
    while (this.next) {
      const command = this.next
      this.next = null
      await this.ctx.dispatch(command)
    }
    this.sending = false
  }
}

function setRuler(mapId: string, { a, b }: RulerInput): Extract<Command, { type: 'setRuler' }> {
  return { type: 'setRuler', mapId, ruler: { a, b } }
}

function restored({ mapId, before }: Gesture): Command {
  return before ? setRuler(mapId, before) : { type: 'clearRuler' }
}

/** The Ruler tool: drag from one Square to another; a click measures nothing. Then it is back to Select. */
export function rulerTool(ctx: ToolContext): MapTool {
  const drag = new RulerDrag(ctx)
  return {
    cursor: 'crosshair',
    press(input) {
      drag.pressCreate(input)
      return true
    },
    move: (input) => drag.move(input),
    release: (input) => void drag.release(input),
    cancel: () => drag.cancel(),
    busy: () => drag.active,
    modelChanged: () => drag.modelChanged(),
    preview: emptyPreview,
    draggedRuler: () => drag.view,
  }
}
