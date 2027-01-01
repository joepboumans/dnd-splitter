import { createContext, useContext } from 'react'
import type { OpenHow } from '../itemWindowList'
import type { BoardFiles } from './boardFiles'

/** What the cards of a board need of its window. */
export interface BoardHost {
  files: BoardFiles
  /** The board's own path. */
  path: string
  /** Every file in the Notes folder. */
  paths: readonly string[]
  /** Opens a Note or file a card shows or links to, as from a link in a Note. */
  open: (path: string, how: Pick<OpenHow, 'keep' | 'target'>) => void
  /** Makes the missing Note an Embed names, and opens it. */
  create: (path: string) => void
  openWebPage: (url: string) => void
}

export const BoardContext = createContext<BoardHost | null>(null)
export const useBoard = () => useContext(BoardContext)!
