import { useState } from 'react'

/** What folds in a PC's Character Sheet (#393): its sections, and in Spells what a prepared caster picks from. */
export type SheetFold = 'Abilities and saves' | 'Attacks' | 'Skills' | 'Class features' | 'Feats' | 'Spells' | 'Can prepare' | 'Not read'

export interface SheetFolds {
  isOpen: (what: SheetFold) => boolean
  toggle: (what: SheetFold) => void
}

/** Saves and attacks are open at first. Held in App: as the DM leaves them, for every PC, while the app runs. */
export function useSheetFolds(): SheetFolds {
  const [open, setOpen] = useState<SheetFold[]>(['Abilities and saves', 'Attacks'])
  return {
    isOpen: (what) => open.includes(what),
    toggle: (what) => setOpen((open) => (open.includes(what) ? open.filter((o) => o !== what) : [...open, what])),
  }
}
