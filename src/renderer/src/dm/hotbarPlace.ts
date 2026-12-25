// Where the Hotbar (GLOSSARY), and what sits right above it, stands at the foot of the room between the panels. Pure.

/** The Hotbar's width with every tool in one row (px); styles.css gives what is above it the same width. */
export const HOTBAR_WIDTH = 489
/** The gap between the Hotbar and the room's edges (px); styles.css sets the same on `.hotbar-place`. */
const MARGIN = 10
/** What the Map's right-hand column takes: its widest box, the Fog Edge and Backdrop menu, and its margin (px). */
const CORNER = 310

/**
 * The middle of the Hotbar, in px from the left edge of `area`, the room between the panels: the middle of the window,
 * or as near as the panels allow. `beside`: there is also room for the Map's right-hand column (the Send box, and the
 * Turn box above it) next to it; else that column ends above the Hotbar. `docked` is what the detail window takes of
 * the area's left; without room beside the column it ends above the Hotbar too.
 */
export function hotbarPlace(windowWidth: number, area: { left: number; width: number }, docked = 0): { beside: boolean; middle: number } {
  const half = HOTBAR_WIDTH / 2
  const wanted = windowWidth / 2 - area.left
  const beside = area.width - docked >= MARGIN + HOTBAR_WIDTH + CORNER
  const from = (beside ? docked : 0) + MARGIN + half
  const to = area.width - half - (beside ? CORNER : MARGIN)
  // Too narrow for one row: it takes all the room there is.
  return { beside, middle: from > to ? area.width / 2 : Math.min(Math.max(wanted, from), to) }
}

/** The side padding that puts `middle` in the middle of what is left of a `width` px wide box. */
export function paddingAround(middle: number, width: number): { paddingLeft: number; paddingRight: number } {
  return { paddingLeft: MARGIN + Math.max(0, 2 * middle - width), paddingRight: MARGIN + Math.max(0, width - 2 * middle) }
}
