// What the Character Sheet (CharacterSheetView.tsx) and the Combat options (CombatOptionsView.tsx) are both drawn with, and how a spell level is written.
import type { ReactNode } from 'react'
import type { SheetSpellSlots } from '../../../core/characterSheet'

/** What the sheet leaves blank. */
export const BLANK = '–'

/** A spell level: "1st", "2nd", "3rd", "4th". */
export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`

/** One spell's level in full. */
export const levelName = (level: number) => (level === 0 ? 'Cantrip' : `${ordinal(level)} level`)

/** What a line of spells starts with. */
export const levelLabel = (level: number | null) => (level === null ? 'Level ?' : level === 0 ? 'Cantrip' : ordinal(level))

/** What a list of spells is called. */
export const levelTitle = (level: number | null) => (level === null ? 'Spells of an unknown level' : level === 0 ? 'Cantrips' : `${ordinal(level)} level spells`)

/** On a sheet from before the app read all that a PC can do in a fight. */
export function ReimportNotice() {
  return (
    <p className="ended-notice" role="status">
      Imported before the app read all that is in the Combat options. Re-import fills in the rest.
    </p>
  )
}

/** The spell slots by level, under `title`, with what `children` draws of each; nothing without any. */
export function SpellSlots<T extends SheetSpellSlots>({ title, slots, children }: { title: string; slots: T[]; children: (slot: T) => ReactNode }) {
  if (!slots.length) return null
  return (
    <div className="co-slots">
      <span className="muted">{title}</span>
      <ul className="cs-slots" aria-label={title}>
        {slots.map((slot, i) => (
          <li key={i}>
            <span className="muted">{ordinal(slot.level)}</span>
            {children(slot)}
          </li>
        ))}
      </ul>
    </div>
  )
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
