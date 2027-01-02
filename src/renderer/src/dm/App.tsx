import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { flushSync } from 'react-dom'
import type { WithArea } from '../../../core/areaEffects'
import type { Spell } from '../../../core/library'
import { libraryEntries } from '../../../core/libraryRefs'
import type { Command, DmViewModel, FogEdge, NotePin, Point, ShapeInput } from '../../../core/types'
import { fileKind } from '../../../core/noteLinks'
import type { AppStatus, DispatchResponse, LibraryIntake, LibraryStatBlockView, SheetSpellAsk } from '../../../shared/api'
import { api } from '../api'
import { MapView } from './MapView'
import { Dock, DOCK_WIDTH, isDockPopup, type DockPlace } from './Dock'
import { Hotbar, HotbarPlace } from './Hotbar'
import { StackPicker, type StackPickerState } from './StackPicker'
import { TokenMenu, type TokenMenuState } from './MoveToMap'
import { isFogTool, isPlacingTool, toolForKey, type MapSetupTool, type Tool } from './tools/rail'
import { FOG_BRUSH_FT, steppedFogBrush } from './tools/fog'
import { AskContext, ConfirmDialog, dialogShows, HelpDialog, leaveUnsaved, TableViewSettings, startNewProject, type Ask } from './dialogs'
import { Tour } from './Tour'
import { saveStatusText, windowTitle } from './saveStatus'
import { StartCombatDialog } from './StartCombatDialog'
import { appearanceOf, AppearanceSettings, applyTheme } from './Appearance'
import { FilePopup } from './FilePopup'
import { Settings, type SettingsPage } from './Settings'
import { FoldersSettings, TourSettings, UpdatesSettings } from './settingsPages'
import { currentTheme, mapColours, type Theme } from '../../../shared/theme'
import { MapColoursContext } from './mapColoursContext'
import { trackFieldUndo, undoKey, type UndoStep } from './fields'
import { FrameRate } from './FrameRate'
import { toolHelp, type HelpSection } from './help'
import { formatHelp } from './noteCommands'
import { clickArea, doubleClickArea, emptySelection, pruneSelection, selectAreas, selectMapPiece, selectRuler, selectMarker, selectPc, selectToken, type Selection } from './selectTool'
import { matchPicked } from './tools/stackPick'
import type { Placing } from './tools'
import { placeTokenCommand } from './tools/token'
import { StatBlockDrop } from './StatBlockDrop'
import { LibraryChangedContext, LibraryRefsContext, LibrarySpellsContext, PlaceEffectContext, PlaceSheetSpellContext, type LibraryRefs, type PlaceEffect, type PlaceSheetSpell, type PlacingEffect } from './placeEffect'
import { AnimationsContext } from './animations'
import { NO_TEXTURES, SpellTexturesContext } from './SpellEditor'
import { afterEscape, escapeCloses, escapeTakenBy, type EscFocus } from './escape'
import { pickSheetSpell, pickSpell, recentSpellCommand, spellCaster, toolBeforePlacing } from './spellSearch'
import { SelectedAreas } from './panels/AreaPanels'
import { OnThisMap } from './panels/ListPanels'
import { ToolPanel } from './panels/ToolPanel'
import { CombatTracker } from './CombatTracker'
import { FocusInitiativeContext } from './combatControls'
import { Details } from './Details'
import { FOG_EDGE_MENU_WIDTH, FogEdgeMenu } from './FogEdgeMenu'
import { EffectMarkerBox } from './EffectMarkerBox'
import { detailView, groupableCombatants } from './combatTrackerRules'
import { closePanel, closeTracker, openFogEdge, openTracker, resizePanel, showSelectedAreas, shownWidths, toggleOnThisMap, toggleTracker, trackerAfterModel, underDock, UNDER_DOCK_WIDTH, widestPanels } from './panelArrangement'
import { usePanelArrangement } from './usePanelArrangement'
import { QuickSearch } from './QuickSearch'
import type { PlaceableEntry } from './noteMatch'
import { NotionImportDialog } from './NotionImportDialog'
import { noteEditors } from './lastNoteEditor'
import { NotePinsLayer } from './NotePins'
import { HandoutToggle } from './HandoutOutline'
import { ItemWindows, useItemWindows } from './ItemWindows'
import { closeGoneSheets, closeOnLibrarySwitch, coveringBoard, lastUsedNote, libraryItems, type OpenHow } from './itemWindowList'
import type { LairList } from './LairActionsCard'
import { useKept } from './useKept'
import { useLibrary, type LibraryShelf } from './useLibrary'
import { currentNote } from './noteHistory'
import { PanelResizer } from './PanelResizer'
import type { ResizablePanel } from '../../../shared/panelWidths'
import { aboveHotbar, selectedAreas, shapeCommand } from './contextPanel'
import { fromSquares } from '../../../core/grid'
import { stepZoom } from '../../../core/tableZoom'
import { arrowMove } from './arrowKeys'
import { turnBox } from '../../../core/turnBox'
import { CombatTabBar } from './CombatTabBar'
import { detailId, detailName, lowerPart } from './combatTabs'
import { TurnBar } from './TurnBar'
import { TurnBox } from './TurnBox'
import { useCombatTabs } from './useCombatTabs'
import { useSavedWindows } from './useSavedWindows'
import { useSheetFolds } from './useSheetFolds'
import { useNotesList } from './useNotesList'
import { useNotesUndo } from './useNotesUndo'
import { addedStep } from './noteFiles'
import { useTurnFolds } from './useTurnFolds'
import { watchFiles } from './watchedFiles'
import { MapTabs } from './MapTabs'
import { Vault } from './Vault'
import { NO_VAULT_FILTERS, type VaultFilters } from './vaultSections'
import { SendBox } from './SendBox'
import { intakeMessage, ResolveDuplicatesDialog } from './ResolveDuplicates'
import { SheetSpellQuestions } from './SheetSpellQuestions'
import { hotbarPlace, MARGIN } from './hotbarPlace'
import { sendBoxState } from './sendBoxRules'
import { leavesBoard } from './storyBoard/boardKeys'

/** A Stat Block of the Library to place Tokens of, with its Token Image when that is ready. */
async function withTokenImage(statBlock: LibraryStatBlockView): Promise<Placing> {
  const image = statBlock.imageState === 'ready' ? await api.libraryImage(statBlock.id) : null
  return { statBlock, ...(image?.ok ? { tokenImage: image.bytes } : {}) }
}

/**
 * The help overlay's list. Tool keys come from the list of tools; everything else is written here, next to the keyboard
 * handler below. Change it whenever a shortcut or mouse control changes.
 */
