// Where the Hotbar (GLOSSARY), and what sits right above it, stands at the foot of the room between the panels. Pure.

/** The Hotbar's width with every tool in one row (px); what is above it gets the same width where there is room. */
export const HOTBAR_WIDTH = 489
/** The gap between a panel and the edges of the room it is in (px); styles.css sets the same on `.hotbar-place` and `.map-corner`. */
export const MARGIN = 10
/** The least width of what is above the Hotbar (px): its controls need it. */
const MIN_OPTIONS = 280
/** The least room they need between the panels at both sides (px), margins included. */
export const OPTIONS_ROOM = MIN_OPTIONS + 2 * MARGIN
/** What the Send box takes at the right with its longest texts, and a margin on both sides (px). */
const CORNER = 426

/**
 * The middle of the Hotbar, in px from the left edge of `area`, the room between the panels: the middle of the window,
 * or as near as the panels allow. `beside`: there is also room for the Send box next to
 * it; else the Dock's column, with the Send box at its foot, ends above the Hotbar.
 */
export function hotbarPlace(windowWidth: number, area: { left: number; width: number }): { beside: boolean; middle: number } {
  const half = HOTBAR_WIDTH / 2
  const wanted = windowWidth / 2 - area.left
  const beside = area.width >= MARGIN + HOTBAR_WIDTH + CORNER
  const from = MARGIN + half
  const to = area.width - half - (beside ? CORNER : MARGIN)
  // Too narrow for one row: it takes all the room there is.
  return { beside, middle: from > to ? area.width / 2 : Math.min(Math.max(wanted, from), to) }
}

/**
 * Where a tool's options or a Map box stand above a Hotbar with its middle at `middle`, in a `width` px wide room of which
 * what is open under the Dock takes `under` px at the right: over that middle, or as near as fits, and narrower where it must, clear of
 * the Send box too. `beside` is false where that is not possible: then the Dock's column, with the Send box, ends above them.
 * What is under the Dock leaves them their room (`widestPanels` in panelArrangement.ts); only in a window too small for that do they
 * reach out to the left.
 */
export function optionsPlace(middle: number, width: number, under: number): { beside: boolean; left: number; width: number } {
  const besideSendBox = width - CORNER + MARGIN
  const beside = besideSendBox >= MIN_OPTIONS + 2 * MARGIN
  const room = Math.min(width - under, beside ? besideSendBox : width)
  const wide = Math.max(MIN_OPTIONS, Math.min(HOTBAR_WIDTH, room - 2 * MARGIN))
  return { beside, left: Math.min(Math.max(middle - wide / 2, MARGIN), room - MARGIN - wide), width: wide }
}

/** The side padding that puts `middle` in the middle of what is left of a `width` px wide box. */
export function paddingAround(middle: number, width: number): { paddingLeft: number; paddingRight: number } {
  return { paddingLeft: MARGIN + Math.max(0, 2 * middle - width), paddingRight: MARGIN + Math.max(0, width - 2 * middle) }
}
