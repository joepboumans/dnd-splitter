// Which sections of the Turn box are open (#390). Pure: `useTurnFolds` in the DM View holds it, above the Turn box, so it
// outlives what takes the Turn box's place.
import { combatOptions } from './combatOptions'
import type { Spell } from './library'
import type { TurnBox, TurnBoxSection } from './turnBox'

/** The sections that fold to a bar; Actions are always open. */
export type FoldingSection = Exclude<TurnBoxSection['title'], 'Actions'>

export interface TurnFolds {
  /** The sections the DM opened, which stay open on every turn. */
  opened: FoldingSection[]
  /** The turn these are for; null outside Combat. */
  turn: string | null
  /** The section that is open for this turn only, until the DM folds it. */
  forTurn: FoldingSection | null
}

export const foldedAtFirst: TurnFolds = { opened: [], turn: null, forTurn: null }

/** One turn of one Combatant: another key each Round. */
export const turnKey = (turn: TurnBox): string => `${turn.round}:${turn.active.id}`

/** The folds at `turn`, null outside Combat: at a turn change its own section opens, and the last turn's folds again. `librarySpells` are for a PC's Combat options. */
export function turnFolds(folds: TurnFolds, turn: TurnBox | null, librarySpells: readonly Spell[]): TurnFolds {
  const key = turn && turnKey(turn)
  return key === folds.turn ? folds : { ...folds, turn: key, forTurn: turn && openForTurn(turn, librarySpells) }
}

/** Lair on the Lair's turn; Legendary where the active Combatant has no Actions or Combat options of its own to show. */
function openForTurn({ active, pc, sections }: TurnBox, librarySpells: readonly Spell[]): FoldingSection | null {
  if (active.kind === 'lair') return 'Lair'
  const ownActions = sections.some((s) => s.title === 'Actions') || (!!pc?.sheet && combatOptions(pc.sheet, librarySpells, pc.tracking) !== null)
  return ownActions ? null : 'Legendary'
}

export const isOpen = (folds: TurnFolds, title: TurnBoxSection['title']): boolean => title === 'Actions' || title === folds.forTurn || folds.opened.includes(title)

/** The DM's click on a bar: open or folded, it stays so on later turns, but for the one that opens at a turn change. */
export function toggleFold(folds: TurnFolds, title: FoldingSection): TurnFolds {
  const others = folds.opened.filter((t) => t !== title)
  return { ...folds, opened: isOpen(folds, title) ? others : [...others, title], forTurn: folds.forTurn === title ? null : folds.forTurn }
}
