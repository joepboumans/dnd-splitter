import type { Icon } from '@phosphor-icons/react'
import type { BoardCard } from '../../../../core/storyBoard'
import type { Point } from '../../../../core/types'

/** What a new card holds. */
export type NewCard = { type: 'file'; path: string } | { type: 'text'; text: string } | { type: 'link'; url: string }

/** A spot on the board, in its own units. */
export interface Spot {
  on: Point
}

/** What the tools of a board can do with it. */
export interface BoardKit {
  /** A card at its first size, with its middle at `spot`. It is not on the board yet. */
  newCard: (holds: NewCard, spot: Spot) => BoardCard
  /** Types in a card, which need not be on the board yet. */
  typeIn: (card: BoardCard) => void
}

/** A tool of the column at the left of the board. Its part of the board's menu comes from the same. */
export interface BoardTool {
  name: string
  icon: Icon
  hint: string
  /** What a click on the board does with it in hand; by then Select is back. Only Select has none. */
  use?: (spot: Spot, kit: BoardKit) => void
}
