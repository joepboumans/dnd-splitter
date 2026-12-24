// What the Character Sheet (CharacterSheetView.tsx) and the Combat options (CombatOptionsView.tsx) are both drawn with.
import type { ReactNode } from 'react'

/** A spell level: "1st", "2nd", "3rd", "4th". */
export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`

/** A titled part. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sb-section" aria-label={title}>
      <h4>{title}</h4>
      {children}
    </section>
  )
}
