// The seam between the DM Screen's map view and its Tools. MapView owns the pixi scene and the DM's own view (pan,
// zoom); a Tool owns what a press, drag and release mean while it is active, and says what to preview. Tools never
// touch pixi, so they are tested with a fake context.
import type { Command, DmScreenModel, InProgressEffectMarker, Point, ShapeInput } from '../../../../core/types'
import type { Dispatch } from '../../../../shared/api'
import type { Selection } from '../selectTool'

/** What MapView tells the DM Screen's React state; Tools call these rather than holding that state. */
export interface MapViewCallbacks {
  /** A plain click on an Area (no drag) in the Select tool. `shift` means add/remove it from the selection. */
  onAreaClick(areaId: string, shift: boolean): void
  /** A double-click on an Area in the Select tool. */
  onAreaDoubleClick(areaId: string): void
  onEmptyClick(shift: boolean): void
  onMarkerSelect(markerId: string): void
  onShapeDrawn(shape: ShapeInput): void
  onMarkerPlaced(markerId: string): void
  onCalibrationPoints(points: Point[]): void
  onError(message: string): void
}

/** What a Tool can see and do. Getters, because the model and selection change while a Tool is active. */
export interface ToolContext {
  /** The DM Screen model. Tools only get input while there is a Map. */
  model(): DmScreenModel & { map: NonNullable<DmScreenModel['map']> }
  selection(): Selection
  /** Map pixels per screen pixel at the DM's current zoom, for hit radii and sizes that stay the same on screen. */
  screenPx(): number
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
}

/** What a Tool shows while it works, in Map pixels; MapView draws it in the Tool colour at a constant screen size. */
export interface Preview {
  /** 2 px lines; `fill` adds a translucent fill. A closed one with a `radius` is a circle around `points[0]`. */
  lines: { points: Point[]; closed: boolean; fill?: boolean; radius?: number }[]
  /** Dots whose `radius` is in screen pixels. `handle` is a draggable handle; `ring` an unfilled circle. */
  dots: { at: Point; radius: number; style: 'solid' | 'faint' | 'ring' | 'handle' }[]
  /** Grid calibration clicks, drawn as crosses in their own colour. */
  crosses: Point[]
  /** A size label next to the cursor. */
  label: { text: string; at: Point } | null
}

export const emptyPreview = (): Preview => ({ lines: [], dots: [], crosses: [], label: null })

/**
 * One DM Screen Tool. MapView gives it left-button input only while there is a Map; a fresh one is made each time the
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
  /** A right-click on the Map (no drag). Returns true when the Tool used it. */
  secondaryClick?(): boolean
  /** The mouse wheel over the Map. Returns true when the Tool used it, so the DM's view does not zoom. */
  wheel?(map: Point, delta: Point, shift: boolean): boolean
  /** Enter: finishes what is drawn. Returns whether it did. */
  finish?(): boolean
  /** Esc or a Tool change: drops everything in progress without committing it. */
  cancel(): void
  /**
   * The pointer was lost mid-press (the DM Screen lost focus, the pointer was cancelled), so the release may never
   * come: drops the drag but keeps what was clicked out so far. Without it, `cancel` is called.
   */
  endDrag?(): void
  /** Whether the Grid shows on the DM Screen while this Tool is active, even with the DM's grid overlay off. */
  readonly showsGrid?: boolean
  /** Something drawn, dragged or clicked out that Enter must not Send over. */
  busy(): boolean
  /** A new model arrived. */
  modelChanged?(): void
  preview(): Preview
  /** An Effect Marker being moved or resized, so the marker layer draws it as it would be if released now. */
  draggedMarker?(): InProgressEffectMarker | null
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
