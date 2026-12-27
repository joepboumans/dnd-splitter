/** Where the Notes drawer sits (#299): docked on the right, or floating over the Map. An app setting, not Project data. */
export interface FloatRect {
  x: number
  y: number
  w: number
  h: number
}

export interface NotesPane {
  floating: boolean
  /** The floating window's place and size; null until it first pops out. */
  float: FloatRect | null
}

export const DEFAULT_NOTES_PANE: NotesPane = { floating: false, float: null }

/** Pixels from the app window's right edge where letting go of the floating window docks it. */
export const DOCK_EDGE = 32
const MIN_W = 360
const MIN_H = 240

/** How far left of the docked drawer the pointer pulls its header bar before the drawer pops out (#313). */
export const POP_OUT_PULL = 40

/** Whether dragging the docked drawer's header bar to `pointerX` pops it out over the Map. */
export function popsOut(pointerX: number, drawerLeft: number): boolean {
  return pointerX <= drawerLeft - POP_OUT_PULL
}

/** Whether letting go of the dragged floating window at `pointerX` docks it. */
export function docksOnDrop(pointerX: number, windowWidth: number): boolean {
  return pointerX >= windowWidth - DOCK_EDGE
}

/**
 * A floating window kept whole inside `view`, the app window or the room in it, no smaller than it can be used at (`least`), in
 * whole pixels. Where it doesn't fit, its top left stays in.
 */
export function clampFloat(rect: FloatRect, view: { x?: number; y?: number; width: number; height: number }, least = { w: MIN_W, h: MIN_H }): FloatRect {
  const { x: left = 0, y: top = 0 } = view
  const w = Math.round(Math.max(least.w, Math.min(rect.w, view.width)))
  const h = Math.round(Math.max(least.h, Math.min(rect.h, view.height)))
  const x = Math.round(Math.max(left, Math.min(rect.x, left + view.width - w)))
  const y = Math.round(Math.max(top, Math.min(rect.y, top + view.height - h)))
  return { x, y, w, h }
}

/** Where the window floats the first time it pops out: over the Map, right of centre. */
export function firstFloat(view: { width: number; height: number }): FloatRect {
  return clampFloat({ x: view.width * 0.4, y: 80, w: 640, h: view.height * 0.7 }, view)
}

/** The Notes layout read back from the settings file: anything missing or hand-edited badly becomes docked. */
export function usableNotesPane(saved: unknown): NotesPane {
  const pane = (saved ?? {}) as { floating?: unknown; float?: Partial<Record<keyof FloatRect, unknown>> | null }
  const f = pane.float
  const ok = !!f && (['x', 'y', 'w', 'h'] as const).every((k) => typeof f[k] === 'number' && Number.isFinite(f[k]))
  const float = ok ? { x: f.x as number, y: f.y as number, w: f.w as number, h: f.h as number } : null
  return { floating: pane.floating === true && float !== null, float }
}
