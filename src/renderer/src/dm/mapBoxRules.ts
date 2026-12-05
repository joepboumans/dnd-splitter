/** The Send box's gap to the Map's edge (px); styles.css sets the same on `.map-corner`. */
const SEND_BOX_MARGIN = 10
/** About the widest Map box (the Effect Marker's, ~415 px), plus a gap on each side of it (px). */
const MAP_BOX_WIDTH = 440

/**
 * Whether the Map box (GLOSSARY) docks as a strip under the Map: floating centred at the bottom it would reach the Send
 * box in the bottom-right corner, so it needs the Send box's room, as wide as it is drawn now, on both sides.
 */
export function mapBoxDocks(mapWidth: number, sendBoxWidth: number): boolean {
  return mapWidth < MAP_BOX_WIDTH + 2 * (sendBoxWidth + SEND_BOX_MARGIN)
}