const HELP_SECTIONS: HelpSection[] = [
  { title: 'Tools', rows: toolHelp() },
  {
    title: 'General',
    rows: [
      { keys: 'Enter', action: 'Send, like "Send to table" in the Send box at the bottom right of the Map (point at its count to read what is unsent). While drawing a Polygon with 3+ corners it finishes the Polygon instead, and while drawing a Path it moves the Token along it; does nothing while the Table View window is hidden, mid-drag, between calibration clicks, in a field or with a dialog, Settings or File open (with the Fog Edge and Backdrop menu open it Sends)' },
      { keys: 'Ctrl+Z', action: 'Undo, like the first button in the Hotbar at the bottom of the Map (prep edits, combat tracker changes and Revert; never a reveal). While drawing a Path it takes back the last waypoint. In a text field it first undoes your typing in that field, back to what it held when you clicked in' },
      { keys: 'Ctrl+Shift+Z / Ctrl+Y', action: 'Redo, like the button beside it (in a text field, its typing first)' },
      { keys: 'Esc', action: 'Close an open menu or pop-over (such as a Map tab’s menu, the Effect Markers menu, a Turn box line’s full text or a spell in a PC’s Combat options) and nothing else. Otherwise cancel the current draft, leave an Effect Marker tool, the Ping or Ruler tool, Place Token, Place Area, Map Pieces or Calibrate for Select (Place Area for a Spell placed from the Vault, Search all or a PC’s Combat options goes back to the tool used before, leaving an open spell there open) or Pin on Map, clear calibration clicks and the selection (the Turn box takes the place of the Details again during Combat). With Settings, File or the Fog Edge and Backdrop menu open it closes only that. Mid-drag on an Effect Marker or the Ruler it puts it back in the Table View window. With the Ruler selected it removes the Ruler; with nothing else to do it closes the Reading window (never one that is kept open), then the Vault, then On this Map, then removes an unselected Ruler. Unsaved edits are asked about first' },
      { keys: 'Click outside Settings or File', action: 'Close it and nothing else: the click does nothing on the Map or in a panel. The Dock stays in reach: the same button closes it too, and another opens its own in its place' },
      { keys: 'Ctrl+click (any tool)', action: 'Ping a Token or the Map; players see it at once unless it is hidden or Fogged' },
      { keys: 'L', action: 'Open or close the Vault, or unfold it when it is folded (also its button in the Dock at the top right): a window over the Map with your Notes and all your Stat Blocks, Spells, Lair Actions and Conditions, at the section you last used. The Project keeps where it is and what it shows, with your Item windows, for when you open it again. Its icons pick a section, or All, a dot marking one with filters on; Built-in marks the Spells that come with the app. After the line come your Feature Templates, the Marker Textures, and Import and export with the Library folder. Drag its header to move it, its corner to resize it; it stays below the Dock and beside what is open under it' },
      { keys: 'J', action: 'Open the Vault at your Notes, or go there from another section; close it when they show, or unfold it when it is folded. The Notes are the tree of your Notes folder, each folder with how many Notes and files are in it and its subfolders; New Note, New Story Board, New folder and Choose Notes folder stay above it as it scrolls' },
      { keys: 'Fold button (Vault)', action: 'Fold the Vault to its title bar, or unfold it, where it is; L and J unfold it too. In a window under 1600 px wide it folds by itself when you open an item from it, and the item opens right under its bar where it fits. Unfolding it moves no window' },
      { keys: 'Click / double-click or Ctrl+click a row (Vault)', action: 'Open the item, Note or image in the Reading window / in a window that is kept open. In the Notes a folder folds or unfolds, a Story Board opens in a large window of its own, and any other file in its default app; the row clicked there keeps the focus, so F2, Del and Ctrl+Z are for the tree, unless the Vault folds: then the Note has it' },
      { keys: 'Search and Filters (Vault)', action: 'Search the section that shows, or everything in All: Notes and files by name or folder, Stat Blocks by name or type, Spells by name, shape, damage type or source, Lair Actions by name or what happens, Conditions by name or description. The best match of the name comes first. In All each kind shows its first few; Show more lists the rest. Stat Blocks and Spells have Filters, for their own section only, for the Spells also by level and by whether they have an area; they last until the app restarts, also while the Vault is closed. Esc in the search clears it first' },
      { keys: 'Enter (Vault, Spell search)', action: 'In the Spells section, place the top result, as its Place does, or open it when it has no area. Of equal matches those with an area come first. With the search empty this Project’s recent Spells come first' },
      { keys: '+ beside the search (Vault)', action: 'Make a new Stat Block, Spell, Lair Actions, Custom Condition or Feature Template, by the section that shows: its editor opens in the Reading window, and never makes way for another item once you typed something. After Save it shows its card there, and its row in the section' },
      { keys: 'Reload beside the search (Vault)', action: 'Read library.json again after editing it, and try the Token Images that failed once more. Also at Import and export' },
      { keys: 'Add to Lair on a row (Vault, Lair Actions)', action: 'Copy those lair actions into this Project’s Lair. The Stat Blocks that have some are listed there too' },
      { keys: 'Import and export (Vault)', action: 'Bring Stat Blocks and Spells in from Open5e or files, and export the Library, or only the Stat Blocks you tick: Choose Stat Blocks puts a tick on each row of their section, where Tick all shown ticks what the search and filters show, and Done brings you back to Export…' },
      { keys: 'Place on a row (Vault)', action: 'Place a Stat Block or Spell: then click the Map, for a Stat Block as often as you want Tokens; Esc stops. Meanwhile the Vault and the Item windows fade, and clicks go through them to the Map' },
      { keys: 'Pin on Map on a Note, image or Story Board (Vault)', action: 'Pin it where you click the Map next, as a Note Pin, which only you see; Esc cancels, as does opening another Project or Notes folder. There once a Map is open. Meanwhile the Vault and the Item windows fade, and clicks go through them to the Map' },
      { keys: 'Drag a Stat Block’s row onto the Map (Vault)', action: 'Place one Token where you drop it; a circle shows where it lands. Hold Shift as you drop it: Off-Grid. The tool in hand stays' },
      { keys: 'Esc (Vault)', action: 'Close the Reading window, then the Vault; windows kept open stay. While you place something, Esc ends only that' },
      { keys: 'Ctrl+Space', action: 'Search all: a box in the middle of the screen over Note names and headings (or their text too, with All text; Tab or the Headings | All text switch at the end of the box changes it), Images, Story Boards and the Library’s Stat Blocks, Spells, Lair Actions and Conditions by name, each row saying which; ↑/↓ pick, Enter opens in the Reading window, Shift+Enter in one that is kept open, Ctrl+Enter or Place places a Stat Block or a Spell with an area, Esc or a click outside closes. Works while editing a Note too' },
      { keys: 'Enter / Shift+Enter (search)', action: 'Open the picked Note or Library item in the Reading window / in a window that is kept open, a Note at its heading, or at the line for a text hit; one already open comes to the front. A click on a row does as Enter, Shift+click or Ctrl+click as Shift+Enter' },
      { keys: 'Ctrl+Enter or Place (search)', action: 'Close the search and place the picked Stat Block or Spell with an area, as Place in the Vault does: then click the Map, Esc cancels. On anything else Ctrl+Enter does nothing' },
      { keys: 'Tab (search)', action: 'Switch the search between Headings and All text (text covers Notes only); the choice is kept for next time' },
      { keys: 'Ctrl+S', action: 'Save the Note you last worked in from anywhere on the DM View except an open dialog' },
      { keys: 'Type [[ or ![[ (Note)', action: 'Pick a Note or Story Board to link (or an image or Note to embed) from a list showing the exact link; Enter inserts it. Type # after a name, or right after a link, to pick one of its headings' },
      { keys: 'Type [[@ or ![[@ (Note)', action: 'Pick a Stat Block, Spell, Lair Actions or Condition from the Library (each row says which); Enter writes [[@Name]], or [[@Name (Kind)]] when two share a name. /library in the / menu does the same. Clicking [[@Goblin]] in Obsidian makes an empty Note named @Goblin, as Obsidian does not know the Library' },
      { keys: 'Type / (Note)', action: 'At the start of a line or after a space: a menu of the formatting bar’s choices; type to narrow it, Enter applies one (/table inserts a table). An empty line with the cursor on it says so. In a window narrower than 370 px, Image, Table and Code are only here, not on the bar' },
      ...formatHelp(),
      { keys: 'Ctrl+Enter (Note)', action: 'Open the link the cursor is in, the keyboard way to follow a link; move the cursor onto a link with the arrow keys, which also is the way to edit it' },
      { keys: 'Click a link to a file (Note)', action: 'Open a file that is neither a Note nor an image, such as a PDF, in its default app' },
      { keys: 'Drop files on a Note / Ctrl+V an image', action: 'Copy them next to the Note and link them where they land: ![[image.png]] or [[file.pdf]]; a taken name gets a number' },
      { keys: 'Drop files on the Notes tree', action: 'Copy them into the folder dropped on; Ctrl+Z in the tree takes them back' },
      { keys: 'Image ▾ › Add file… or /file (Note)', action: 'Pick files on the computer, for when dropping or pasting can\'t reach the app (WSL): copied next to the Note and linked at the cursor, like a drop' },
      { keys: 'Right-click › Add files here… (Notes tree)', action: 'Pick files on the computer and copy them into that folder; Ctrl+Z in the tree takes them back' },
      { keys: 'Right-click › Import from Notion… (Notes tree)', action: 'Copy the pages of a Notion export (a “Markdown & CSV” zip) into a folder of the Notes folder, as Notes; importing again updates them and asks about those you changed too' },
      { keys: 'Rest the pointer on a link (Note)', action: 'A Link preview of the linked Note after half a second: its properties and first paragraph, or the section the link names' },
      { keys: 'Rest the pointer on / click a Library reference (Note)', action: 'Its Library card after half a second / open it in an Item window, kept open. ![[@Name]] shows the whole card in the Note, read-only; one no longer in the Library reads Not in Library, and the Note is never changed' },
      { keys: 'Click an Embed / ↑ ↓ onto its line (Note)', action: 'Its name opens the embedded Note to edit; elsewhere in the frame, or the arrow keys reaching its line, show the ![[…]] you wrote, to change it, with the Embed still drawn under it' },
      { keys: 'Drag a Note, image or Story Board from the Notes tree onto the Map', action: 'Pin it there as a Note Pin, as Pin on Map does; the same Note can be pinned more than once. The Item windows fade meanwhile, so it can go under them; a Story Board does not, and takes it as a card' },
      { keys: 'Click / Ctrl+click / drag / right-click a Note Pin', action: 'Open its Note in the Reading window (or bring the Note’s window to the front, whole in view) / open it in a window that is kept open / move the pin (a shown card stays where it is) / unpin it. A pin whose Note was deleted reads Not found. A Story Board’s pin opens it in its own window' },
      { keys: 'Rest the pointer on a Note Pin', action: 'A split button of icons: Open here (the Reading window; Ctrl+click a window that is kept open), the eye (Show to players / Hide, after Send, like the Item window\'s) and Keep open (a window that is kept open). Show closes the Note\'s window. A Story Board’s pin has only Open here, as players never see it' },
      { keys: 'Item window', action: 'One Note, Stat Block, Spell, Lair Actions, Condition, Feature Template or Marker Texture floating over the Map, edited there, or a PC\'s Character Sheet, to read; one window per item. The next item you open takes the place of the last one, in the Reading window, unless you kept that open or it has unsaved edits: then it opens beside it. A new window opens in a free spot, beside the Vault where that stands now or near the top right while it is closed, and clear of the pin you clicked where it can be: it covers no other window or panel, and is smaller where there is less room. Only when nothing fits does it lie over another. The window you last used is on top, the Vault among them. All come back where you left them when you open the Project, also on another computer; a smaller window shows them moved and shrunk into view until you move or resize one yourself. Text you did not save does not come back, nor does a new item before its first Save, nor do the Notes you read before. While you place something the windows fade and clicks go through them to the Map. Drag its title bar to move it, over others too, its corner to resize it; the buttons go Back and Forward (past Notes open in another window; in the Reading window also to the Notes opened there before), Open in Obsidian (in an Obsidian vault), Save, Keep open and Close. A Note\'s window has Back, Forward and Save only while they can be used, and its buttons are faint until the pointer or the focus is in the window. Show to players closes the window, asking first when it has unsaved edits (Save, Leave without saving or Cancel). Mouse Back / Forward and Alt+← / Alt+→ go back and forward too: in the window you work in, else the one under the pointer; the keys, right after a click in the Notes tree, in the window that opened' },
      { keys: 'Keep open or double-click the title bar (Item window)', action: 'Keep the window: the next item then opens beside it, and Esc on the Map leaves it. A Story Board is always kept open. Click Keep open again to let the next item replace it' },
      { keys: 'Esc (Item window)', action: 'Close the Item window that has focus, kept open or not (in its text, on a header button, or a Library item\'s card), as its X does, asking first about unsaved edits; other windows stay. An open [[ or / list, format menu or Link preview closes first, and a Library item in Edit goes back to its card. While you place something, or draw or drag on the Map, Esc ends only that and every window stays' },
      { keys: 'Edit / Save / Cancel or Esc (Item window of a Library item)', action: 'A Stat Block, Spell, Lair Actions, Condition or Feature Template opened from the Vault, Search all or a Library reference shows its card; Edit swaps in its editor, Save writes it to the Library (placed Tokens keep their copy), Cancel or Esc goes back to the card. Closing it with unsaved edits (typed or made with a button) asks first, as do another Project and another Library folder. If library.json loses the item or breaks meanwhile, your edits stay: Save puts it back, or says why not. A new item is only its editor until you save it, and Cancel or Esc closes that' },
      { keys: 'Duplicate / the bin (Item window of a Library item)', action: 'Add a copy of a Stat Block, to make a variant, and open it / delete the item from the Library, after a second click: what is on the Map or in a Project keeps its own copy' },
      { keys: 'Icon… and ↺ (Item window of a Condition)', action: 'Upload a PNG, WebP or JPEG as its Condition Icon / go back to the built-in one, or a Custom Condition’s two letters' },
      { keys: 'Click a link / Ctrl+click a link (Item window)', action: 'Open the linked Note or image in the same window, at the heading the link names (Back returns) / in a window that is kept open. A Note already open in another window comes to the front there' },
      { keys: 'Show to players / Hide (Item window header)', action: 'The eye: show the Note or image in the Table View window as a Handout, first at its pin, after Send; its card\'s outline shows on the Map / take it off on the next Send' },
      { keys: 'Show HP and AC (shown card on the Map)', action: 'Next to Hide on a shown card whose Note embeds a Stat Block: players get its Armor Class and Hit Points, after Send. Off, a Handout shows Stat Blocks and Lair Actions by name only; Spells and Conditions always show in full' },
      { keys: 'Drag a Handout outline’s corner (DM Map)', action: 'Resize the card players see, around its middle, after Send. Hide on the outline takes it off on the next Send' },
      { keys: 'Drag a Handout outline (DM Map)', action: 'Move only the card; its pin stays. Players see it there after Send' },
      { keys: 'Click below the last line (Note)', action: 'Put the cursor on an empty line at the end of the Note, adding one when the last line has text' },
      { keys: 'Click a task tick (Note)', action: 'Tick or untick the task; only its [ ] or [x] in the file changes' },
      { keys: 'Click a table cell (Note)', action: 'Type in it, or open a link in it by clicking the link (Tab, or a click beside it, edits the cell); only that cell changes in the file. Ctrl+Z, Bold, Italic, Code, Ctrl+K and the [[ list work in a cell; headings, lists and quotes do not. Esc leaves the table' },
      { keys: 'Tab / Shift+Tab (table in a Note)', action: 'Next or previous cell; Tab in the last cell adds a row' },
      { keys: 'Enter or Ctrl+Enter (table in a Note)', action: 'Add a row under the cell and go to it' },
      { keys: 'Right-click a table cell (Note)', action: 'Insert a row above or below, a column left or right, or delete the row or column' },
      { keys: 'Right-click (Notes tree)', action: 'New Note here, New Story Board here, New folder here, Rename, Move to… (a folder picker you can type in), Delete or, in an Obsidian vault, Open in Obsidian; on the empty part of the tree, a Note, Story Board or folder at the top level' },
      { keys: 'Right-click › Rename to fix links (Notes tree)', action: 'For a file or folder with [ ] # ^ | in its name, which links cannot hold: renames it ([ ] become ( ), the rest go) and updates links to it in other Notes and Story Boards' },
      { keys: 'F2 (Notes tree)', action: 'Rename the focused Note, Story Board or folder in place; links to it in other Notes and Story Boards are updated' },
      { keys: 'Del (Notes tree)', action: 'Delete the focused Note or folder, after asking: it goes to .trash in the Notes folder. In the Vault and the Item windows Del and Backspace never remove anything from the Map' },
      { keys: 'Ctrl+Z (Notes tree)', action: 'Undo the last create, rename, move or delete in the tree, or file added to a Note (apart from the Map’s Undo). Each Notes folder keeps its own until you quit the app, also while the Vault is closed' },
      { keys: 'Drag a Note or folder (Notes tree)', action: 'Move it into the folder dropped on, or the folder of the Note dropped on; hold it over a closed folder to open it. Links to it are updated' },
      { keys: '?', action: 'Open or close this help' },
      { keys: 'F7', action: 'Show or hide the frame rate graph above the Send box at the bottom right, to find out what makes the Map stutter; also while you type. It shows how smoothly the Map on your screen was drawn over the last 30 seconds: a low bar is a stutter, a gap is when nothing moved. The numbers under it are in fps, frames a second (the more, the smoother), and in ms, how long one frame took: half of the frames were at least as fast as p50, 95% as p95 and 99% as p99, and slowest is the one that took longest. A p95 far below p50 means that the Map stutters now and then. Clicks go through the graph, players never see it, and it is hidden again after a start' },
      { keys: 'Esc (guided tour)', action: 'End the guided tour; it never starts by itself again' },
    ],
  },
  {
    title: 'Story Board',
    rows: [
      { keys: 'Click a Story Board (Vault, Notes)', action: 'Open it in a large window, which is always kept open: its cards, the lines between them and its Frames, the first time with the whole board in view and after that as you left it. Its Note Pin on the Map, a link to it in a Note ([[Chapter 1.canvas]], or with a ! before it) and Search all do the same. Players never see it, and a Handout leaves the links to it out. Changes made to its file in another app, such as Obsidian, show by themselves' },
      { keys: 'New Story Board (Vault, Notes)', action: 'Above the tree, or New Story Board here in the menu of a folder: type its name in the tree and press Enter, and it opens. It is a .canvas file in the Notes folder, which Obsidian opens too. Renaming, moving and deleting it go as for a Note, also while it is open' },
      { keys: 'Tools at the left (Story Board)', action: 'Pick one, then click where its card goes, on another card too; then Select is back. Text: a card with a text of its own, to type in at once. Note or image: find one by its name, with its folder beside it. New Note: makes an empty Note with a free name in the folder of this board, and you type in its card at once; Undo takes only the card off, and the Note stays. Web page: asks for its address, which starts with http:// or https://, and never loads the page. With a tool in hand a drag still moves the board, and Esc puts it away' },
      { keys: 'Right-click an empty spot, or the Menu key or Shift+F10 with nothing picked (Story Board)', action: 'The same as the tools, for a card right there; by the keyboard it comes in the middle of what shows, under the cards that are there. The arrow keys and Enter choose, Esc closes the menu' },
      { keys: 'Right-click a card, or the Menu key or Shift+F10 on a picked one (Story Board)', action: 'Open it in its own window, show its whole Note (the card becomes as tall as its text) or only its name, or take it off the board. With several picked it takes all of them off. In the card you type in, the typing goes on' },
      { keys: 'Paste a web address (Story Board)', action: 'Put a card of that page in the middle of what shows, with the name of its site. Anything else is not pasted on the board; in a card you type in it goes in the text' },
      { keys: 'Drag from the Vault (Story Board)', action: 'Put a Note, an image or another Story Board on the board, as a card where you drop it. The same one can be there more than once' },
      { keys: 'Double-click an empty spot (Story Board)', action: 'Put a card with a text of its own there, and type in it. One you leave empty is not made' },
      { keys: 'Double-click a card / Enter on a picked one (Story Board)', action: 'Type in it: in its Note itself, or in the text on the card. A low card of a Note is made larger first, and from afar the board comes closer. The [[ and / lists are as in a Note’s window. An image opens in a window of its own, and so does a Note with unsaved edits in its window' },
      { keys: 'Click outside the card / Esc while you type (Story Board)', action: 'Save what you typed and stop; the window stays open. Tab does so too and goes to the next card, and Ctrl+S saves while you go on' },
      { keys: 'Ctrl+Z while you type (Story Board)', action: 'Undo your typing, and never anything else. Once you stop, a text is one step of the board’s Undo; what you typed in a Note is not undone there' },
      { keys: 'Click / Shift+drag (Story Board)', action: 'Pick a card, which then lies on top of the others / pick every card the box you draw touches. With one card picked, the cards and lines that it is not joined to fade' },
      { keys: 'Drag a card (Story Board)', action: 'Move it, by any part of it; of several picked cards, all of them' },
      { keys: 'Drag a corner of a picked card (Story Board)', action: 'Make it larger or smaller. A low card shows only its name' },
      { keys: 'Arrow keys (Story Board)', action: 'Move the picked cards a little; hold the key to move them on' },
      { keys: 'Tab / Shift+Tab (Story Board)', action: 'Pick the next or previous card, moving the board to it where needed; past the last one it goes on to the next part of the window' },
      { keys: 'Del (Story Board)', action: 'Take the picked cards and their lines off the board, without asking: Ctrl+Z brings them back. Their Notes stay in the Notes folder' },
      { keys: 'Ctrl+Z / Ctrl+Shift+Z (Story Board)', action: 'Undo or redo the last move, size, new card, text or Del on this board (apart from the Map’s Undo), until you close its window or another app changes its file' },
      { keys: 'Esc (Story Board)', action: 'Stop typing; else put the tool away and let go of the picked cards (a click on an empty spot lets go of them too); with none of these, leave full screen, or close the window. From the Vault over a board in full screen it closes the Reading window, then the Vault, then leaves full screen' },
      { keys: 'Mouse wheel / Ctrl+wheel (Story Board)', action: 'Zoom in or out around the mouse, from 10% to 200%. Below 50% a card shows only its name, in larger letters, and the texts on the lines are hidden. Over a picked card with a longer text the wheel scrolls that; Ctrl+wheel always zooms' },
      { keys: 'Drag an empty spot (Story Board)', action: 'Move the board' },
      { keys: 'Show all (Story Board)', action: 'In its title bar: bring the whole board in view' },
      { keys: 'Full screen or double-click the title bar (Story Board)', action: 'Fill the DM View with the board, over the Map and every panel, or go back to its window. The Vault, which then has a button in the title bar, and the Item windows lie on top of it. The Map’s keys do nothing meanwhile, and Enter Sends nothing; L, J, Ctrl+Space, Ctrl+S and ? still work. While you place a Stat Block or Spell the board fades, and clicks go through it to the Map' },
      { keys: 'Where you left it (Story Board)', action: 'The Project keeps the place and size of its window, the spot in the middle of it and the zoom, also after you close it. A board that is open when you quit is back the next time, in its window and not in full screen' },
      { keys: 'Click / double-click or Ctrl+click a card’s name (Story Board)', action: 'Open its Note or image in the Reading window / in a window that is kept open. A link on a card opens as in a Note’s window, and a web page in your browser' },
      { keys: 'Point at a card with a longer text (Story Board)', action: 'Show its scrollbar; drag that to read on' },
      { keys: 'Saving (Story Board)', action: 'Each change is saved at once, and what you type when you stop, also as you close the window or the app. When that fails a message says why: the change stays on the board and is tried again with the next one, what you typed in a Note stays in its card, and closing the window asks first. What another app changed in the file meanwhile is kept; for a Note it changed you are asked' },
    ],
  },
  {
    title: 'Table View rectangle and Table Zoom',
    rows: [
      { keys: 'Arrow keys', action: 'Move the selected Tokens or Effect Marker one Square; with nothing selected, pan the view; in the Table View tool, nudge the Table View rectangle' },
      { keys: '+ / = and -', action: 'Step the Table Zoom to the next notch, as + and − in the Send box do' },
      { keys: '0', action: 'Back to Table Scale (1×); so does a click on the Table Zoom in the Send box, which is amber when it is not 1×. While players are still at another zoom, the Send box says so in amber until you Send' },
      { keys: 'Wheel (Table View tool)', action: 'Over the Table View rectangle: change the Table Zoom, snapping to notches; hold Shift for no snapping' },
      { keys: 'Drag (Table View tool)', action: 'Move the Table View rectangle; snaps to whole Squares at Table Scale' },
    ],
  },
  {
    title: 'Maps',
    rows: [
      { keys: 'Click a Map tab', action: 'Open that Map: your screen shows and edits it; players keep seeing theirs (the tab with the eye) until you Send' },
      { keys: 'Double-click a Map tab', action: 'Rename the Map; Enter keeps the name, Esc cancels' },
      { keys: '▾ or right-click a Map tab', action: 'Its menu: Rename, Map Pieces… and Calibrate… (each opens that Map and shows its options above the Hotbar; Esc or another tool leaves), Move left, Move right, Delete (asks first; a Project keeps at least one Map)' },
      { keys: '+ (after the tabs), or Import Map', action: 'Add a Map to this Project from an image or .dd2vtt; it opens' },
      { keys: 'Send on another Map', action: 'Shows players the open Map; until then the Send box says in amber that Send switches players to it' },
      { keys: 'Click a Combat Tracker row on another Map', action: 'Open the Map its Token is on' },
      { keys: 'Right-click a Token (Select), or Move to Map… in its Details', action: 'Move to Map: the Token goes to the middle of that Map\'s Table View rectangle, keeping its HP, Conditions and place in Combat; players see it after Send' },
    ],
  },
  {
    title: 'Map Pieces',
    rows: [
      { keys: 'Add Map Piece (File, or Map Pieces… in a Map tab’s menu)', action: 'Add another image or .dd2vtt to the Map, just right of it; players see it after Send' },
      { keys: 'Click (Map Pieces)', action: 'Select a Map Piece; the front one where they overlap' },
      { keys: 'Drag (Map Pieces)', action: 'Move a Map Piece in whole Squares; Areas, Tokens and Effect Markers stay where they are' },
      { keys: 'Right-click (Map Pieces)', action: 'Turn a Map Piece 90° clockwise; while dragging it too, as one undo step with the move. The ↺ and ↻ Turn buttons in its options turn the selected one either way' },
      { keys: 'Delete / Backspace (Map Pieces)', action: 'Remove the selected Map Piece (a Map keeps at least one)' },
      { keys: 'Click two corners (Calibrate)', action: 'Calibrate the selected Map Piece, else the one under the first corner' },
    ],
  },
  {
    title: 'Areas',
    rows: [
      { keys: 'Click (Select)', action: 'Select an Area, Token, Effect Marker or the Ruler. A selected Area shows its details under the Dock; On this Map, the first button there, lists every Area and Effect Marker' },
      { keys: 'Click on several Tokens or Effect Markers (Select)', action: 'Stack picker: pick the one you mean from the list (click a row, or ↑/↓ and Enter; Esc closes it). Tokens are listed first. A drag there moves the top-most one' },
      { keys: 'Alt+click (Select)', action: 'Pick the Effect Marker under a Token; Alt+drag moves it' },
      { keys: 'Shift-click (Select)', action: 'Select several Areas' },
      { keys: 'Double-click (Select)', action: 'Reveal or hide an Area, also where its details open under the pointer' },
      { keys: 'Click (Polygon)', action: 'Add a corner at a Grid corner; click the first corner, double-click or press Enter to finish' },
      { keys: 'Shift-click (Polygon)', action: 'Place a corner Off-Grid' },
      { keys: 'Shift-drag (Edit corners)', action: 'Move a corner Off-Grid' },
      { keys: 'Right-click or Backspace (Polygon)', action: 'Take back the last corner' },
      { keys: 'Drag (Rectangle)', action: 'Draw from one corner to the opposite one' },
    ],
  },
  {
    title: 'Fog and Clearings',
    rows: [
      { keys: 'Drag (Fog rectangle)', action: 'Clear Fog from a rectangle that snaps to the Grid, without an Area; the label shows Squares across × down' },
      { keys: 'Drag (Fog brush)', action: 'Paint Fog away along the drag, Off-Grid; a click clears one circle of the brush size' },
      { keys: 'Shift+drag (Fog tool)', action: 'Brush Fog back over Clearings; it never fogs a revealed Area. The outline turns orange while Shift is held' },
      { keys: '[ / ] (Fog tool)', action: 'Brush radius 2.5 ft smaller / larger (2.5 to 30 ft)' },
      { keys: 'Fog everything (Fog tool options)', action: 'Remove every Clearing on this Map in one undo step; revealed Areas stay revealed' },
    ],
    notes: ['Clearings wait for Send like Reveal State; Revert and Ctrl+Z bring the Fog back.'],
  },
  {
    title: 'Effect Markers',
    rows: [
      { keys: 'Drag (Effect Marker tool)', action: 'From the Origin: place an Effect Marker; length sets size, direction sets rotation. Shift: Off-Grid with free rotation' },
      { keys: 'Click (Effect Marker tool)', action: 'Place an Effect Marker at the default size. Then you are back in Select with it selected' },
      { keys: 'Alt while placing an Effect Marker', action: 'Keep the tool: held as you let go, the Effect Marker tool stays active to place another' },
      {
        keys: 'Spell search (Vault, Spells section)',
        action: 'Type in the search over the Spells to find a Spell by name, shape or damage type ("fire cone"); Enter or Place places the top or picked one, then Esc goes back to the tool used before. A Spell without an area has no Place, and Enter opens it. Search all (Ctrl+Space) places a Spell by its name too. Empty, it lists this Project\'s recent Spells first. Esc in the search clears it, then closes the Vault (after the Reading window)',
        detail: 'Searches the SRD 5.1 spells with an area plus your Library\'s Spells. Cones and lines start at the selected Token, or in Combat at the Token whose turn it is; otherwise everything follows the mouse.',
      },
      {
        keys: 'Texture (editing a Spell)',
        action: 'The moving outline of the Spell\'s Effect Markers on both screens: From damage type (chosen in the Vault\'s Marker Textures), Built-in (any of the ten, in its original colour or yours) or Own (a PNG you upload). Darkness and Fog Cloud come with Darkness and Smoke',
        detail: 'Back at From damage type it stays so, also when you open an older Project with another texture for the Spell.',
      },
      {
        keys: 'Texture and ↺ (Item window of a Marker Texture)',
        action: 'The moving outline of every Effect Marker of a damage type, opened from the Vault\'s Marker Textures: any built-in one, or Your upload, which stays in the list while you use a built-in one. ↺ goes back to the default and deletes the upload',
        detail: 'The default stays, also when you open an older Project with another texture for that damage type.',
      },
      { keys: 'Click an Effect Marker in the list', action: 'Select it; its controls show above the Hotbar until you take another tool, whose options then show there. During Map Pieces, Calibrate, Place Token and Place Area their options stay there instead' },
      { keys: 'Drag an Effect Marker (Select)', action: 'Move it; Shift: Off-Grid' },
      { keys: 'Drag end handle / edge', action: 'Resize and turn an Effect Marker (a Sphere by its edge)' },
      { keys: 'Place (a Token\'s Stat Block)', action: 'Place an action\'s or spell\'s area as a labelled Effect Marker, coloured by damage type. Cones and lines start at the Token and point at the mouse; spheres and cubes follow it. Click drops it, Esc cancels' },
      { keys: 'Delete / Backspace', action: 'Remove the selected Effect Marker (while drawing a Polygon, Backspace takes back a corner instead)' },
    ],
  },
  {
    title: 'Ruler',
    rows: [
      { keys: 'Drag (Ruler)', action: 'Measure a distance; each end snaps to the nearest Square centre, corner or edge midpoint. Every second diagonal Square counts 10 ft, and a started Square counts whole; players see it at once, over Fog too, with a bar every 15 ft. Shift: Off-Grid, in a straight line to 0.1 ft. Then you are back in Select with the Ruler selected; a new one replaces it' },
      { keys: 'Drag its end / its line (Select)', action: 'Change its length and direction (click the Ruler first to select it) / move all of it in half Squares. Shift: Off-Grid' },
      { keys: 'Delete / Backspace, or its ✕', action: 'Remove the selected Ruler. Esc does too, and an unselected one once it has nothing else to do and no Reading window, Vault or On this Map to close; opening another Map also removes it' },
    ],
  },
  {
    title: 'Tokens',
    rows: [
      { keys: 'Place (Vault)', action: 'Pick a Stat Block to place Tokens of; or drag its row onto the Map for one Token' },
      { keys: 'Click (Place Token)', action: 'Place a Token; each click places another. Shift: Off-Grid. Esc stops' },
      { keys: 'Drag a Token (Select)', action: 'Move it; Shift: Off-Grid. A readout above it shows its speeds and how far it moves' },
      { keys: 'Click (Path)', action: 'With one Token selected, add a waypoint from where it is (snapped to Square centres; free points for an Off-Grid Token). Without one, select the Token clicked. A readout above the Token shows its speeds (amber once passed, red past double) and the feet' },
      { keys: 'Enter or double-click (Path)', action: 'Move the Token along the Path; it keeps the dashed Path until Send, when players see it travel. Ctrl+Z then takes back the whole move; a later drag or Revert drops the Path' },
      { keys: 'Esc (Path)', action: 'Cancel the Path being drawn, keeping the Token selected' },
      { keys: 'Ctrl+Z, Backspace or right-click (Path)', action: 'Take back the last waypoint' },
      { keys: 'Right-click a Token (Select)', action: 'Select it and open its menu: Move to Map' },
      { keys: 'Delete / Backspace', action: 'Remove the selected Token (while drawing a Polygon, Backspace takes back a corner instead)' },
    ],
  },
  {
    title: 'Combat',
    rows: [
      { keys: 'T', action: 'Open or close the Combat Tracker. It opens by itself when the first Token is placed and when you Start combat from its header; once you close it, it stays closed. The Combat Tracker button on the Dock does the same. Closed during Combat it leaves a small bar with whose turn it is, Previous and Next turn, and a button that opens it again' },
      { keys: 'Start combat', action: 'Opens the Start combat screen: every Token (seen or not) and PC takes part unless unticked (a Token at 0 HP starts unticked), sorted highest initiative first; monsters are pre-rolled (Reroll rolls again), PCs\' initiative is typed. The Lair is a row at 20 (losing ties) when there are lair actions; untick it to leave it out. Add PC at the bottom adds a PC to the Project, ticked. Begin starts Round 1 in the order shown; the unticked wait under Not in combat, each with Add to combat' },
      { keys: 'Tab / Shift+Tab (Start combat)', action: 'Move down / up the initiative boxes; leaving a box moves its row to its place only if you changed its initiative' },
      { keys: 'Enter (Start combat)', action: 'In an initiative box: leave it, moving its row to its place if you changed it (as Tab or a click elsewhere does). In Add PC: add the PC' },
      { keys: 'Ctrl/Shift-click names, G (Start combat)', action: 'Pick monsters and Group them: one roll for the Group, renamable, Ungroup splits it' },
      { keys: 'Enter (Add PC, in Combat)', action: 'In the PC name: move to its initiative box. In the initiative box: add the PC (blank joins last, marked missing)' },
      { keys: 'Add to combat (a PC)', action: 'Put the PC in the turn order and the cursor in its initiative box' },
      { keys: 'PC from sheet… (Add PC)', action: 'Make a PC from a More Purple More Better character sheet (PDF), named after its character; its Details show its Combat options (spell slots, actions, bonus actions and reactions with the spells for each, and limited-use features, with their Charges) above the Character Sheet. Tick the box before a spell under Can prepare in its Spells to add it to the Combat options. Import sheet… there gives one to a PC you have, and Re-import reads the PDF again after a level up. Players never see it' },
      { keys: 'Add spells to the Library (after a sheet import)', action: 'Tick which of the sheet\'s spells to add to the Library, and which of the Library\'s to fill in with details they lack. Add adds the ticked ones and Add none adds nothing; the app does not ask about them again until the sheet says something else. Then Resolve duplicates shows the spells that differ side by side: Keep both leaves the Library as it is and the PC keeps what the sheet says, Skip gives the PC the Library\'s version, and Replace the Library\'s changes the Library. Set all to sets every row to one of the first two; Apply does it. Spells of which the sheet has only the name are counted, not added. Esc closes either window and decides nothing about what it asks: the next import of that sheet asks again' },
      { keys: 'Click a spell (Combat options, Character Sheet)', action: 'Show its casting time, range, save, duration and text as that PC casts it: as your Library has the spell, with what the PC\'s features changed and the feature\'s name beside it, or "this PC". Under the spell in the Combat options, in the Details or the Turn box, and in the Character Sheet, in the Details or its window; click it again, or press Esc, to close it. A turn change closes it in the Turn box' },
      { keys: 'Place on a spell (Combat options)', action: 'Put that spell’s area on the Map: it follows the mouse until you click, whichever Token is selected, and Esc goes back to the tool used before. Turn a cone or line afterwards by the handle at its end. Only on spells that are built in or in your Library; it spends no spell slot' },
      { keys: 'Concentrate on a spell (Combat options)', action: 'During Combat, mark the PC as Concentrating on that spell, for its duration when that is in rounds or minutes. It is in the details of a concentration spell without Place; placing a concentration Spell does the same. It replaces the mark before, and on the same spell starts its duration again; end it on the Combat Tracker row, which also offers to remove the Effect Markers placed for it' },
      { keys: 'Click a Charge (Combat options)', action: 'Spend spell slots or a feature\'s Charges up to that pip; click the last filled pip to restore it. More than 6 are a number of what is left: − spends one, + restores one, or type it and press Enter' },
      { keys: 'Short rest / Long rest (a PC)', action: 'In the Details of a PC with a Character Sheet, below its Combat options: a short rest restores the Charges the sheet says come back then, and a warlock\'s spell slots when no other class gives slots; a long rest restores those, the long rest features and every spell slot. Anything else, such as dawn, you restore by hand. Prepared spells stay ticked. A greyed-out rest has nothing to restore' },
      { keys: 'Rest all PCs (the tent in the Combat Tracker\'s header)', action: 'Outside Combat, with a PC that has a Character Sheet: a short or long rest for all of them, as one Undo step' },
      { keys: 'Place a Token in Combat', action: 'It joins at once with a rolled initiative, marked new until you change it' },
      { keys: 'N', action: 'Next turn, as the Next turn button at the Combat Tracker\'s foot, or on the small bar while that is closed, does (Dead monsters are skipped; after the last turn a new Round starts). The Turn box under the Combat Tracker shows the new turn, with the Combat options of a PC that has a Character Sheet; with something selected the open tab stays open, and only the turn\'s tab changes' },
      { keys: 'Shift+N', action: 'Previous turn, as ‹ beside the Next turn button does' },
      { keys: 'Move a monster in its turn', action: 'Paths, drags and arrow-key steps add up in the readout above its Token ("Moved 35 ft"), counting every second diagonal as 10 ft; it starts at 0 as its turn (or its Group\'s) starts, and Previous turn or Ctrl+Z bring the count back. A move in another Combatant\'s turn does not count, so the readout shows it apart ("not its turn: 20 ft"). Players never see it' },
      { keys: 'Click Traits, Legendary or Lair in the Turn box', action: 'Open or fold that section; the number is how many lines it has. It stays so on later turns, except that Legendary opens by itself on a turn without Actions or Combat options, such as that of a PC without a Character Sheet, and Lair on the Lair\'s turn' },
      { keys: 'Click a line in the Turn box', action: 'Show its full text; click it again to close it. Place on a line places its area from that Combatant\'s Token' },
      { keys: 'Click a Combat Tracker row', action: 'Select it (a monster\'s Token, as a click on the Map) and show its Details under the Combat Tracker, during Combat in a tab beside the turn\'s: its Stat Block, initiative, Conditions and counters. A Token under a panel or out of the window comes into the middle of the Map you can see' },
      { keys: 'Click a Token (Select)', action: 'Show its Details there too, selected already or not, also with the Combat Tracker closed. Dragging the Token that is selected already leaves the open tab as it is' },
      { keys: 'Click a tab under the Combat Tracker (in Combat)', action: 'Show the turn, on the tab of the Combatant whose turn it is, or the Details, on that of the one selected; its ✕ deselects. The tabs are there while something is selected; with the Combat Tracker closed there are only the Details' },
      { keys: 'Click Name, colour, hide, delete (Details, in Combat)', action: 'Open or fold those controls and Move to Map…, or a PC\'s name, colour and Remove PC. Folded at first; it stays as you leave it. Outside Combat they are always open' },
      { keys: 'Click a bar in a PC\'s Character Sheet (Details)', action: 'Open or fold that section; the number is how many there are in it. Abilities and saves and Attacks are open at first, Skills, Class features, Feats, Spells and Not read are folded. It stays as you leave it, for every PC, in and out of Combat, while the app runs' },
      { keys: 'Open sheet (Details of a PC)', action: 'Show the PC\'s whole Character Sheet in an Item window, to read: every section open, with its actions, limited-use features and spell slots, the Charges left and the spells you ticked as prepared. Click a spell to read it, also one that the Combat options leave out. The window is kept open: Esc inside it closes the open spell, then the window, as its X does. A Re-import shows in it at once; it closes when you remove the PC' },
      { keys: 'Click a PC\'s mark (on its row or in its Details)', action: 'Pick the PC\'s colour on the Turn Order Strip; the click does not select the row. In Combat the one in the Details is under Name, colour, remove' },
      { keys: '+ on a Combat Tracker row, or + Condition… in the Details', action: 'Open the Conditions box for that Combatant: type to filter Concentrating, the 5e conditions, your Custom Conditions and its Tags; typed text that matches none is offered as a Tag (DM only) first, then as a new Custom Condition' },
      { keys: '↑/↓ and Enter (Conditions box)', action: 'Highlight an entry and choose it, then pick how long and press Enter to put it on. Choosing one already on (ticked) takes it off, and Ctrl+Z puts it back; choosing Concentrating while it is on asks for the spell and how long again and replaces the mark' },
      { keys: 'Esc (Conditions box)', action: 'Close it, or from how long back to the list; with the Fog Edge and Backdrop menu open it closes only the box. A click outside closes it too' },
      { keys: 'Drag a row\'s grip (⋮⋮)', action: 'On the Start combat screen and in the Combat Tracker during Combat: the row follows the pointer and the others slide aside to show where it lands; its initiative stays (typing a new one later moves it by initiative again). A monster whose gap is inside a Group (indented, under its header or between or just under its members) joins it; anywhere else it is out of every Group, so a member dragged out leaves it right there. PCs and the Lair skip over Groups. Esc, or letting go outside the list, cancels. Near the top or bottom edge the list scrolls. Begin keeps the order of the Start combat screen' },
      { keys: 'Drag a Group header\'s grip (⋮⋮)', action: 'Moves the whole Group as one block (it shows as its header with +N members while dragged); members keep their order and shared initiative. Groups are never merged by dragging: use Group (G)' },
      { keys: 'Ctrl-click / Shift-click a row', action: 'Select several monster rows (Shift: every row between); the Details show the one clicked' },
      { keys: 'G', action: 'Group: join the selected monsters into a Group, which rolls initiative once (d20 + their average modifier). Each member still takes its own turn; Ungroup on its header splits it. Groups end with Combat' },
      { keys: 'Esc / click empty Map', action: 'Deselect: the Details close, and during Combat the turn shows again' },
      { keys: '5 / +5 in the HP box, Enter', action: 'Damage (5 or -5; temp HP soaks it first) or heal (+5) a monster, on its row or in its Details; in or out of Combat' },
    ],
    notes: ['Tracker changes never wait for Send, and Ctrl+Z undoes them like any other edit.'],
  },
  {
    title: 'View',
    rows: [
      { keys: 'Wheel', action: 'Zoom your own view (unless the Table View tool is over the Table View rectangle)' },
      { keys: 'Drag empty space / right-drag', action: 'Pan your view. The whole Map is fitted between the panels when it opens and when the app window changes size, until you pan or zoom, or a click on a Combat Tracker row brings its Token into sight' },
      { keys: 'Drag a panel\'s inner edge', action: 'Make the Combat column, or what is open under the Dock, wider or narrower (from 280 px: the column until just before the Hotbar, the rest up to 700, as far as the others leave room; remembered for every Project). Arrow keys on a focused edge move it too. Panels lie over the Map and never move it' },
    ],
  },
  {
    title: 'Table View window',
    rows: [],
    notes: [
      'Players never interact with it; everything is done on the DM View.',
      'While nothing was Sent yet, Show and Send in the Send box opens it with the Map you have open. After that, Show Table View there opens it with the last Send. Show Table View in Settings never Sends, so before the first Send it opens a black window.',
      'Apart from what is live (Effect Markers, Pings, the Ruler and Combat), it only changes on Send. Revert puts the DM View back to what players see.',
      'Esc on a Fullscreen Table View window drops it to Windowed; pick the Table Display again in Settings, Table View, to put it back.',
    ],
  },
]

