// The seam between the DM View's map view and its Tools. MapView owns the pixi scene and the DM's own view (pan,
// zoom); a Tool owns what a press, drag and release mean while it is active, and says what to preview. Tools never
// touch pixi, so they are tested with a fake context.
import { snapToGrid } from '../../../../core/grid'
import type { StatBlock } from '../../../../core/library'
import type { Calibration, ClearingStroke, Command, DmViewModel, InProgressEffectMarker, Point, RulerView, ShapeInput } from '../../../../core/types'
import type { Dispatch } from '../../../../shared/api'
import type { PlacingEffect } from '../placeEffect'
import type { Selection } from '../selectTool'
import type { Picked } from './stackPick'

/** What MapView tells the DM View's React state; Tools call these rather than holding that state. */
export interface MapViewCallbacks {
  /** A plain click on an Area (no drag) in the Select tool. `shift` means add/remove it from the selection. */
  onAreaClick(areaId: string, shift: boolean): void
  /** A double-click on an Area in the Select tool. */
  onAreaDoubleClick(areaId: string): void
  onEmptyClick(shift: boolean): void
  onMarkerSelect(markerId: string): void
  /** A click (or press, when it is the only one there) on a Token in the Select tool. */
  onTokenSelect(tokenId: string): void
  /** That click ended without a drag, which a press does not know yet; on the selected Token too. */
  onTokenClick(tokenId: string): void
  /**
   * A click in the Select tool on more than one Token or Effect Marker: open the Stack picker with `items` (in the
   * order to list them) at `screen`, the pointer's canvas point.
   */
  onStackPicker(items: Picked[], screen: Point): void
  /** A right-click on a Token in the Select tool: open its menu (Move to Map) at `screen`, the pointer's canvas point. */
  onTokenMenu(tokenId: string, screen: Point): void
  onShapeDrawn(shape: ShapeInput): void
  /** An Effect Marker tool placed a marker; `keepTool` when Alt was held at release, so the tool stays active. */
  onMarkerPlaced(markerId: string, keepTool: boolean): void
  /** The Place Area tool dropped its Effect Marker. */
  onAreaPlaced(markerId: string): void
  /** Pin on Map pinned its Note. */
  onNotePinned(): void
  /** The Ruler tool measured a distance. */
  onRulerPlaced(): void
  /** A press on the Ruler in the Select tool. */
  onRulerSelect(): void
  /** A press on a Map Piece in the Map Pieces tool. */
  onMapPieceSelect(mapPieceId: string): void
  onCalibrationPoints(points: Point[]): void
  onError(message: string): void
}

/** The Stat Block the DM picked in the Vault or Search all to place Tokens of, with its Token Image (WebP) if it has one ready. */
export interface Placing {
  statBlock: StatBlock
  tokenImage?: Uint8Array
}

/** What a Tool can see and do. Getters, because the model and selection change while a Tool is active. */
export interface ToolContext {
  /** The DM View model. Tools only get input while there is a Map. */
  model(): DmViewModel & { map: NonNullable<DmViewModel['map']> }
  selection(): Selection
  /** Map pixels per screen pixel at the DM's current zoom, for hit radii and sizes that stay the same on screen. */
  screenPx(): number
  /** What the Place Token tool places, or null when no Stat Block is picked. */
  placing(): Placing | null
  /** The Note, image or Story Board, by its path, that Pin on Map pins, or null when none is picked. */
  pinning(): string | null
  /** What the Place Area tool places, or null when nothing is picked. */
  placingEffect(): PlacingEffect | null
  /** The Fog brush's radius in feet (ADR-0030). */
  fogBrushFt(): number
  /** Sends a command to the Session as is; see `run` for one whose failure the DM should hear about. */
  dispatch: Dispatch
  callbacks: MapViewCallbacks
  /** Redraws after something a Tool finished on its own, such as a commit resolving. */
  refresh(): void
}

/** A pointer event in Map pixels, with its screen position for drag thresholds. */
export interface PointerInput {
  map: Point
  screen: Point
  shift: boolean
  alt: boolean
}

/** What a Tool shows while it works, in Map pixels; MapView draws it in the Theme's selection colour at a constant screen size. */
export interface Preview {
  /**
   * 2 px lines. A closed one with a `radius` is a circle around `points[0]`. `path` draws an open one as a
   * Path: dashed, with an arrowhead at its end; its dashes start `clear` Map pixels from its start, at the Token's edge.
   */
  lines: { points: Point[]; closed: boolean; radius?: number; path?: { clear: number } }[]
  /** Dots whose `radius` is in screen pixels. `handle` is a draggable handle; `ring` an unfilled circle. */
  dots: { at: Point; radius: number; style: 'solid' | 'faint' | 'ring' | 'handle' }[]
  /** Grid calibration clicks, drawn as crosses in their own colour. */
  crosses: Point[]
  /** A size label next to the cursor. */
  label: { text: string; at: Point } | null
  /** Drawn in the fog-back colour: the Fog tool with Shift held. */
  fogBack?: true
}

export const emptyPreview = (): Preview => ({ lines: [], dots: [], crosses: [], label: null })

/**
 * One DM View Tool. MapView gives it left-button input only while there is a Map; a fresh one is made each time the
 * DM picks a Tool, so it starts with nothing in progress.
 */
