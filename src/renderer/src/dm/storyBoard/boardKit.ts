import type { Icon } from '@phosphor-icons/react'
import { createContext, useContext, type ReactNode } from 'react'
import type { BoardCard } from '../../../../core/storyBoard'
import type { Point } from '../../../../core/types'
import type { BoardHost } from './boardHost'

/** What a new card holds. */
export type NewCard = { type: 'file'; path: string } | { type: 'text'; text: string } | { type: 'link'; url: string }

/** A spot on the board. */
export interface Spot {
  /** In the board's own units. */
  on: Point
  /** On the page, for what opens there. */
  page: Point
  /** The DM pointed at no spot, so this is the middle of what shows: a card comes under those that lie there, and is picked. */
  near?: boolean
}

/** What is open over the board: a right-click menu, or what a tool asks of the DM. */
export interface OpenMenu {
  /** The page point it opens at. */
  at: Point
  label: string
  /** It asks something, in a field, and is no menu. */
  asks?: boolean
  /** Opened with the keyboard, which then begins at its first entry. */
  byKeys?: boolean
  /** What is in it, which uses the board by `useBoard` and `useKit`. */
  items: ReactNode
}

/** What tools and menus can do with a board: the same object as long as it is open. */
export interface BoardKit {
  host: BoardHost
  /** Opens this in the place of what is open; null closes that. */
  openMenu: (menu: OpenMenu | null) => void
  /** A card at its first size, with its middle at `spot`. It is not on the board yet. */
  newCard: (holds: NewCard, spot: Spot) => BoardCard
  /** Puts such a card on the board. */
  add: (holds: NewCard, spot: Spot) => BoardCard
  /** Types in a card, which need not be on the board yet. */
  typeIn: (card: BoardCard) => void
  /** Types in a new card once it is made, with the keys the DM presses until then; null when it could not be. */
  typeInNew: (making: Promise<BoardCard | null>) => void
  /** Ends the typing in a card, if there is any; false when what is typed can't be saved. */
  endTyping: () => Promise<boolean>
  /** Makes a Note's card as tall as all of its text. */
  showWhole: (card: BoardCard) => void
}

export const KitContext = createContext<BoardKit | null>(null)
export const useKit = () => useContext(KitContext)!

/** A tool of the column at the left of the board. The menu of an empty spot offers the same, for that spot. */
export interface BoardTool {
  name: string
  icon: Icon
  hint: string
  /** What the menu of an empty spot calls it; without this it isn't in there. */
  inMenu?: string
  /** What a click on the board does with it in hand; by then Select is back. Only Select has none. */
  use?: (spot: Spot, kit: BoardKit) => void
}
