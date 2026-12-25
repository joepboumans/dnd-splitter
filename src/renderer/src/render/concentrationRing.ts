// The Concentration ring's geometry (issue #192): pure numbers in Map px, so both screens and the tests agree on
// where the rings round a Token sit. `TokenLayer` draws from them.

/** The one Concentration blue, on both screens and in every Theme: Themes never colour meaningful marks. */
export const CONCENTRATION_BLUE = 0x24489a
/** The same blue for CSS, as on the Turn Order Strip's Concentrating symbol. */
export const CONCENTRATION_BLUE_CSS = '#24489a'

/** The word written twice along the ring. */
export const CONCENTRATION_WORD = 'CONCENTRATION'
/** One full turn of the ring, in ms, clockwise. */
export const CONCENTRATION_TURN_MS = 20_000

/** A ring round the Token's centre: its centre-line radius and its stroke width, in Map px. */
export interface RingAt {
  at: number
  width: number
}

/** Where the rings round a Token sit, inside out: the HP ring (DM only), the Concentration ring, the turn halo. */
export interface MarkRings {
  hp?: RingAt
  /** The blue band; its white outline under it is `outline` wide. */
  concentration?: RingAt & { outline: number }
  halo: RingAt
}

/** The width a Token of radius `r` gives its thinnest lines; the rings round it are sized and spaced by it. */
export const edgeWidth = (r: number) => Math.max(1.5, r * 0.08)

/**
 * The rings round a Token of radius `r`: the Concentration ring sits a gap outside what is drawn already (the HP
 * ring on the DM View, else the Token edge), and the turn halo stays outermost, moving out past it by the same gap.
 */
export function markRings(r: number, shown: { hpRing: boolean; concentrating: boolean }): MarkRings {
  const ring = edgeWidth(r)
  const gap = ring * 0.6
  const rings: MarkRings = { halo: { at: r + ring * (shown.hpRing ? 4 : 1.8), width: Math.max(2.5, ring * 1.6) } }
  let edge = r + ring / 2
  if (shown.hpRing) {
    rings.hp = { at: r + ring * 1.5, width: Math.max(2, ring * 1.4) }
    edge = rings.hp.at + rings.hp.width / 2
  }
  if (shown.concentrating) {
    const width = Math.max(5, r * 0.26)
    const outline = width + Math.max(1, ring * 0.5)
    const at = edge + gap + width / 2
    rings.concentration = { at, width, outline }
    rings.halo.at = at + outline / 2 + gap + rings.halo.width / 2
  }
  return rings
}

/** A Combatant's marks, as far as they say which rings its Token has. */
interface RingedBy {
  hp?: unknown
  concentrating?: unknown
  active: boolean
}

/** How far the dark edge of the turn ring reaches past it (#426). */
export const turnEdge = (halo: RingAt) => halo.width * 0.35

/** How far from the centre of a Token of radius `r` its outermost ring reaches, its dark edge included but not its points. */
export function ringsReach(r: number, marks: RingedBy | undefined): number {
  if (!marks) return r
  const { hp, concentration, halo } = markRings(r, { hpRing: 'hp' in marks, concentrating: !!marks.concentrating })
  if (marks.active) return halo.at + halo.width / 2 + turnEdge(halo)
  if (concentration) return concentration.at + concentration.outline / 2
  return hp ? hp.at + hp.width / 2 : r
}

/** One letter on the ring: the angle of its middle (radians, clockwise from the right), the arc it takes, and how
 * much it is squeezed sideways to fit. */
export interface RingLetter {
  angle: number
  arc: number
  squeeze: number
}

/**
 * The word twice along a ring of radius `at`, from its letters' widths (Map px, spacing included): centred on top of
 * the ring and underneath it, each letter along the curve. Where the two words would not fit round the ring, the
 * letters are squeezed so each word keeps under 90% of its half rather than overlap.
 */
export function ringWords(at: number, widths: number[]): RingLetter[] {
  const natural = widths.reduce((a, b) => a + b, 0) / at
  const span = Math.min(natural, Math.PI * 0.9)
  const squeeze = natural > 0 ? span / natural : 1
  return [-Math.PI / 2, Math.PI / 2].flatMap((centre) => {
    let from = centre - span / 2
    return widths.map((width) => {
      const arc = (width / at) * squeeze
      const letter = { angle: from + arc / 2, arc, squeeze }
      from += arc
      return letter
    })
  })
}
