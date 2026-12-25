// Whether a spell needs concentration, from the duration a Character Sheet gives it (#442). Pure.

/** Rounds in what the sheet writes in rounds or minutes; anything longer has no end of its own, as for a Spell's. */
const ROUNDS_PER = { r: 1, m: 10 }

/**
 * The concentration in a duration such as "Conc, 1 min" or "Concentration, up to 1 minute", for `rounds` Rounds when that
 * is plainly in rounds or minutes, else with no end ("Conc, 1 h"); null when it needs none.
 */
export function sheetConcentration(duration: string | null): { rounds?: number } | null {
  const written = duration?.trim().match(/^conc(?:entration)?\b[\s,.:]*(.*)$/i)?.[1]
  if (written === undefined) return null
  // Not "1 min/SL", which depends on the slot; at most 4 digits, as the sheet comes from a file.
  const span = /^(?:up to\s+)?(\d{1,4})\s*(rnds?|rounds?|mins?|minutes?)\b(?!\s*[/+])/i.exec(written)
  const rounds = span ? Number(span[1]) * ROUNDS_PER[span[2][0].toLowerCase() as 'r' | 'm'] : 0
  return rounds ? { rounds } : {}
}
