import { useState } from 'react'
import type { Spell } from '../../../core/library'
import type { TurnBox } from '../../../core/turnBox'
import { foldedAtFirst, toggleFold, turnFolds, type FoldingSection, type TurnFolds } from '../../../core/turnFolds'

/** Which sections of the Turn box are open, and the DM's click on a bar. Held in App, as the Turn box goes while the Details are in its place. */
export function useTurnFolds(turn: TurnBox | null, librarySpells: readonly Spell[]): [TurnFolds, (title: FoldingSection) => void] {
  const [folds, setFolds] = useState(foldedAtFirst)
  // Worked out while drawing, so a new turn never shows the last one's folds.
  const now = turnFolds(folds, turn, librarySpells)
  if (now !== folds) setFolds(now)
  return [now, (title) => setFolds((folds) => toggleFold(folds, title))]
}
