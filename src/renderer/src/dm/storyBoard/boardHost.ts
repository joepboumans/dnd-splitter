import { createContext, useContext, type MutableRefObject } from 'react'
import type { OpenHow } from '../itemWindowList'
import type { BoardChanges } from './boardChanges'
import type { BoardFiles } from './boardFiles'
import type { CardTyping } from './cardTyping'

/** What the cards of a board need of its window. */
export interface BoardHost {
  files: BoardFiles
  /** Changes the board, and its file. */
  changes: BoardChanges
  /** What the DM types in a card. */
  typing: CardTyping
  /** The card that takes the keyboard once it is drawn. */
  focusOn: MutableRefObject<string | null>
  /** The board's own path. */
  path: string
  /** Every file in the Notes folder. */
  paths: readonly string[]
  /** Opens a Note or file a card shows or links to, as from a link in a Note. */
  open: (path: string, how: Pick<OpenHow, 'keep' | 'target'>) => void
  /** Makes the missing Note an Embed names, and opens it. */
  create: (path: string) => void
  /** Makes an empty Note with a free name in the board's folder; its path, or null when it could not be made. */
  newNote: () => Promise<string | null>
  openWebPage: (url: string) => void
  /** Brings the Note's own window to the front when it has unsaved edits; false when there is none. */
  editedInWindow: (path: string) => boolean
  /** Files were dropped or pasted in a card's text (their paths), for the tree and its Undo. */
  filesAdded: (paths: string[]) => void
  onError: (message: string) => void
}

export const BoardContext = createContext<BoardHost | null>(null)
export const useBoard = () => useContext(BoardContext)!
