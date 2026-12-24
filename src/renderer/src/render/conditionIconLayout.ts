// Where Condition Icons sit round a Token (issue #193, ADR-0032): pure numbers in Map px, in the upright frame of the
// Token Label, so both screens and the tests agree. `TokenLayer` draws from them.

/** An icon's diameter as a share of the Token's radius. */
export const ICON_SHARE = 0.42
/** No icon is drawn smaller than this on screen, at the current view scale. */
export const MIN_ICON_SCREEN_PX = 18
/** Neighbouring icons' centres are this many icon diameters apart along the arc. */
const ARC_SPACING = 1.12
/** A second row sits this many icon diameters further out than the first. */
const ROW_SPACING = 1.05

export interface IconRound {
  /** The Token's radius. */
  r: number
  /** The outer edge of the outermost mark drawn so far: the HP ring on the DM Screen, the Token edge on the Table View window. */
  edge: number
  /** The Concentration ring's centre-line radius, when it has one: icons are centred on it. */
  ringAt?: number
  /** Screen px per Map px. */
  viewScale: number
  /** Map px per Square. */
  square: number
  /** The Condition Icon size: the least an icon's diameter is, as a share of a Square (#206). */
  size: number
}

/**
 * `count` icons round a Token: each `diameter` across (`0.42` of its radius, but at least the Condition Icon size and
 * 18 screen px), centred on the Concentration ring or else just outside `edge`.
 * The first is at the top; the next ones alternate right and left of it down both sides, `1.12` icons apart. Once a
 * full circle is used, the next ones start a second row the same way, `1.05` icons further out.
 */
export function conditionIconLayout(count: number, round: IconRound): { diameter: number; places: { x: number; y: number }[] } {
  const diameter = Math.max(round.r * ICON_SHARE, round.size * round.square, MIN_ICON_SCREEN_PX / round.viewScale)
  const places: { x: number; y: number }[] = []
  let radius = round.ringAt ?? round.edge + diameter / 2
  while (places.length < count) {
    const step = (diameter * ARC_SPACING) / radius
    const fit = Math.max(1, Math.floor((2 * Math.PI) / step + 1e-9))
    const here = Math.min(fit, count - places.length)
    for (let k = 0; k < here; k++) {
      // 0, +1, -1, +2, -2, …: right of the top first (clockwise on screen), then left.
      const j = k % 2 ? (k + 1) / 2 : -k / 2
      const angle = -Math.PI / 2 + j * step
      places.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius })
    }
    radius += diameter * ROW_SPACING
  }
  return { diameter, places }
}
