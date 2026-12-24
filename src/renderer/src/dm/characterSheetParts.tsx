// What the Character Sheet (CharacterSheetView.tsx) and the Combat options (CombatOptionsView.tsx) are both drawn with.
import type { ReactNode } from 'react'
import { chargesLine, type OptionCharges } from '../../../core/combatOptions'

/** What the sheet leaves blank. */
export const BLANK = '–'

/** A spell level: "1st", "2nd", "3rd", "4th". */
export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`

/** What a line of spells starts with. */
export const levelLabel = (level: number | null) => (level === null ? 'Level ?' : level === 0 ? 'Cantrip' : ordinal(level))

/** The Charges of each limited-use feature an option has, after its name. */
export function ChargesLines({ charges }: { charges: OptionCharges[] }) {
  return charges.map((charge, i) => (
    <span key={i} className="muted">
      {chargesLine(charge)}
    </span>
  ))
}

/** A titled part. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sb-section" aria-label={title}>
      <h4>{title}</h4>
      {children}
    </section>
  )
}
