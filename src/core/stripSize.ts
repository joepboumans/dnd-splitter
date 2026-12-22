// The Turn Order Strip's sizes (ADR-0014). Apart from turnOrderStrip.ts so types.ts can take the type from here.

/** The steps the Turn Order Strip can be grown by, on top of Table Scale, so players at the table can read it. */
export const STRIP_SIZES = [1, 1.5, 2, 2.5, 3] as const

export type StripSize = (typeof STRIP_SIZES)[number]

