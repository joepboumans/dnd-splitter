import { CursorIcon, FilePlusIcon, TextTIcon } from '@phosphor-icons/react'
import { useKit, type BoardTool, type Spot } from './boardKit'
import { MenuItem } from './BoardMenu'
import { NOTE_OR_IMAGE } from './NoteOrImage'
import { WEB_PAGE } from './WebPage'

export const SELECT: BoardTool = { name: 'Select', icon: CursorIcon, hint: 'Pick cards and move them' }

const TEXT: BoardTool = {
  name: 'Text',
  inMenu: 'Text',
  icon: TextTIcon,
  hint: 'Click where a card with a text of its own goes',
  use: (spot, kit) => kit.typeIn(kit.newCard({ type: 'text', text: '' }, spot)),
}

const NEW_NOTE: BoardTool = {
  name: 'New Note',
  inMenu: 'New Note',
  icon: FilePlusIcon,
  hint: 'Click where the card of a new Note goes. The Note is made in the folder of this board',
  use: (spot, kit) => kit.typeInNew(kit.host.newNote().then((path) => (path === null ? null : kit.add({ type: 'file', path }, spot)))),
}

/** The tools of a Story Board, in the column's order. */
const TOOLS: readonly BoardTool[] = [
  SELECT,
  TEXT,
  NOTE_OR_IMAGE,
  NEW_NOTE,
  WEB_PAGE,
]

/** What is in the menu of an empty spot: each tool that puts something there. */
export function SpotEntries({ spot }: { spot: Spot }) {
  const kit = useKit()
  return TOOLS.map(({ name, inMenu, use }) => inMenu && <MenuItem key={name} label={inMenu} run={() => use!(spot, kit)} />)
}

/** The tool column at the left of the board (#527). Tab goes past it: a tool needs the mouse, and the menu of an empty spot has the same for the keyboard. */
export function ToolColumn({ tool, onTool }: { tool: BoardTool; onTool: (tool: BoardTool) => void }) {
  return (
    <div className="board-tools" role="toolbar" aria-label="Story Board tools" aria-orientation="vertical">
      {TOOLS.map((t) => (
        <button key={t.name} className="toggle icon" tabIndex={-1} aria-label={t.name} title={`${t.name}\n${t.hint}`} aria-pressed={tool.name === t.name} onClick={() => onTool(t)}>
          <t.icon size={19} />
        </button>
      ))}
    </div>
  )
}