export function App() {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<MapView | null>(null)
  /** The Map view once ready, for the Note Pins drawn over it. */
  const [mapView, setMapView] = useState<MapView | null>(null)
  const [model, setModel] = useState<DmViewModel | null>(null)
  /** Which of the Projects opened the model is of (`api.onDmModel`). */
  const [opened, setOpened] = useState(0)
  const [status, setStatus] = useState<AppStatus | null>(null)
  const appearance = appearanceOf(status)
  /** The Theme as a colour being dragged in its editor would make it: for the DM View only, until it is saved (#423). */
  const [draftTheme, setDraftTheme] = useState<Theme | null>(null)
  const theme = useMemo(() => draftTheme ?? currentTheme(appearance), [draftTheme, appearance])
  useEffect(() => applyTheme(theme), [theme])
  const onTheMap = useMemo(() => mapColours(theme), [theme])
  const animations = status?.animations ?? true
  const [tool, setTool] = useState<Tool>('select')
  /** The Fog brush's radius in feet (ADR-0030), kept until the app restarts. */
  const [fogBrushFt, setFogBrushFt] = useState(FOG_BRUSH_FT.start)
  /** The Stack picker, while it is open. */
  const [stackPicker, setStackPicker] = useState<StackPickerState | null>(null)
  /** A Token's menu (Move to Map), while it is open. */
  const [tokenMenu, setTokenMenu] = useState<TokenMenuState | null>(null)
  const [selection, setSelectionState] = useState<Selection>(emptySelection)
  const [calibrationPoints, setCalibrationPoints] = useState<Point[]>([])
  const [error, setError] = useState<string | null>(null)
  const [openDialog, setOpenDialog] = useState<'file' | 'settings' | 'help' | 'startCombat' | null>(null)
  /** The page Settings opens on: the last one used, until the app restarts. */
  const [settingsPage, setSettingsPage] = useState<SettingsPage>('tableView')
  const [newAreaInverse, setNewAreaInverse] = useState(false)
  /** Bumped by Ctrl+Space to open the search afresh; 0 while it is closed. */
  const [noteSearch, setNoteSearch] = useState(0)
  /** The room between the panels, to tell where the Hotbar stands. */
  const [mapArea, setMapArea] = useState({ left: 0, width: 0 })
  const mapAreaRef = useRef<HTMLDivElement>(null)
  /** The window's width, to tell where the Hotbar stands and how wide the panels can be. */
  const [windowWidth, setWindowWidth] = useState(window.innerWidth)
  /** The Token a click on its Combat Tracker row brings into sight; a new object for each click. */
  const [shownToken, setShownToken] = useState<{ tokenId: string } | null>(null)
  /** The Stat Block the Place Token tool places. */
  const [placing, setPlacing] = useState<Placing | null>(null)
  /** The Note, image or Story Board, by its path, that Pin on Map pins. */
  const [pinning, setPinning] = useState<string | null>(null)
  /** The area the Place Area tool places, picked from a Token's Stat Block. */
  const [placingEffect, setPlacingEffect] = useState<PlacingEffect | null>(null)
  const placingEffectRef = useRef(placingEffect)
  placingEffectRef.current = placingEffect
  /** The filters of the Vault's sections (#397), kept while it is closed and cleared when the app restarts (ADR-0023). */
  const [vaultFilters, setVaultFilters] = useState<VaultFilters>(NO_VAULT_FILTERS)
  /** The Library as last read: its Spells for the Spell search and Stat Blocks' "place" buttons (ADR-0022), all of it for Library references (#327). */
  const { library, setLibrary, show: showLibrary, reload: reloadLibrary, imageFailures } = useLibrary(setError)
  const librarySpells = useMemo(() => library?.spells ?? [], [library])
  const newAreaInverseRef = useRef(newAreaInverse)
  newAreaInverseRef.current = newAreaInverse
  /** The import box of Import from Notion… is open: apart from `openDialog`, as the DM View stays usable while it imports. */
  const [notionImportOpen, setNotionImportOpen] = useState(false)
  const openDialogRef = useRef(openDialog)
  /** The question in the in-app confirm dialog (#139), with how to answer it. */
  const [asking, setAsking] = useState<{ question: string; confirmLabel: string; otherLabel?: string; primary?: boolean; answer: (ok: boolean | 'other') => void } | null>(null)
  const focusInitiativeOf = useRef<string | null>(null)
  /** A question is waiting: the shortcuts are off, and another ask is answered Cancel rather than replacing it. */
  const askingRef = useRef(false)
  const ask = useCallback<Ask>(
    (question, confirmLabel, otherLabel, primary) =>
      new Promise((resolve) => {
        if (askingRef.current) return resolve(false)
        askingRef.current = true
        setAsking({ question, confirmLabel, otherLabel, primary, answer: (ok) => ((askingRef.current = false), resolve(ok)) })
      }),
    [],
  )
  openDialogRef.current = openDialog
  const fullScreenRef = useRef(false)
  /** Whose an Esc is, by where the focus is (`escapeTakenBy`). */
  const escTaker = useCallback(
    // What is half drawn on the Map waits under a Story Board in full screen.
    (focus: EscFocus) => escapeTakenBy(focus, { busy: !fullScreenRef.current && !!viewRef.current?.hasWorkInProgress(), placing: isPlacingTool(toolRef.current) }),
    [],
  )
  const itemWindows = useItemWindows(ask, useCallback(() => escTaker('window') === 'map', [escTaker]), setError)
  const { leave: leaveItemWindows, leaveApp, leaveNotesFor, setWindows: setItemWindows, open: openItem, closeNote: closeItemWindows, escCloses, closeByEsc, vault, saveNotes, noteMoved, libraryUnsaved: itemWindowsLibraryUnsaved } = itemWindows
  const { toggle: toggleVault, openItem: openFromVault } = vault
  /** A Story Board fills the DM View (#530): the Map's keys do nothing. */
  const fullScreen = !!coveringBoard(itemWindows.windows)
  fullScreenRef.current = fullScreen
  /**
   * Switches Project with `action`, first asking about unsaved edits in the Item windows (#139), which would otherwise be
   * lost or saved into the other Project's Notes folder.
   */
  const switchProject = useCallback(
    async (action: () => Promise<DispatchResponse>): Promise<DispatchResponse> => {
      if (!(await leaveItemWindows())) return { ok: true, result: { canceled: true } }
      return action()
    },
    [leaveItemWindows],
  )
  /** What is open where, and how wide (panelArrangement.ts). */
  const { panels, panelsRef, widthsKnown, arrange } = usePanelArrangement(status)
  /**
   * Lets the DM pick another Library folder, from Settings or the Vault, first asking about unsaved edits in every Item
   * window with a Library item: they belong to the Library that goes. Notes stay as they are.
   */
  const chooseLibraryFolder = async () => {
    if (itemWindowsLibraryUnsaved() && !(await leaveUnsaved(ask, 'The Library has edits you have not saved. Leave them without saving?'))) return
    const r = await api.chooseLibraryFolder()
    if (!r.ok) return setError(r.error)
    if (r.library.folder === library?.folder) return
    setItemWindows(closeOnLibrarySwitch)
    showLibrary(r.library)
  }
  /** Show to players closes the Note's window, leaving only its Handout outline (#329). */
  const closeShownNote = useCallback((path: string) => void closeItemWindows(path), [closeItemWindows])
  const modelRef = useRef(model)
  modelRef.current = model
  // A window with a Character Sheet goes with its PC, or with the sheet on it (#402).
  useEffect(() => {
    if (model) setItemWindows((ws) => closeGoneSheets(ws, model.pcs.filter((pc) => pc.sheet).map((pc) => pc.id)))
  }, [model, setItemWindows])
  // Every Note open in an Item window is watched for changes on disk; a Story Board's window watches its own files.
  // So are the files shown Handouts read, images too: an edit there is an Unsent Change.
  const [handoutFiles, setHandoutFiles] = useState<string[]>([])
  const openNotes = itemWindows.windows.map((w) => currentNote(w.history))
  const watchedNotes = JSON.stringify([...new Set([...openNotes.filter((p): p is string => !!p && fileKind(p) === 'Note'), ...handoutFiles])].sort())
  const notesFolder = model?.notesFolder ?? null
  useEffect(() => watchFiles('open Notes and Handouts', JSON.parse(watchedNotes)), [watchedNotes, notesFolder])
  const openPin = useCallback((pin: NotePin, how: Pick<OpenHow, 'keep' | 'from'>) => openItem({ path: pin.path }, how), [openItem])
  /** Opens a Note the search found, in the Reading window or one that is kept open. */
  const openNote = useCallback((path: string, how: Pick<OpenHow, 'keep' | 'target'>) => openItem({ path }, how), [openItem])
  /** Opens one from the Vault's tree, whose row keeps the focus while it is in sight: F2, Del and Ctrl+Z are the tree's right after the click. */
  const openFromTree = useCallback((path: string, { keep }: { keep: boolean }) => openFromVault({ path }, { keep, quiet: true }), [openFromVault])
  const notesList = useNotesList(notesFolder, vault.open || itemWindows.floating.waiting.length > 0 || openNotes.some(Boolean))
  /** Asks for a Notes folder, from the Vault or Settings. The Notes that wait for one come back when it has them. */
  const chooseNotesFolder = useCallback(
    () =>
      leaveNotesFor(async () => {
        const r = await api.chooseNotesFolder()
        if (!r.ok) setError(r.error)
        return r.ok && !!r.value
      }),
    [leaveNotesFor],
  )
  const notesUndo = useNotesUndo(notesFolder)
  const statusRef = useRef(status)
  statusRef.current = status
  const toolRef = useRef(tool)
  toolRef.current = tool
  /** The tool in hand when the selection was made; forgotten once another is taken, whose options then show (`aboveHotbar`). */
  const [selectedWith, setSelectedWith] = useState<Tool | null>(null)
  if (selectedWith && selectedWith !== tool) setSelectedWith(null)
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  /** The arrow keys' current run (#160): a new one starts at every selection change, so it ends the run's undo step. */
  const nudgeRunRef = useRef(0)
  const setSelection = useCallback((next: Selection) => {
    // Keep the ref current too: the two clicks of a double-click arrive before React re-renders.
    if (next !== selectionRef.current) nudgeRunRef.current++
    selectionRef.current = next
    setSelectionState(next)
    setSelectedWith(toolRef.current)
    arrange((now) => showSelectedAreas(now, next.areaIds.length > 0))
  }, [arrange])

  const report = useCallback((response: DispatchResponse) => {
    if (!response.ok) setError(response.error)
    return response
  }, [])
  const [importingSheets, setImportingSheets] = useState(0)
  // What main asks about the spells of a sheet just imported (#488), and which of those the DM sees.
  const [spellAsk, setSpellAsk] = useState<SheetSpellAsk | null>(null)
  const [shownSpellAsk, setShownSpellAsk] = useState<number | null>(null)
  useEffect(() => api.onSheetSpells(setSpellAsk), [])
  /**
   * Runs a Character Sheet import (#277); a PC made from the sheet is selected, so its Details show it. During
   * Combat that PC joins, and its initiative box takes the cursor (#271).
   */
  const importSheet = useCallback(
    async (run: () => Promise<DispatchResponse>) => {
      setImportingSheets((n) => n + 1)
      try {
        const r = report(await run())
        if (!r.ok || !r.result.createdId) return
        if (modelRef.current?.combat) focusInitiativeOf.current = r.result.createdId
        setSelection(selectPc(r.result.createdId))
      } finally {
        setImportingSheets((n) => n - 1)
      }
    },
    [report, setSelection],
  )
  // The guided tour (#282) starts by itself only on this computer's first start.
  const [touring, setTouring] = useState(false)
  useEffect(() => {
    if (status?.tourSeen === false) setTouring(true)
  }, [status?.tourSeen])
  const startTour = () => {
    setOpenDialog(null)
    // It points at the panels, which a Story Board in full screen hides.
    setItemWindows((ws) => ws.map((w) => ({ ...w, full: false })))
    setTouring(true)
  }
  const endTour = () => {
    setTouring(false)
    void api.markTourSeen()
  }
  const previewFogEdge = useCallback((edge: FogEdge | null) => viewRef.current?.setFogEdgePreview(edge), [])
  const dispatch = useCallback((command: Command) => api.dispatch(command).then(report), [report])
  const pinsHere = model?.notePins
  const handoutActions = useCallback(
    (path: string) => <HandoutToggle path={path} pins={pinsHere ?? []} dispatch={dispatch} onShow={closeShownNote} />,
    [pinsHere, dispatch, closeShownNote],
  )

  const detail = model ? detailView(model, selection) : null
  const [combatTabs, pickCombatTab] = useCombatTabs(detail, !!model?.combat)

  // Map view lifecycle.
  useEffect(() => {
    const view = new MapView(hostRef.current!, {
      onAreaClick(areaId, shift) {
        setSelection(clickArea(selectionRef.current, areaId, shift))
      },
      onAreaDoubleClick(areaId) {
        const area = modelRef.current?.areas.find((a) => a.id === areaId)
        if (!area) return
        const { selection, command } = doubleClickArea(selectionRef.current, area)
        setSelection(selection)
        dispatch(command)
      },
      onEmptyClick(shift) {
        if (!shift) setSelection(emptySelection)
      },
      onMarkerSelect(markerId) {
        setSelection(selectMarker(markerId))
      },
      onTokenSelect(tokenId) {
        setSelection(selectToken(tokenId))
      },
      onTokenClick() {
        pickCombatTab('details')
      },
      onStackPicker(items, at) {
        setStackPicker({ items, at })
      },
      onTokenMenu(tokenId, at) {
        setTokenMenu({ tokenId, at })
      },
      /** The new marker is selected, back in Select; with Alt held the tool stays active so more can be placed. */
      onMarkerPlaced(markerId, keepTool) {
        setSelection(selectMarker(markerId))
        if (!keepTool) setTool('select')
      },
      /** One area per "place" button: the new marker is selected so its duration can be changed at once. */
      onAreaPlaced(markerId) {
        const recent = placingEffectRef.current && recentSpellCommand(placingEffectRef.current)
        if (recent) dispatch(recent)
        setSelection(selectMarker(markerId))
        setTool('select')
      },
      /** One pin per Pin on Map. */
      onNotePinned() {
        setTool('select')
      },
      onShapeDrawn(shape: ShapeInput) {
        const command = shapeCommand(shape, modelRef.current?.areas ?? [], selectionRef.current.areaIds, newAreaInverseRef.current)
        dispatch(command).then((r) => {
          if (!r.ok || command.type !== 'addArea') return
          // The choice is for one Area only, so the next one is a normal Area unless the DM ticks it again.
          setNewAreaInverse(false)
          if (r.result.createdId) setSelection(selectAreas([r.result.createdId]))
        })
      },
      onRulerPlaced() {
        setSelection(selectRuler())
        setTool('select')
      },
      onRulerSelect() {
        setSelection(selectRuler())
      },
      onMapPieceSelect(mapPieceId) {
        setSelection(selectMapPiece(mapPieceId))
      },
      onCalibrationPoints: setCalibrationPoints,
      onError: setError,
    })
    viewRef.current = view
    const unsubscribers = [
      api.onDmModel((m, opened) => {
        setModel(m)
        setOpened(opened)
        arrange((now) => trackerAfterModel(now, { tokenCount: m.tokens.length }))
        view.setModel(m)
      }),
      api.onStatus(setStatus),
    ]
    // Before the view has started, which takes longer than the model takes to come: the Map's images load meanwhile (#513).
    api.ready()
    // React's StrictMode mounts this twice in development: the first view is destroyed before its init ends, and must
    // not become mapView, or the Note Pins follow a dead view that never pans or zooms.
    let live = true
    view.init().then(() => live && setMapView(view))
    return () => {
      live = false
      unsubscribers.forEach((u) => u())
      view.destroy()
    }
  }, [dispatch, setSelection, arrange, pickCombatTab])

  useEffect(() => {
    viewRef.current?.setTool(tool)
    setStackPicker(null)
    setTokenMenu(null)
    // The map view drops its calibration corners on a tool change; keep the panel's two-corner flow in step.
    setCalibrationPoints([])
  }, [tool])
  useEffect(() => viewRef.current?.setSelection(selection), [selection])
  // Once the click's change to the Combat column is drawn, so the Token comes clear of it.
  useEffect(() => {
    if (shownToken) viewRef.current?.showToken(shownToken.tokenId)
  }, [shownToken])
  // The panels a new Map comes with (the Combat Tracker, at the width the app remembers) are drawn.
  // The Hotbar and the Send box follow the room between them a moment later, so wait for that. They can be there before the
  // view has started.
  useLayoutEffect(() => {
    const room = mapAreaRef.current?.getBoundingClientRect()
    if (model && widthsKnown && room?.left === mapArea.left && room.width === mapArea.width) viewRef.current?.panelsDrawn()
  }, [model, widthsKnown, mapArea, mapView])
  useEffect(() => viewRef.current?.setPlacing(placing), [placing])
  useEffect(() => viewRef.current?.setPinning(pinning), [pinning])
  useEffect(() => viewRef.current?.setFogBrushFt(fogBrushFt), [fogBrushFt])
  useEffect(() => viewRef.current?.setPlacingEffect(placingEffect), [placingEffect])
  useEffect(() => viewRef.current?.setMapColours(onTheMap), [onTheMap])
  useEffect(() => viewRef.current?.setAnimations(animations), [animations])
  // Leaving the Place Area tool drops the picked area.
  useEffect(() => {
    if (tool !== 'area') setPlacingEffect(null)
  }, [tool])

  /** A "place" button on a Token's Stat Block: places that area as an Effect Marker. */
  const placeEffect = useCallback<PlaceEffect>((effect, casterTokenId) => {
    setPlacingEffect({ effect, casterTokenId })
    setTool('area')
  }, [])
  /** A Spell placed from the Spell search or Search all: placed from `spellCaster`, Esc going back to the tool used before. */
  const placeSpell = useCallback((spell: WithArea<Spell>) => {
    const from = toolBeforePlacing(toolRef.current, placingEffectRef.current)
    setPlacingEffect(pickSpell(spell, spellCaster(selectionRef.current, modelRef.current?.combat ?? null), from))
    setTool('area')
  }, [])
  const placingArea = tool === 'area'
  /** A spell placed from a PC's Character Sheet (#441), Esc also going back to the tool used before. */
  const placeSheetSpell = useMemo<PlaceSheetSpell>(
    () => ({
      place: (spell, pcId) => {
        setPlacingEffect(pickSheetSpell(spell, pcId, toolBeforePlacing(toolRef.current, placingEffectRef.current)))
        setTool('area')
      },
      placing: placingArea,
    }),
    [placingArea],
  )
  // Opening a Project adds what it holds to the Library (ADR-0036): say how many, reload, and ask about clashes.
  const [intake, setIntake] = useState<LibraryIntake | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(
    () =>
      api.onLibraryIntake((next) => {
        setNotice(intakeMessage(next))
        setIntake(next.clashes.length ? next : null)
        void api.loadLibrary().then((r) => r.ok && setLibrary(r.library))
      }),
    [setLibrary],
  )
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])
  // The Library is read on start, without its Token Images and quietly, and again each time the Vault opens.
  useEffect(() => void api.loadLibrary().then((r) => r.ok && setLibrary(r.library)), [setLibrary])
  useEffect(() => {
    if (vault.open) void reloadLibrary()
  }, [vault.open, reloadLibrary])
  const addToLair = useCallback(({ name, actions }: LairList) => dispatch({ type: 'addLairActions', heading: name, actions }).then((r) => r.ok), [dispatch])
  // The Vault draws its rows again with each new one of these.
  const [fiveEIcons, damageTypeTextures] = [useKept(model?.fiveEIcons ?? {}), useKept(model?.markerTextures.damageTypes ?? {})]
  const shelf = useMemo<LibraryShelf>(
    () => ({ library, imageFailures, fiveEIcons, damageTypeTextures, onChange: showLibrary, onAddToLair: addToLair, onError: setError }),
    [library, imageFailures, fiveEIcons, damageTypeTextures, showLibrary, addToLair],
  )
  const libraryRefs = useMemo<LibraryRefs>(
    () => ({
      entries: library ? libraryEntries(library) : [],
      open: (entry, { keep }) => openItem({ kind: entry.kind, id: entry.id }, { keep }),
    }),
    [library, openItem],
  )
  const namedItems = useMemo(() => (library ? libraryItems(library) : []), [library])
  useSavedWindows(itemWindows, { model, opened, notes: notesList, entries: namedItems, onLibraryRead: setLibrary })
  // Leaving the Place Token tool drops the picked Stat Block, leaving Pin on Map the picked Note.
  useEffect(() => {
    if (tool !== 'token') setPlacing(null)
    if (tool !== 'notePin') setPinning(null)
  }, [tool])

  /** Picks a Stat Block, in the Vault or Search all, to place Tokens of. */
  const placeFromLibrary = useCallback(async (statBlock: LibraryStatBlockView) => {
    setPlacing(await withTokenImage(statBlock))
    setTool('token')
  }, [])

  /** Before placing something picked over the Map, or the first Esc would close that menu and not end the placing. */
  const leaveFogEdge = useCallback(() => arrange((now) => (now.panel === 'fogEdge' ? closePanel(now) : now)), [arrange])
  /** Place on a row of Search all (#343) or the Vault (#396). */
  const placeEntry = useCallback(
    (entry: PlaceableEntry) => {
      leaveFogEdge()
      switch (entry.kind) {
        case 'Spell':
          return placeSpell(entry.spell)
        case 'Stat Block': {
          const statBlock = library?.statBlocks.find((s) => s.id === entry.id)
          if (statBlock) void placeFromLibrary(statBlock)
          return
        }
        default:
          entry satisfies never
      }
    },
    [library, placeSpell, placeFromLibrary, leaveFogEdge],
  )
  /** The Stat Block whose row the DM drags from the Vault, by its id. */
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const dragged = draggedId !== null && library?.statBlocks.find((s) => s.id === draggedId)

  /** Pin on Map on a row of the Vault's Notes (#399). */
  const pinOnMap = useCallback(
    (path: string) => {
      leaveFogEdge()
      setPinning(path)
      setTool('notePin')
    },
    [leaveFogEdge],
  )
  // A Note picked in one Notes folder is not one of another's, nor of another Project's.
  useEffect(() => {
    setPinning(null)
    setTool((now) => (now === 'notePin' ? 'select' : now))
  }, [opened, notesFolder])
  /** The Note, image or Story Board the DM drags from the Vault's tree, onto the Map or a folder. */
  const [draggedNote, setDraggedNote] = useState<string | null>(null)
  const onNoteMoved = useCallback(
    (from: string, to: string) => {
      void dispatch({ type: 'moveNotePins', from, to })
      noteMoved(from, to)
    },
    [dispatch, noteMoved],
  )
  const hasMap = !!model?.map
  const markedNote = lastUsedNote(itemWindows.windows)
  const vaultNotes = useMemo<ComponentProps<typeof Vault>['notes']>(
    () => ({
      folder: notesFolder,
      list: notesList,
      current: markedNote,
      onOpen: openFromTree,
      onPin: hasMap ? pinOnMap : null,
      onDrag: setDraggedNote,
      onChooseFolder: () => void chooseNotesFolder(),
      onImportNotion: () => setNotionImportOpen(true),
      ask,
      onError: setError,
      undos: notesUndo,
      saveNotes,
      onMoved: onNoteMoved,
    }),
    [notesFolder, notesList, markedNote, openFromTree, hasMap, pinOnMap, chooseNotesFolder, ask, notesUndo, saveNotes, onNoteMoved],
  )
  const windowsFade = isPlacingTool(tool) || dragged ? 'all' : draggedNote !== null ? 'windows' : null

  // Drop selections that no longer exist (after undo, delete or opening another Project).
  useEffect(() => {
    if (!model) return
    const pruned = pruneSelection(selectionRef.current, model)
    if (pruned !== selectionRef.current) setSelection(pruned)
  }, [model, setSelection])

  /** Map Pieces… or Calibrate… in a Map tab's menu (#345): opens that Map if needed, then the tool with its options. */
  const setUpMap = async (mapId: string, next: MapSetupTool) => {
    if (mapId !== modelRef.current?.openMapId && !(await dispatch({ type: 'openMap', mapId })).ok) return
    // Corners clicked on the Map open before are not for this one.
    viewRef.current?.cancelDraft()
    setCalibrationPoints([])
    setTool(next)
  }

  /** Add Map Piece (ADR-0017): picks a file, then selects the new Map Piece in the Map Pieces tool to drag into place. */
  const addMapPiece = useCallback(async (): Promise<DispatchResponse> => {
    const r = report(await api.addMapPiece())
    if (r.ok && r.result.createdId) {
      setTool('pieces')
      setSelection(selectMapPiece(r.result.createdId))
    }
    return r
  }, [report, setSelection])

  const revertToPlayers = useCallback(async () => {
    const unsent = modelRef.current?.unsent
    if (!unsent || unsent.count === 0) return
    const changes = `${unsent.count} Unsent Change${unsent.count === 1 ? '' : 's'}`
    if (await ask(`Revert ${changes} so your screen matches what players see? (Undo with Ctrl+Z)`, 'Revert')) dispatch({ type: 'revert' })
  }, [dispatch, ask])

  /**
   * Next (1) or Previous (-1) turn. The selection stays as it is: the Turn box shows the new turn, or the Details
   * stay on what the DM selected, with the new turn in the tab beside them (ADR-0024, #391).
   */
  const turn = useCallback((step: 1 | -1) => void dispatch({ type: step === 1 ? 'nextTurn' : 'previousTurn' }), [dispatch])

  /** The Group button and G (ADR-0015): joins the selected monster rows in Combat into a Group. */
  const groupSelected = useCallback(() => {
    const m = modelRef.current
    const ids = m ? groupableCombatants(m, selectionRef.current) : []
    if (ids.length >= 2) dispatch({ type: 'groupCombatants', combatantIds: ids })
  }, [dispatch])

  const toggleHelp = useCallback(() => setOpenDialog((open) => (open === 'help' ? null : 'help')), [])

  const send = useCallback(() => {
    // Enter Sends only when the Send box offers Send.
    const model = modelRef.current
    if (model && sendBoxState(model, statusRef.current).kind === 'ready') dispatch({ type: 'send' })
  }, [dispatch])

  /** The Project undo or redo. While a Path is being drawn, undo takes back its last waypoint instead (ADR-0026). */
  const projectUndo = useCallback(
    (step: UndoStep) => {
      if (step === 'undo' && viewRef.current?.undoDraft()) return
      dispatch({ type: step })
    },
    [dispatch],
  )

  // Ctrl+Z in a text field: the field's own undo first, then the Project undo (#139). The Start combat screen keeps
  // the keyboard to itself, so there it stops at the field, as in full screen, where the DM can't see the Map, and in
  // a Story Board and what it asks, which have an Undo of their own.
  useEffect(
    () => trackFieldUndo((step) => openDialogRef.current !== 'startCombat' && !fullScreenRef.current && !document.activeElement!.closest('.story-board, .board-menu') && projectUndo(step)),
    [projectUndo],
  )

  const [frameRateShown, setFrameRateShown] = useState(false)

  // Keyboard shortcuts.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement
      // A slider has no use for Ctrl+Z, so undo works right after dragging one.
      const undoOnSlider = target.matches('input[type=range]') && undoKey(e)
      const esc = e.key === 'Escape'
      const closesFogEdge = esc && !!target.closest('.fog-edge-menu')
      const inVault = target.closest<HTMLElement>('.vault')
      // The confirm dialog keeps every key: Ctrl+Space, J or L must not open something over a question.
      if (askingRef.current) return
      // Nor does any key reach what is under another dialog; Help keeps its own.
      if (dialogShows() && openDialogRef.current !== 'help') return
      // One press, one thing: something inside a window (a completion list, a menu) took this Esc, or it is held.
      if (esc && (e.defaultPrevented || e.repeat)) return
      // Nor is any key the Map's while a Story Board in full screen hides it, wherever the focus is.
      if (fullScreenRef.current && !leavesBoard(e)) return
      if (e.key === 'F7' && !e.repeat && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) return setFrameRateShown((shown) => !shown)
      // Ctrl+Space (never a bare Space) opens the search, from text fields and the Note editor too.
      if (e.code === 'Space' && e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && !openDialogRef.current) {
        e.preventDefault()
        setNoteSearch((n) => n + 1)
        return
      }
      // Ctrl+S saves the Note last worked in (#325), from anywhere but an open dialog; in a Note editor its own Ctrl+S already did.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!target.closest('.cm-editor') && !openDialogRef.current) noteEditors.save()
        return
      }
      // A Path being drawn is cancelled on its own, keeping its Token selected for another try.
      const busy = !!viewRef.current?.hasWorkInProgress()
      // A contenteditable is the Notes editor (CodeMirror), which keeps its keys.
      const inField = !!target.closest('input, textarea, select, [contenteditable="true"]')
      // A search field with text in it is cleared first, by the browser.
      const filledSearch = target.matches('input[type=search]') && !!(target as HTMLInputElement).value
      // Over a Story Board in full screen nowhere is as in the Vault: what lies on the board closes first, then it goes back to its window.
      const escFocus: EscFocus = target.closest('.item-window') ? 'window' : inVault ? (filledSearch ? 'filled search' : 'vault') : inField && !closesFogEdge ? 'field' : fullScreenRef.current ? 'vault' : 'map'
      const escTakenBy = escTaker(escFocus)
      if (esc ? !escTakenBy : inField && !undoOnSlider) return
      const ctrl = e.ctrlKey || e.metaKey
      const m = modelRef.current
      // From an Item window or the Vault, Del and Backspace never take something off the Map: there they are about what the window shows.
      const removes = (e.key === 'Delete' || e.key === 'Backspace') && !target.closest('.item-window, .vault')
      const arrow = arrowMove(e.key, toolRef.current, selectionRef.current)
      if (ctrl && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        projectUndo(e.shiftKey ? 'redo' : 'undo')
      } else if (ctrl && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        projectUndo('redo')
      } else if (esc && escTakenBy === 'vault') {
        closeByEsc(null)
      } else if (esc && underDock(panelsRef.current) === 'fogEdge' && m?.map) {
        // Here, not in the menu, so dialogs over it and text fields get their Esc first.
        arrange(closePanel)
      } else if (esc) {
        const drawingPath = toolRef.current === 'path' && busy
        // Placing a Spell found in the Spell search keeps the search, and the next Esc closes the Vault.
        if (inVault) {
          e.preventDefault()
          inVault.focus()
        }
        viewRef.current?.cancelDraft()
        if (drawingPath) return
        const after = afterEscape(toolRef.current, placingEffectRef.current, selectionRef.current)
        const closes = busy ? null : escapeCloses(toolRef.current, after.tool, selectionRef.current, { floating: escCloses(), panel: !!panelsRef.current.panel })
        if (closes === 'ruler' && m?.ruler) dispatch({ type: 'clearRuler' })
        if (closes === 'floating') closeByEsc(null)
        if (closes === 'opened') arrange(closePanel)
        setTool(after.tool)
        setCalibrationPoints([])
        setSelection(after.selection)
      } else if (e.key === 'Enter') {
        // Only a plain Enter Sends; Enter with Ctrl, Meta, Alt or Shift is left alone.
        if (ctrl || e.altKey || e.shiftKey) return
        // An open dialog keeps Enter for itself.
        if (openDialogRef.current) return
        // Enter Sends instead of pressing a focused button again (Space still does); a held Enter Sends once.
        e.preventDefault()
        if (e.repeat) return
        // Anything in progress on the Map wins: a Polygon with 3+ corners is finished; a shorter Polygon draft, a drag
        // or Grid calibration clicks make Enter do nothing. Finish first, so a finished Polygon is no longer in progress.
        const view = viewRef.current
        if (view?.finishPolygon()) return
        if (view?.hasWorkInProgress()) return
        send()
      } else if (removes && toolRef.current === 'pieces' && selectionRef.current.mapPieceId) {
        dispatch({ type: 'removeMapPiece', mapPieceId: selectionRef.current.mapPieceId })
      } else if (removes && e.key === 'Backspace' && viewRef.current?.takeBack()) {
        // A Polygon being drawn takes Backspace for its last corner, so the selected Effect Marker is kept.
        e.preventDefault()
      } else if (removes && selectionRef.current.tokenId) {
        dispatch({ type: 'removeToken', tokenId: selectionRef.current.tokenId })
      } else if (removes && selectionRef.current.markerId) {
        dispatch({ type: 'removeEffectMarker', markerId: selectionRef.current.markerId })
      } else if (removes && selectionRef.current.ruler) {
        // A drag of it ends first, or its next move would bring the Ruler back.
        viewRef.current?.cancelDraft()
        dispatch({ type: 'clearRuler' })
      } else if (arrow && m) {
        e.preventDefault()
        if (arrow.kind === 'tableViewRect') {
          const { square } = m.tableViewRect
          dispatch({ type: 'moveTableViewRect', topLeft: fromSquares({ col: square.col + arrow.by.col, row: square.row + arrow.by.row }, m.calibration) })
        } else if (arrow.kind === 'selection') dispatch({ ...arrow.command, run: nudgeRunRef.current })
        else viewRef.current?.panBySquares(arrow.by)
      } else if ((e.key === '[' || e.key === ']') && !ctrl && !e.altKey && isFogTool(toolRef.current)) {
        setFogBrushFt((ft) => steppedFogBrush(ft, e.key === '[' ? -1 : 1))
      } else if ((e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0') && !ctrl && !e.altKey && m?.map) {
        // Table Zoom (ADR 0009): step to the next notch, or back to Table Scale.
        const zoom = e.key === '0' ? 1 : stepZoom(m.tableViewRect.zoom, e.key === '-' ? -1 : 1, m.tableZoom.min)
        if (zoom !== m.tableViewRect.zoom) dispatch({ type: 'zoomTableViewRect', zoom })
      } else if (e.key === '?') {
        // Matched on the typed character, so it works on any keyboard layout, AltGr ones included.
        toggleHelp()
      } else if (e.key.toLowerCase() === 'l' && !ctrl && !e.altKey) {
        toggleVault()
      } else if (e.key.toLowerCase() === 'j' && !ctrl && !e.altKey) {
        toggleVault('Note')
      } else if (e.key.toLowerCase() === 't' && !ctrl && !e.altKey) {
        arrange(toggleTracker)
      } else if (e.key.toLowerCase() === 'g' && !ctrl && !e.altKey) {
        // Groups (ADR-0015): the selected monster rows; does nothing with fewer than two.
        groupSelected()
      } else if (e.key.toLowerCase() === 'n' && !ctrl && !e.altKey) {
        // Combat turns (ADR-0013); does nothing outside Combat.
        if (m?.combat) turn(e.shiftKey ? -1 : 1)
      } else if (!ctrl && !e.altKey) {
        const next = toolForKey(e.key, toolRef.current)
        if (next) setTool(next)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch, projectUndo, send, setSelection, toggleHelp, turn, groupSelected, panelsRef, arrange, escCloses, closeByEsc, toggleVault])

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 6000)
    return () => clearTimeout(t)
  }, [error])

  // A save error shows as a toast, and stays as a warning dot on the Dock's File button (ADR-0033).
  const saveError = status?.lastError ?? null
  useEffect(() => {
    if (saveError) setError(saveError)
  }, [saveError])

  // Follow the room between the panels.
  useLayoutEffect(() => {
    const area = mapAreaRef.current
    if (!area) return
    const measure = () => {
      const { left, width } = area.getBoundingClientRect()
      setMapArea((now) => (now.left === left && now.width === width ? now : { left, width }))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(area)
    measure()
    // At once: a resize fits the Map to what the panels leave (MapView.onResize), so they must be in place by then.
    const resized = () =>
      flushSync(() => {
        setWindowWidth(window.innerWidth)
        measure()
      })
    window.addEventListener('resize', resized)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', resized)
    }
  }, [])
  const widths = shownWidths(panels, windowWidth, mapArea.width)
  const widest = widestPanels(windowWidth, mapArea.width)
  // What shows under the Dock: the Fog Edge and Backdrop menu and an Area need their Map.
  const areas = model ? selectedAreas(model, selection) : []
  const place = underDock(panels)
  const under = (place === 'fogEdge' && !model?.map) || (place === 'area' && !areas.length) ? null : place
  const underPanel: ResizablePanel | null = under && UNDER_DOCK_WIDTH[under]
  /** The px it takes of the room between the panels, with its margin. */
  const underTakes = under ? Math.min(MARGIN + (underPanel ? widths[underPanel] : FOG_EDGE_MENU_WIDTH), mapArea.width) : 0
  const resizer = (panel: ResizablePanel) => (
    <PanelResizer
      panel={panel}
      width={widths[panel]}
      chosen={panels.widths[panel]}
      max={widest[panel]}
      onResize={(width) => arrange((now) => resizePanel(now, panel, width))}
      onCommit={(width) => void api.setPanelWidth(panel, width)}
    />
  )

  // The Table Display went away while the Table View window was up and there are several monitors left to choose
  // from: open Settings on Table View so the DM picks one there. Once, and only when nothing lies over it that would share
  // its Esc: a question, the guided tour, the search, the Notion import or the duplicates to resolve.
  const needsDisplayPick = status?.needsDisplayPick ?? false
  const [displayPickWaits, setDisplayPickWaits] = useState(false)
  useEffect(() => setDisplayPickWaits(needsDisplayPick), [needsDisplayPick])
  const overSettings = !!asking || touring || noteSearch > 0 || notionImportOpen || !!intake || !!spellAsk
  useEffect(() => {
    if (!displayPickWaits || overSettings) return
    setDisplayPickWaits(false)
    setSettingsPage('tableView')
    setOpenDialog('settings')
  }, [displayPickWaits, overSettings])
  // A sheet's spells are asked about once the import is done, so that a new PC's initiative box has the cursor to get back (#271),
  // and nothing else lies over the DM View. From then on it stays, also under a question of its own.
  const spellsWait = importingSheets > 0 || openDialog !== null || !!asking || touring || noteSearch > 0 || notionImportOpen || !!intake
  useEffect(() => {
    if (spellAsk && !spellsWait) setShownSpellAsk(spellAsk.id)
  }, [spellAsk, spellsWait])

  const inDock: Record<DockPlace, boolean> = {
    onThisMap: under === 'onThisMap',
    tracker: panels.tracker.open,
    vault: vault.open,
    settings: openDialog === 'settings',
    file: openDialog === 'file',
    help: openDialog === 'help',
  }
  const toggleInDock = (place: DockPlace) => {
    // The Dock stays in reach while a pop-up is open, which gives way to what its other buttons open, or to what they opened before.
    if (isDockPopup(openDialog) && place !== openDialog) {
      setOpenDialog(null)
      if (inDock[place]) return
    }
    if (place === 'onThisMap') arrange(toggleOnThisMap)
    else if (place === 'tracker') arrange(toggleTracker)
    else if (place === 'vault') toggleVault()
    else setOpenDialog((open) => (open === place ? null : place))
  }

  const whoseTurn = useMemo(() => model && turnBox(model), [model])
  const [folds, foldSection] = useTurnFolds(whoseTurn, librarySpells)
  // With the Combat Tracker closed the Turn bar has the turn, so then there are only the Details.
  const lower = lowerPart(combatTabs, { turn: panels.tracker.open && !!whoseTurn, details: !!detail })
  /** What the Details fold during Combat, open or not: as the DM left it, while the app runs. */
  const [detailsUnfolded, setDetailsUnfolded] = useState(false)
  const sheetFolds = useSheetFolds()
  const above = model ? aboveHotbar(model, selection, tool, selectedWith === tool) : null
  const caster = model?.tokens.find((t) => t.id === spellCaster(selection, model.combat))
  const casterName = caster ? caster.name || caster.label : null
  /** Start combat, from the Combat Tracker's header: opens the Start combat screen (ADR-0015). */
  const startCombat = useCallback(() => setOpenDialog('startCombat'), [])

  const title = windowTitle(model?.maps.length ? model.projectName : null, status)
  useEffect(() => {
    document.title = title
  }, [title])

  return (
    <AskContext.Provider value={ask}>
    <FocusInitiativeContext.Provider value={focusInitiativeOf}>
    <div className="app">
      <LibrarySpellsContext.Provider value={librarySpells}>
      <PlaceSheetSpellContext.Provider value={placeSheetSpell}>
      <LibraryRefsContext.Provider value={libraryRefs}>
      <LibraryChangedContext.Provider value={showLibrary}>
      <MapColoursContext.Provider value={onTheMap}>
      <AnimationsContext.Provider value={animations}>
      <SpellTexturesContext.Provider value={model?.markerTextures.spells ?? NO_TEXTURES}>
      <main className={`workspace${fullScreen && windowsFade !== 'all' ? ' covered' : ''}`}>
        {/* The Map fills the window; the panels lie over it in the frame, which lets clicks between them through (ADR-0038). */}
        <div className="map-host" ref={hostRef}>
          {model?.map && <NotePinsLayer view={mapView} folder={notesFolder} pins={model.notePins} rotation={model.tableViewRect.rotation} squarePx={model.calibration.pixelsPerSquare} dispatch={dispatch} onOpen={openPin} onShow={(pin) => closeShownNote(pin.path)} onWatch={setHandoutFiles} />}
          {model?.map && mapView && dragged && (
            <StatBlockDrop view={mapView} statBlock={dragged} calibration={model.calibration} onDrop={(at, offGrid) => void withTokenImage(dragged).then((placing) => dispatch(placeTokenCommand(placing, at, offGrid)))} />
          )}
        </div>
        <ItemWindows state={itemWindows} folder={notesFolder} notes={notesList} shelf={shelf} pcs={model?.pcs ?? []} ask={ask} onError={setError} onFilesAdded={(paths) => paths.forEach((path) => notesUndo.remember(addedStep(path)))} headerActions={handoutActions} faded={windowsFade} dropped={draggedNote}>
          {vault.open && <Vault vault={vault} entries={libraryRefs.entries} shelf={shelf} notes={vaultNotes} filters={vaultFilters} onFiltersChange={setVaultFilters} recentSpells={model?.recentSpells ?? []} casterName={casterName} placingId={placing?.statBlock.id ?? null} onPlace={placeEntry} onDrag={setDraggedId} onReload={() => void reloadLibrary()} onChooseFolder={() => void chooseLibraryFolder()} />}
        </ItemWindows>
        <div className="frame">
        {model && (panels.tracker.open || detail || model.combat) && (
          <section className="combat-column" aria-label="Combat column">
            <div className="combat-column-card" style={{ width: widths.combatColumn }}>
              {panels.tracker.open && <CombatTracker
                model={model}
                dispatch={dispatch}
                selection={selection}
                setSelection={(next) => {
                  setSelection(next)
                  pickCombatTab('details')
                }}
                onShowToken={(tokenId) => setShownToken({ tokenId })}
                onTurn={turn}
                onStartCombat={startCombat}
                onPcFromSheet={() => importSheet(() => api.importCharacterSheet(null))}
                onGroup={groupSelected}
                canGroup={groupableCombatants(model, selection).length >= 2}
                detailsShow={lower.shows === 'details'}
                onClose={() => arrange(closeTracker)}
              />}
              {!panels.tracker.open && whoseTurn && <TurnBar turn={whoseTurn} onTurn={turn} onOpenTracker={() => arrange(openTracker)} />}
              {/* Under the tracker: whose turn it is, the Details of what is selected, or both in tabs. Under the Turn bar only the Details. */}
              {lower.tabbed && whoseTurn && detail && <CombatTabBar open={combatTabs.tab} active={whoseTurn.active} selected={detailName(detail)} onPick={pickCombatTab} onDeselect={() => setSelection(emptySelection)} />}
              <PlaceEffectContext.Provider value={placeEffect}>
                {lower.shows === 'details' && detail && (
                  <div className="details">
                    <Details
                      key={detailId(detail)}
                      model={model}
                      view={detail}
                      dispatch={dispatch}
                      importSheet={importSheet}
                      onOpenSheet={(id) => openItem({ kind: 'Character Sheet', id }, { keep: true })}
                      onClose={() => setSelection(emptySelection)}
                      tabbed={lower.tabbed}
                      unfolded={detailsUnfolded}
                      onFold={() => setDetailsUnfolded(!detailsUnfolded)}
                      sheetFolds={sheetFolds}
                    />
                  </div>
                )}
                {lower.shows === 'turn' && whoseTurn && <TurnBox turn={whoseTurn} folds={folds} onFold={foldSection} dispatch={dispatch} />}
              </PlaceEffectContext.Provider>
            </div>
            {resizer('combatColumn')}
          </section>
        )}
        <div className="map-area" ref={mapAreaRef}>
          <div className="map-gap">
            <MapTabs model={model} dispatch={dispatch} right={Math.max(MARGIN + DOCK_WIDTH, underTakes)} onAddMap={() => void api.importMap().then(report)} onSetUp={(mapId, tool) => void setUpMap(mapId, tool)} />
            {!model?.map && (
              <div className="empty">
                <p>No Map yet.</p>
                <button className="primary" onClick={() => switchProject(api.importMap).then(report)}>
                  Import a Map (PNG, JPG or .dd2vtt)
                </button>
                <button onClick={() => switchProject(api.openProject).then(report)}>Open a Project</button>
              </div>
            )}
            <div className="map-corner">
              <Dock open={inDock} onToggle={toggleInDock} ready={!!model} saveStatus={saveStatusText(status)} saveFails={!!saveError} />
              {/* One thing at a time. A selected Area covers what is open, which shows again after it. */}
              <div className="under-dock">
                {underPanel && resizer(underPanel)}
                {model && under === 'area' && <SelectedAreas model={model} areas={areas} dispatch={dispatch} width={widths.rightPanel} onClose={() => setSelection(emptySelection)} />}
                {model && under === 'onThisMap' && <OnThisMap model={model} dispatch={dispatch} setSelection={setSelection} width={widths.rightPanel} />}
                {model && under === 'fogEdge' && <FogEdgeMenu model={model} dispatch={dispatch} onPreview={previewFogEdge} onClose={() => arrange(closePanel)} />}
              </div>
              <div className="send-box-slot">
                {model && <div className="send-box-stack">
                  {frameRateShown && mapView && <FrameRate view={mapView} room={mapArea.width - 2 * MARGIN} />}
                  <SendBox
                    model={model}
                    status={status}
                    onSend={send}
                    onRevert={() => void revertToPlayers()}
                    onShowTableViewWindow={() => void api.showTableViewWindow()}
                    onShowAndSend={() => void api.showAndSend().then(report)}
                    onZoom={(zoom) => dispatch({ type: 'zoomTableViewRect', zoom })}
                  />
                </div>}
              </div>
            </div>
          </div>
          <HotbarPlace
            place={hotbarPlace(windowWidth, mapArea)}
            width={mapArea.width}
            under={underTakes}
            above={
              model && above?.kind === 'marker' ? (
                <EffectMarkerBox key={above.marker.id} marker={above.marker} combat={model.combat} dispatch={dispatch} onClose={() => setSelection(emptySelection)} />
              ) : model && above ? (
                <ToolPanel
                  model={model}
                  dispatch={dispatch}
                  tool={tool}
                  selection={selection}
                  setSelection={setSelection}
                  calibrationPoints={calibrationPoints}
                  placing={placing}
                  pinning={pinning}
                  newAreaInverse={newAreaInverse}
                  setNewAreaInverse={setNewAreaInverse}
                  onAddMapPiece={addMapPiece}
                  setTool={setTool}
                  fogBrushFt={fogBrushFt}
                  setFogBrushFt={setFogBrushFt}
                  onCalibrated={() => {
                    setCalibrationPoints([])
                    setTool('select')
                  }}
                />
              ) : null
            }
          >
            <Hotbar tool={tool} onPick={setTool} canUndo={!!model?.canUndo} canRedo={!!model?.canRedo} onUndo={() => dispatch({ type: 'undo' })} onRedo={() => dispatch({ type: 'redo' })} />
          </HotbarPlace>
        </div>
        </div>
      </main>
      {noteSearch > 0 && <QuickSearch key={noteSearch} onPickNote={openNote} onPlace={placeEntry} onClose={() => setNoteSearch(0)} />}
      </SpellTexturesContext.Provider>
      </AnimationsContext.Provider>
      </MapColoursContext.Provider>
      </LibraryChangedContext.Provider>
      </LibraryRefsContext.Provider>
      </PlaceSheetSpellContext.Provider>
      </LibrarySpellsContext.Provider>
      {notionImportOpen && <NotionImportDialog onClose={() => setNotionImportOpen(false)} />}
      {openDialog === 'file' && <FilePopup model={model} status={status} report={report} switchProject={switchProject} onAddMapPiece={addMapPiece} onClose={() => setOpenDialog((open) => (open === 'file' ? null : open))} />}
      {openDialog === 'settings' && model && (
        <Settings
          page={settingsPage}
          onPage={setSettingsPage}
          onClose={() => setOpenDialog(null)}
          pages={{
            tableView: (
              <TableViewSettings
                model={model}
                status={status}
                dispatch={dispatch}
                onFogEdge={() => {
                  setOpenDialog(null)
                  arrange(openFogEdge)
                }}
                onClose={() => setOpenDialog(null)}
              />
            ),
            appearance: <AppearanceSettings appearance={appearance} onDraft={setDraftTheme} />,
            folders: (
              <FoldersSettings
                library={library?.folder ?? null}
                notes={model.notesFolder}
                onChooseLibrary={() => void chooseLibraryFolder()}
                onChooseNotes={() => void chooseNotesFolder()}
                onError={setError}
              />
            ),
            updates: <UpdatesSettings status={status} />,
            tour: <TourSettings onTour={startTour} />,
          }}
        />
      )}
      {openDialog === 'startCombat' && model && !model.combat && <StartCombatDialog model={model} dispatch={dispatch} onBegun={() => arrange(openTracker)} onClose={() => setOpenDialog(null)} />}
      {openDialog === 'help' && (
        <HelpDialog
          sections={HELP_SECTIONS}
          onTour={startTour}
          onClose={() => setOpenDialog(null)}
        />
      )}
      {touring && (
        <Tour
          onSample={() => startNewProject(ask, model, status, () => switchProject(api.openSample)).then((r) => !!r && report(r).ok)}
          onImportMap={() => switchProject(api.importMap).then((r) => report(r).ok)}
          onEnd={endTour}
        />
      )}
      {stackPicker && model && (
        <StackPicker
          state={stackPicker}
          model={model}
          onPick={(item) => {
            setStackPicker(null)
            setSelection(matchPicked(item, { token: selectToken, marker: selectMarker }))
            if (item.kind === 'token') pickCombatTab('details')
          }}
          onClose={() => setStackPicker(null)}
        />
      )}
      {/* Before the confirm dialog, so its Replace question shows on top. */}
      {intake && (
        <ResolveDuplicatesDialog
          key={intake.clashes[0]!.id}
          intake={intake}
          onDone={(choices) => {
            setIntake(null)
            void api.resolveLibraryClashes(choices).then((r) => (r.ok ? setLibrary(r.library) : setError(r.error)))
          }}
        />
      )}
      {spellAsk && spellAsk.id === shownSpellAsk && (
        <SheetSpellQuestions
          key={spellAsk.id}
          ask={spellAsk}
          onAnswer={async (choices) => {
            const r = await api.answerSheetSpells(spellAsk.id, choices)
            if (!r.ok) return r.error
            setLibrary(r.library)
            return null
          }}
        />
      )}
      {asking && (
        <ConfirmDialog
          question={asking.question}
          confirmLabel={asking.confirmLabel}
          otherLabel={asking.otherLabel}
          primary={asking.primary}
          onAnswer={(ok) => {
            setAsking(null)
            asking.answer(ok)
          }}
        />
      )}
      {tokenMenu && model && <TokenMenu state={tokenMenu} model={model} dispatch={dispatch} onClose={() => setTokenMenu(null)} />}
      {status?.updateReady && (
        <div className="update-notice" role="status">
          Update ready: restart to install
          <button onClick={async () => void ((await leaveApp()) && api.restartToInstall())} title={`Quit, install version ${status.updateReady} and open the app again`}>
            Restart now
          </button>
        </div>
      )}
      {notice && !error && (
        <div className="toast" role="status" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}
      {error && (
        <div className="toast" role="alert" onClick={() => setError(null)}>
          {error}
        </div>
      )}
    </div>
    </FocusInitiativeContext.Provider>
    </AskContext.Provider>
  )
}
