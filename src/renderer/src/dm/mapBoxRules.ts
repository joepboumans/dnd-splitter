/** The gap between the Map's right-hand column and the Map's edge (px); styles.css sets the same on `.map-corner`. */
const SEND_BOX_MARGIN = 10
/** About the widest Map box (the Effect Marker's, ~415 px), plus a gap on each side of it (px). */
const MAP_BOX_WIDTH = 440
/** What "Use the default colour" adds to that (px). */
const DEFAULT_COLOUR_WIDTH = 140

/**
 * Whether the Map box (GLOSSARY) docks as a strip across the foot of the room between the panels: floating centred at the bottom it would reach the Map's
 * right-hand column (the Send box, and the Turn box above it, which can reach down to the Send box), so it needs the
 * column's room, as wide as its widest box is drawn now, on both sides. `picked`: it holds "Use the default colour".
 */
export function mapBoxDocks(mapWidth: number, cornerWidth: number, picked = false): boolean {
  return mapWidth < MAP_BOX_WIDTH + (picked ? DEFAULT_COLOUR_WIDTH : 0) + 2 * (cornerWidth + SEND_BOX_MARGIN)
}
