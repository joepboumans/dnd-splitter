// What the Character Sheet (CharacterSheetView.tsx) and the Combat options (CombatOptionsView.tsx) are both drawn with.
import type { ReactNode } from 'react'

/** What the sheet leaves blank. */
export const BLANK = '–'

/** A spell level: "1st", "2nd", "3rd", "4th". */
export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`

/** What a line of spells starts with. */
export const levelLabel = (level: number | null) => (level === null ? 'Level ?' : level === 0 ? 'Cantrip' : ordinal(level))

/** What a list of spells is called. */
export const levelTitle = (level: number | null) => (level === null ? 'Spells of an unknown level' : level === 0 ? 'Cantrips' : `${ordinal(level)} level spells`)

/** A titled part. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sb-section" aria-label={title}>
      <h4>{title}</h4>
      {children}
    </section>
  )
}