export interface MapTool {
  readonly cursor: 'pointer' | 'move' | 'crosshair'
  /** A left-button press. Returns false to let MapView pan the DM's view instead. */
  press(input: PointerInput): boolean
  /** Every pointer move, pressed or not. */
  move(input: PointerInput): void
  /** Releases a press this Tool took. */
  release(input: PointerInput): void
  /** A pan this Tool declined that ended without moving: a plain click on the Map. */
  click?(input: PointerInput): void
  doubleClick?(map: Point): void
  /** Right-click (no drag) or Backspace: takes back the last thing clicked out. Returns whether it did. */
  takeBack?(): boolean
  /**
   * A right-click (no drag) that took nothing back: opens the menu of what is under it, or turns the Map Piece there.
   * Returns whether it did.
   */
  contextMenu?(input: PointerInput): boolean
  /** The right button pressed while dragging: turns what is dragged. */
  turnDragged?(): void
  /** Ctrl+Z: takes back the last step of what is being drawn instead of undoing in the Session. Returns whether it did. */
  undoDraft?(): boolean
  /** The mouse wheel over the Map. Returns true when the Tool used it, so the DM's view does not zoom. */
  wheel?(map: Point, delta: Point, shift: boolean): boolean
  /** Enter: finishes what is drawn. Returns whether it did. */
  finish?(): boolean
  /** Esc or a Tool change: drops everything in progress without committing it. */
  cancel(): void
  /**
   * The pointer was lost mid-press (the DM View lost focus, the pointer was cancelled), so the release may never
   * come: drops the drag but keeps what was clicked out so far. Without it, `cancel` is called.
   */
  endDrag?(): void
  /** Whether the Grid shows on the DM View while this Tool is active, even with the DM's grid overlay off. */
  readonly showsGrid?: boolean
  /** Something drawn, dragged or clicked out that Enter must not Send over. */
  busy(): boolean
  /** A new model arrived. */
  modelChanged?(): void
  preview(): Preview
  /**
   * An Effect Marker being moved, resized or newly placed, so the marker layer draws it as it would be if released now:
   * a new one as its placer.
   */
  draggedMarker?(): InProgressEffectMarker | null
  /** The Ruler being dragged, drawn instead of the model's. Null when none is. */
  draggedRuler?(): RulerView | null
  /**
   * The Token being dragged or given a Path, and the route it would take if let go or finished now, from where it is,
   * so the movement readout can measure it (ADR-0026). Null when none is.
   */
  movingToken?(): MovingToken | null
  /** The Fog tool's stroke being drawn, so the Fog shows it as if let go now (ADR-0030). Null when none is. */
  draftClearing?(): ClearingStroke | null
}

/** A Token on the move: its id and its route in Map pixels, starting where it is. */
export interface MovingToken {
  tokenId: string
  points: Point[]
}

/** Sends a command and tells the DM if the Session refused it. Resolves to the id it created, if any. */
export async function run(ctx: ToolContext, command: Command): Promise<string | undefined> {
  const response = await ctx.dispatch(command)
  if (!response.ok) {
    ctx.callbacks.onError(response.error)
    return undefined
  }
  return response.result.createdId
}

export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y
}

/** How far the pointer moves (screen pixels) before a press counts as a drag rather than a click. */
export const DRAG_THRESHOLD_PX = 4

/** Whether the pointer has moved from `start` (screen pixels) far enough to be a drag. */
export function pastDragThreshold(start: Point, screen: Point): boolean {
  return Math.hypot(screen.x - start.x, screen.y - start.y) > DRAG_THRESHOLD_PX
}

/** The Off-Grid flag for a command: present only when set, so commands without Shift stay as they were. */
export function offGridFlag(on: boolean): { offGrid?: true } {
  return on ? { offGrid: true } : {}
}

/**
 * Dragging one point (a Shape corner, an Effect Marker's Origin) by the pointer. A press that does not pass the drag
 * threshold is a click and leaves the point where it is, Off-Grid or not. Once dragged, the point snaps with `snap`
 * (Grid intersections unless given another, such as half-Square points for an Effect Marker's Origin), or with Shift
 * stays Off-Grid where it is dragged; Shift is read on every move and again at release.
 */
export class PointDrag {
  private dragged = false
  private moved: Point
  /** Where the point is: snapped, or Off-Grid as dragged with Shift. */
  at: Point
  offGrid = false

  constructor(
    private readonly start: Point,
    private readonly press: PointerInput,
    private readonly snap: (p: Point, calibration: Calibration) => Point = snapToGrid,
  ) {
    this.moved = this.at = start
  }

  /** Whether the press has become a drag, so releasing it moves the point. */
  get isDrag(): boolean {
    return this.dragged
  }

  move(input: PointerInput, calibration: Calibration) {
    if (pastDragThreshold(this.press.screen, input.screen)) this.dragged = true
    if (!this.dragged) return
    this.moved = { x: this.start.x + input.map.x - this.press.map.x, y: this.start.y + input.map.y - this.press.map.y }
    this.place(input.shift, calibration)
  }

  /** At release: what Shift says now wins, even without a move since it changed. */
  release(input: PointerInput, calibration: Calibration) {
    if (this.dragged) this.place(input.shift, calibration)
  }

  private place(shift: boolean, calibration: Calibration) {
    this.offGrid = shift
    this.at = shift ? this.moved : this.snap(this.moved, calibration)
  }
}
