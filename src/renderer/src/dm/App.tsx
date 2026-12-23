import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NO_FILTERS, type LibraryFilters, type Spell } from '../../../core/library'
import { libraryEntries, type LibraryEntry, type LibraryKind } from '../../../core/libraryRefs'
import { NO_SPELL_FILTERS, type SpellFilters } from '../../../core/spells'
import type { Command, DmScreenModel, FogEdge, NotePin, Point, ShapeInput } from '../../../core/types'
import { isImagePath } from '../../../core/noteLinks'
import type { AppStatus, DispatchResponse, LibraryIntake, LibraryStatBlockView, LibraryView } from '../../../shared/api'
import { api } from '../api'
import { BookOpen, Settings as Gear, Vault as VaultIcon, Folder, Layers, ListOrdered, Monitor, NotebookText, Redo2, Undo2 } from 'lucide-react'
import { MapView } from './MapView'
import { ToolRail } from './ToolRail'
import { StackPicker, type StackPickerState } from './StackPicker'
import { TokenMenu, type TokenMenuState } from './MoveToMap'
import { isFogTool, isMapSetupTool, toolForKey, type MapSetupTool, type Tool } from './tools/rail'
import { FOG_BRUSH_FT, steppedFogBrush } from './tools/fog'
import { AskContext, ConfirmDialog, FileDialog, HelpDialog, InlineDialog, leaveUnsaved, PlayerScreenDialog, startNewProject, type Ask } from './dialogs'
import { Tour } from './Tour'
import { saveStatusText, windowTitle } from './saveStatus'
import { StartCombatDialog } from './StartCombatDialog'
import { appearanceOf, AppearanceDialog, applyTheme } from './Appearance'
import { NOTE_LOOKS } from './noteProto/NoteProto'
import { LAYOUTS, LayoutBar, ZoomControl } from './layoutProto/LayoutBar'
import { useVariant } from './devPanel/look'
import { flushSync } from 'react-dom'
import { CombatFit, FITS } from './combatFitProto/CombatFit'
import { cssVars, FloatFrame, SHELF_WIDTH, TabWindow, VaultBrowser, VaultList2, VaultShelf, WINDOWS, type Tab } from './windowsProto/WindowsProto'
import { DRAG_STAT_BLOCK, useVaultState, type VaultItem } from './windowsProto/Vault'
import { windowBox } from './windowsProto/spot'
import { DockPopover, SettingsPages, type SettingsPage } from './windowsProto/Settings'
import { panelView } from './contextPanel'
import './mapLookProto/mapLook.css'
import { currentTheme } from '../../../shared/theme'
import { trackFieldUndo, undoKey, type UndoStep } from './fields'
import { toolHelp, type HelpSection } from './help'
import { formatHelp } from './noteCommands'
import { clickArea, doubleClickArea, emptySelection, pruneSelection, selectAreas, selectMapPiece, selectRuler, selectMarker, selectToken, type Selection } from './selectTool'
import { matchPicked } from './tools/stackPick'
import type { Placing } from './tools'
import { LibraryRefsContext, LibrarySpellsContext, PlaceEffectContext, type LibraryRefs, type PlaceEffect, type PlacingEffect } from './placeEffect'
import { afterEscape, escapeCloses } from './escape'
import { pickSpell, recentSpellCommand, spellCaster } from './spellSearch'
import { ContextPanel } from './panels/ContextPanel'
import { CombatTracker } from './CombatTracker'
import { FocusInitiativeContext } from './combatControls'
import { DetailWindow } from './DetailWindow'
import { FogEdgeMenu } from './FogEdgeMenu'
import { EffectMarkerBox } from './EffectMarkerBox'
import { closeTracker, detailView, detailWindowFloats, groupableCombatants, initialTrackerVisibility, openTracker, toggleTracker, trackerAfterModel } from './combatTrackerRules'
import { LibraryDrawer, type LibraryTab } from './LibraryDrawer'

import { QuickSearch } from './QuickSearch'
import { NotesDrawer, useNoteNavigation } from './NotesDrawer'
import { noteEditors } from './lastNoteEditor'
import { closeLinkPreview } from './noteEmbeds'
import { NotePinsLayer } from './NotePins'
import { HandoutToggle } from './HandoutOutline'
import { NoteWindows, useNoteWindows } from './NoteWindows'
import { useSavedWindows } from './windowsProto/saved'
import { NOTE_WINDOW_ROOM, type NoteWindow, topNoteWindow, focusNoteWindow, keepNoteWindow, moveInNoteWindows, openLibraryWindow, openNoteWindow, type NoteTarget } from './noteWindowList'
import { EMPTY_HISTORY, currentNote, openInHistory } from './noteHistory'
import { PanelResizer } from './PanelResizer'
import { DEFAULT_NOTES_PANE, type NotesPane } from '../../../shared/notesPane'
import { DEFAULT_PANEL_WIDTHS, notesDrawerWidth, type PanelWidths, type ResizablePanel } from '../../../shared/panelWidths'
import { shapeCommand } from './contextPanel'
import { fromSquares } from '../../../core/grid'
import { stepZoom } from '../../../core/playerZoom'
import { zoomWarning } from './zoomWarning'
import { arrowMove } from './arrowKeys'
import { TurnBox } from './TurnBox'
import { MapTabs } from './MapTabs'
import { SendBox } from './SendBox'
import { intakeMessage, ResolveDuplicatesDialog } from './ResolveDuplicates'
import { mapBoxDocks } from './mapBoxRules'
import { sendBoxState } from './sendBoxRules'

/** The Library drawer's tab for each kind a Library reference names. */
const LIBRARY_TAB: Record<LibraryKind, LibraryTab> = { 'Stat Block': 'statBlocks', Spell: 'spells', 'Lair Actions': 'lairActions', Condition: 'conditions' }

/**
 * The help overlay's list. Tool keys come from the rail; everything else is written here, next to the keyboard
 * handler below. Change it whenever a shortcut or mouse control changes.
 */
const HELP_SECTIONS: HelpSection[] = [
  { title: 'Tools', rows: toolHelp() },
  {
    title: 'General',
    rows: [
      { keys: 'Enter', action: 'Send, like Send in the Send box at the bottom right of the Map. While drawing a Polygon with 3+ corners it finishes the Polygon instead, and while drawing a Path it moves the Token along it; does nothing mid-drag, between calibration clicks, in a field or with a dialog open (with the Fog Edge and Backdrop menu open it Sends)' },
      { keys: 'Ctrl+Z', action: 'Undo (prep edits, combat tracker changes and Revert; never a reveal). While drawing a Path it takes back the last waypoint. In a text field it first undoes your typing in that field, back to what it held when you clicked in' },
      { keys: 'Ctrl+Shift+Z / Ctrl+Y', action: 'Redo (in a text field, its typing first)' },
      { keys: 'Esc', action: 'Close an open menu or pop-over (such as a Map tab’s menu, the Effect Markers menu or a Turn box line’s full text) and nothing else. Otherwise cancel the current draft, leave an Effect Marker tool, the Ping or Ruler tool, Place Token, Place Area, Map Pieces or Calibrate for Select (Place Area for a Spell placed from the Library drawer goes back to the tool used before), clear calibration clicks and the selection (closing the detail window). With the Fog Edge and Backdrop menu open it closes only that. Mid-drag on an Effect Marker or the Ruler it puts it back on the Player Screen. With the Ruler selected it removes the Ruler; with nothing else to do it closes the Library or Notes drawer, then removes an unselected Ruler. In a drawer it closes the drawer at once, after anything open in it (a [[ or / list, a menu, a rename box, a Link preview, text in a search) and after cancelling what you are placing. Unsaved edits are asked about first' },
      { keys: 'Ctrl+click (any tool)', action: 'Ping a Token or the Map; players see it at once unless it is hidden or Fogged' },
      { keys: 'L', action: 'Open or close the Library (also its button on the Tool Rail)' },
      { keys: 'J', action: 'Open or close the Notes drawer (also its button on the Tool Rail)' },
      { keys: 'Ctrl+Space', action: 'Search all: a box in the middle of the screen over Note names and headings (or their text too, with All text; Tab or the Headings | All text switch at the end of the box changes it), Images and the Library’s Stat Blocks, Spells, Lair Actions and Conditions by name, each row saying which; ↑/↓ pick, Enter opens in a floating window (a Note window), Shift+Enter in the panel (the Notes or Library drawer), Esc or a click outside closes. Works while editing a Note too' },
      { keys: 'Enter / Shift+Enter (search)', action: 'Open the picked Note or Library item in a Note window in the middle of the Map (bringing up the one already showing it) / in the Notes drawer, at the line for a text hit, or the Library drawer for a Library item' },
      { keys: 'Tab (search)', action: 'Switch the search between Headings and All text (text covers Notes only); the choice is kept for next time' },
      { keys: 'Ctrl+S', action: 'Save the Note you last worked in, in the Notes drawer or a Note window, from anywhere on the DM Screen except an open dialog' },
      { keys: 'Type [[ or ![[ (Notes drawer)', action: 'Pick a Note to link (or an image or Note to embed) from a list showing the exact link; Enter inserts it. Type # after a name, or right after a link, to pick one of its headings' },
      { keys: 'Type [[@ or ![[@ (Notes drawer)', action: 'Pick a Stat Block, Spell, Lair Actions or Condition from the Library (each row says which); Enter writes [[@Name]], or [[@Name (Kind)]] when two share a name. /library in the / menu does the same. Clicking [[@Goblin]] in Obsidian makes an empty Note named @Goblin, as Obsidian does not know the Library' },
      { keys: 'Type / (Notes drawer)', action: 'At the start of a line or after a space: a menu of the formatting bar’s choices; type to narrow it, Enter applies one (/table inserts a table)' },
      ...formatHelp(),
      { keys: 'Click a link (Notes drawer)', action: 'Open the linked Note or image in the drawer, at the heading the link names; Back and Forward go through the Notes opened' },
      { keys: 'Ctrl+Enter (Notes drawer)', action: 'Open the link the cursor is in, the keyboard way to follow a link; move the cursor onto a link with the arrow keys' },
      { keys: 'Ctrl+click a link (Notes drawer)', action: 'Put the cursor in the link to edit it instead of opening it' },
      { keys: 'Click a link to a file (Notes)', action: 'Open a file that is neither a Note nor an image, such as a PDF, in its default app' },
      { keys: 'Drop files on a Note / Ctrl+V an image', action: 'Copy them next to the Note and link them where they land: ![[image.png]] or [[file.pdf]]; a taken name gets a number' },
      { keys: 'Drop files on the Notes tree', action: 'Copy them into the folder dropped on; Ctrl+Z in the tree takes them back' },
      { keys: 'Image ▾ › Add file… or /file (Notes drawer)', action: 'Pick files on the computer, for when dropping or pasting can\'t reach the app (WSL): copied next to the Note and linked at the cursor, like a drop' },
      { keys: 'Right-click › Add files here… (Notes tree)', action: 'Pick files on the computer and copy them into that folder; Ctrl+Z in the tree takes them back' },
      { keys: 'Rest the pointer on a link (Notes drawer)', action: 'A Link preview of the linked Note after half a second: its properties and first paragraph, or the section the link names' },
      { keys: 'Rest the pointer on / click a Library reference (Notes drawer)', action: 'Its Library card after half a second / open it in a Note window in the middle of the Map. ![[@Name]] shows the whole card in the Note, read-only; one no longer in the Library reads Not in Library, and the Note is never changed' },
      { keys: 'Click an Embed / ↑ ↓ onto its line (Notes drawer)', action: 'Its name opens the embedded Note to edit; elsewhere in the frame, or the arrow keys reaching its line, show the ![[…]] you wrote, to change it, with the Embed still drawn under it' },
      { keys: 'Drag a Note or image from the Notes tree onto the Map', action: 'Pin it there as a Note Pin, which only you see; the same Note can be pinned more than once' },
      { keys: 'Click / drag / right-click a Note Pin', action: 'Open its Note in a Note window beside the pin (or bring its window to the front) / move the pin (a shown card stays where it is) / unpin it. A pin whose Note was deleted reads Not found' },
      { keys: 'Rest the pointer on a Note Pin', action: 'A split button of icons: Open here (a Note window over the Map), the eye (Show to players / Hide, after Send, like the Note window\'s) and Open in drawer (the Notes drawer). Show and Open in drawer close the Note\'s window, so it is not open twice' },
      { keys: 'Note window', action: 'One Note floating over the Map, edited like in the Notes drawer; several can be open, one per Note. Drag its header to move it, its corner to resize it; the buttons go Back and Forward, Save, Open in drawer and Close. Open in drawer and Show to players close the window, asking first when it has unsaved edits (Save, Leave without saving or Cancel). Mouse Back / Forward and Alt+← / Alt+→ work over it' },
      { keys: 'Esc (Note window)', action: 'Close the Note window that has focus (in its text, on a header button, or a Library item\'s card), as its X does, asking first about unsaved edits; other windows stay. An open [[ or / list, format menu or Link preview closes first, and a Library item in Edit goes back to its card' },
      { keys: 'Edit / Save / Cancel or Esc (Note window of a Library item)', action: 'A Stat Block, Spell, Lair Actions or Condition opened from Search all or a Library reference shows its card; Edit swaps in the Library drawer\'s editor, Save writes it to the Library (placed Tokens keep their copy), Cancel or Esc goes back to the card. Closing it with unsaved edits (typed or made with a button) asks first; Open in drawer, and Shift+Enter on it in Search all, show it in the Library drawer and close the window, asking first likewise. A new window opens down and to the right of one already in its place' },
      { keys: 'Click a link / Ctrl+click a link (Note window)', action: 'Open the linked Note in the same window (Back returns) / in a new Note window' },
      { keys: 'Show to players / Hide (Note window header)', action: 'Show the Note or image on the Player Screen as a Handout, first at its pin, after Send; its card\'s outline shows on the Map / take it off on the next Send' },
      { keys: 'Show HP and AC (shown card on the Map)', action: 'Next to Hide on a shown card whose Note embeds a Stat Block: players get its Armor Class and Hit Points, after Send. Off, a Handout shows Stat Blocks and Lair Actions by name only; Spells and Conditions always show in full' },
      { keys: 'Drag a Handout outline’s corner (DM Map)', action: 'Resize the card players see, around its middle, after Send. Hide on the outline takes it off on the next Send' },
      { keys: 'Drag a Handout outline (DM Map)', action: 'Move only the card; its pin stays. Players see it there after Send' },
      { keys: 'Click below the last line (Notes)', action: 'Put the cursor on an empty line at the end of the Note, adding one when the last line has text' },
      { keys: 'Click a task tick (Notes drawer)', action: 'Tick or untick the task; only its [ ] or [x] in the file changes' },
      { keys: 'Click a table cell (Notes drawer)', action: 'Type in it; only that cell changes in the file. Ctrl+Z, Bold, Italic, Code, Ctrl+K and the [[ list work in a cell; headings, lists and quotes do not. Esc leaves the table' },
      { keys: 'Tab / Shift+Tab (Notes drawer table)', action: 'Next or previous cell; Tab in the last cell adds a row' },
      { keys: 'Enter or Ctrl+Enter (Notes drawer table)', action: 'Add a row under the cell and go to it' },
      { keys: 'Right-click a table cell (Notes drawer)', action: 'Insert a row above or below, a column left or right, or delete the row or column' },
      { keys: 'Right-click (Notes tree)', action: 'New Note here, New folder here, Rename, Move to… (a folder picker you can type in) or Delete; on the empty part of the tree, a Note or folder at the top level' },
      { keys: 'Right-click › Rename to fix links (Notes tree)', action: 'For a file or folder with [ ] # ^ | in its name, which links cannot hold: renames it ([ ] become ( ), the rest go) and updates links to it in other Notes' },
      { keys: 'F2 (Notes tree)', action: 'Rename the focused Note or folder in place; links to it in other Notes are updated' },
      { keys: 'Del (Notes tree)', action: 'Delete the focused Note or folder, after asking: it goes to .trash in the Notes folder' },
      { keys: 'Ctrl+Z (Notes tree)', action: 'Undo the last create, rename, move or delete in the tree (apart from the Map’s Undo)' },
      { keys: 'Drag a Note or folder (Notes tree)', action: 'Move it into the folder dropped on, or the folder of the Note dropped on; hold it over a closed folder to open it. Links to it are updated' },
      { keys: 'Drag the Notes header bar', action: 'Pull the docked drawer out over the Map to pop it out; drag the floating window around, and drop it on the right edge to dock it again. Its corner resizes it. Pop out and Dock on the bar do the same' },
      { keys: 'Mouse Back / Forward, Alt+← / Alt+→ (Notes drawer)', action: 'Go back and forward through the Notes opened, while the pointer or focus is on the drawer' },
      { keys: '?', action: 'Open or close this help' },
      { keys: 'Esc (guided tour)', action: 'End the guided tour; it never starts by itself again' },
    ],
  },
  {
    title: 'Player Viewport and Player Zoom',
    rows: [
      { keys: 'Arrow keys', action: 'Move the selected Tokens or Effect Marker one Square; with nothing selected, pan the view; in the Player Viewport tool, nudge it' },
      { keys: '+ / = and -', action: 'Step the Player Zoom to the next notch' },
      { keys: '0', action: 'Back to Table Scale (1×); so does a click on the Player Zoom warning at the top of the Send box' },
      { keys: 'Wheel (Player Viewport tool)', action: 'Over the Player Viewport: change its Player Zoom, snapping to notches; hold Shift for no snapping' },
      { keys: 'Drag (Player Viewport tool)', action: 'Move it; snaps to whole Squares at Table Scale' },
    ],
  },
  {
    title: 'Maps',
    rows: [
      { keys: 'Click a Map tab', action: 'Open that Map: your screen shows and edits it; players keep seeing theirs (the tab with the eye) until you Send' },
      { keys: 'Double-click a Map tab', action: 'Rename the Map; Enter keeps the name, Esc cancels' },
      { keys: '▾ or right-click a Map tab', action: 'Its menu: Rename, Map Pieces… and Calibrate… (each opens that Map and shows its options in the right panel; Esc or another tool leaves), Move left, Move right, Delete (asks first; a Project keeps at least one Map)' },
      { keys: '+ (after the tabs), or Import Map', action: 'Add a Map to this Project from an image or .dd2vtt; it opens' },
      { keys: 'Send on another Map', action: 'The Send box says players switch to <Map>; Send shows players the open Map' },
      { keys: 'Click a Combat Tracker row on another Map', action: 'Open the Map its Token is on' },
      { keys: 'Right-click a Token (Select), or Move to Map… in its detail window', action: 'Move to Map: the Token goes to the middle of that Map\'s Player Viewport, keeping its HP, Conditions and place in Combat; players see it after Send' },
    ],
  },
  {
    title: 'Map Pieces',
    rows: [
      { keys: 'Add Map Piece (File, or Map Pieces… in a Map tab’s menu)', action: 'Add another image or .dd2vtt to the Map, just right of it; players see it after Send' },
      { keys: 'Click (Map Pieces)', action: 'Select a Map Piece; the front one where they overlap' },
      { keys: 'Drag (Map Pieces)', action: 'Move a Map Piece in whole Squares; Areas, Tokens and Effect Markers stay where they are' },
      { keys: 'Right-click (Map Pieces)', action: 'Turn a Map Piece 90° clockwise; while dragging it too, as one undo step with the move. The ↺ and ↻ Turn buttons in the panel turn the selected one either way' },
      { keys: 'Delete / Backspace (Map Pieces)', action: 'Remove the selected Map Piece (a Map keeps at least one)' },
      { keys: 'Click two corners (Calibrate)', action: 'Calibrate the selected Map Piece, else the one under the first corner' },
    ],
  },
  {
    title: 'Areas',
    rows: [
      { keys: 'Click (Select)', action: 'Select an Area, Token, Effect Marker or the Ruler' },
      { keys: 'Click on several Tokens or Effect Markers (Select)', action: 'Stack picker: pick the one you mean from the list (click a row, or ↑/↓ and Enter; Esc closes it). Tokens are listed first. A drag there moves the top-most one' },
      { keys: 'Alt+click (Select)', action: 'Pick the Effect Marker under a Token; Alt+drag moves it' },
      { keys: 'Shift-click (Select)', action: 'Select several Areas' },
      { keys: 'Double-click (Select)', action: 'Reveal or hide an Area' },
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
      { keys: 'Fog everything (Fog tool panel)', action: 'Remove every Clearing on this Map in one undo step; revealed Areas stay revealed' },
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
        keys: 'Spell search (Library drawer, Spells tab)',
        action: 'Type in the Spells tab\'s search to find a Spell by name, shape or damage type ("fire cone"); Enter or Place places the top or picked one, then Esc goes back to the tool used before. Empty, it lists this Project\'s recent Spells first. Esc in the search clears it, then closes the Library',
        detail: 'Searches the SRD 5.1 spells with an area plus your Library\'s Spells. Cones and lines start at the selected Token, or in Combat at the Token whose turn it is; otherwise everything follows the mouse.',
      },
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
      { keys: 'Delete / Backspace, or its ✕', action: 'Remove the selected Ruler. Esc does too, and an unselected one once it has nothing else to do and no drawer to close; opening another Map also removes it' },
    ],
  },
  {
    title: 'Tokens',
    rows: [
      { keys: 'Place (Library)', action: 'Pick a Stat Block to place Tokens of' },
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
      { keys: 'T', action: 'Open or close the Combat Tracker. It opens by itself when the first Token is placed and when you Start combat from its header; once you close it, it stays closed. The Combat Tracker button on the Tool Rail does the same' },
      { keys: 'Start combat', action: 'Opens the Start combat screen: every Token (seen or not) and PC takes part unless unticked (a Token at 0 HP starts unticked), sorted highest initiative first; monsters are pre-rolled (Reroll rolls again), PCs\' initiative is typed. The Lair is a row at 20 (losing ties) when there are lair actions; untick it to leave it out. Add PC at the bottom adds a PC to the Project, ticked. Begin starts Round 1 in the order shown; the unticked wait under Not in combat, each with Add to combat' },
      { keys: 'Tab / Shift+Tab (Start combat)', action: 'Move down / up the initiative boxes; leaving a box moves its row to its place only if you changed its initiative' },
      { keys: 'Enter (Start combat)', action: 'In an initiative box: leave it, moving its row to its place if you changed it (as Tab or a click elsewhere does). In Add PC: add the PC' },
      { keys: 'Ctrl/Shift-click names, G (Start combat)', action: 'Pick monsters and Group them: one roll for the Group, renamable, Ungroup splits it' },
      { keys: 'Enter (Add PC, in Combat)', action: 'In the PC name: move to its initiative box. In the initiative box: add the PC (blank joins last, marked missing)' },
      { keys: 'Add to combat (a PC)', action: 'Put the PC in the turn order and the cursor in its initiative box' },
      { keys: 'Place a Token in Combat', action: 'It joins at once with a rolled initiative, marked new until you change it' },
      { keys: 'N', action: 'Next turn, as the Next turn button at the Combat Tracker\'s foot does (Dead monsters are skipped; after the last turn a new Round starts). The Turn box in the Map\'s top-right corner shows the new turn; the selection stays' },
      { keys: 'Shift+N', action: 'Previous turn, as ‹ beside the Next turn button does' },
      { keys: 'Move a monster in its turn', action: 'Paths, drags and arrow-key steps add up in the readout above its Token ("Moved 35 ft"), counting every second diagonal as 10 ft; it starts at 0 as its turn (or its Group\'s) starts, and Previous turn or Ctrl+Z bring the count back. A move in another Combatant\'s turn does not count, so the readout shows it apart ("not its turn: 20 ft"). Players never see it' },
      { keys: 'Click a line in the Turn box', action: 'Show its full text; click it again to close it. Place on a line places its area from that Combatant\'s Token' },
      { keys: 'Click a Combat Tracker row', action: 'Select it (a monster\'s Token, as a click on the Map) and open the detail window with its Stat Block, initiative, Conditions and counters' },
      { keys: 'Click a Token (Select)', action: 'Open its detail window too' },
      { keys: 'Click a PC\'s mark (on its row or in its detail window)', action: 'Pick the PC\'s colour on the Turn Order Strip; the click does not select the row' },
      { keys: '+ on a Combat Tracker row, or + Condition… in the detail window', action: 'Open the Conditions box for that Combatant: type to filter Concentrating, the 5e conditions, your Custom Conditions and its Tags; typed text that matches none is offered as a Tag (DM only) first, then as a new Custom Condition' },
      { keys: '↑/↓ and Enter (Conditions box)', action: 'Highlight an entry and choose it, then pick how long and press Enter to put it on. Choosing one already on (ticked) takes it off, and Ctrl+Z puts it back; choosing Concentrating while it is on asks for the spell and how long again and replaces the mark' },
      { keys: 'Esc (Conditions box)', action: 'Close it, or from how long back to the list; with the Fog Edge and Backdrop menu open it closes only the box. A click outside closes it too' },
      { keys: 'Drag a row\'s grip (⋮⋮)', action: 'On the Start combat screen and in the Combat Tracker during Combat: the row follows the pointer and the others slide aside to show where it lands; its initiative stays (typing a new one later moves it by initiative again). A monster whose gap is inside a Group (indented, under its header or between or just under its members) joins it; anywhere else it is out of every Group, so a member dragged out leaves it right there. PCs and the Lair skip over Groups. Esc, or letting go outside the list, cancels. Near the top or bottom edge the list scrolls. Begin keeps the order of the Start combat screen' },
      { keys: 'Drag a Group header\'s grip (⋮⋮)', action: 'Moves the whole Group as one block (it shows as its header with +N members while dragged); members keep their order and shared initiative. Groups are never merged by dragging: use Group (G)' },
      { keys: 'Ctrl-click / Shift-click a row', action: 'Select several monster rows (Shift: every row between); the detail window shows the one clicked' },
      { keys: 'G', action: 'Group: join the selected monsters into a Group, which rolls initiative once (d20 + their average modifier). Each member still takes its own turn; Ungroup on its header splits it. Groups end with Combat' },
      { keys: 'Esc / click empty Map', action: 'Close the detail window' },
      { keys: '5 / +5 in the HP box, Enter', action: 'Damage (5 or -5; temp HP soaks it first) or heal (+5) a monster, on its row or in its detail window; in or out of Combat' },
    ],
    notes: ['Tracker changes never wait for Send, and Ctrl+Z undoes them like any other edit.'],
  },
  {
    title: 'View',
    rows: [
      { keys: 'Wheel', action: 'Zoom your own view (unless the Player Viewport tool is over the Player Viewport)' },
      { keys: 'Drag empty space / right-drag', action: 'Pan your view' },
      { keys: 'Drag a panel\'s inner edge', action: 'Make the Combat Tracker, detail window, right panel or Library wider or narrower (280-700 px; remembered for every Project). Arrow keys on a focused edge move it too. The detail window floats over the Map when the Map would get narrower than 400 px' },
    ],
  },
  {
    title: 'Player Screen',
    rows: [],
    notes: [
      'Players never interact with it; everything is done on the DM Screen.',
      'Apart from what is live (Effect Markers, Pings, the Ruler and Combat), it only changes on Send. Revert puts the DM Screen back to what players see.',
      'Esc on a Fullscreen Player Screen drops it to Windowed; pick the Player Display again in the Player Screen dialog to put it back.',
    ],
  },
]

export function App() {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<MapView | null>(null)
  /** The Map view once ready, for the Note Pins drawn over it. */
  const [mapView, setMapView] = useState<MapView | null>(null)
  const [model, setModel] = useState<DmScreenModel | null>(null)
  const [status, setStatus] = useState<AppStatus | null>(null)
  const appearance = appearanceOf(status)
  useEffect(() => applyTheme(currentTheme(appearance)), [appearance])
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
  const [openDialog, setOpenDialog] = useState<'file' | 'playerScreen' | 'appearance' | 'help' | 'startCombat' | null>(null)
  /** The Fog Edge and Backdrop menu, which leaves the Map in use. */
  const [fogEdgeOpen, setFogEdgeOpen] = useState(false)
  const fogEdgeOpenRef = useRef(fogEdgeOpen)
  fogEdgeOpenRef.current = fogEdgeOpen
  const [newAreaInverse, setNewAreaInverse] = useState(false)
  /** The drawer in the right panel's place (ADR-0033), if any: the Library or the Notes. */
  const [drawer, setDrawer] = useState<'library' | 'notes' | null>(null)
  /** Bumped by Ctrl+Space to open the search afresh; 0 while it is closed. */
  const [noteSearch, setNoteSearch] = useState(0)
  /** Where the search last opened a Note in the Notes drawer: a new object scrolls there. */
  const [notesScrollTo, setNotesScrollTo] = useState<NoteTarget | null>(null)
  const drawerRef = useRef(drawer)
  drawerRef.current = drawer
  const libraryOpen = drawer === 'library'
  /** The Library filters, kept while the drawer is closed and cleared when the app restarts (ADR-0023). */
  const [libraryFilters, setLibraryFilters] = useState<LibraryFilters>(NO_FILTERS)
  /** The drawer's tab and the Spells filters, kept like the Library filters until the app restarts (ADR-0031). */
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('statBlocks')
  const [spellFilters, setSpellFilters] = useState<SpellFilters>(NO_SPELL_FILTERS)
  /** Whether the Combat Tracker is open, and whether the DM closed it (ADR-0015). */
  const [tracker, setTracker] = useState(initialTrackerVisibility)
  /** The width the Map and a docked detail window share, to tell whether the window floats over the Map. */
  const [mapAreaWidth, setMapAreaWidth] = useState(0)
  const mapAreaRef = useRef<HTMLDivElement>(null)
  /** The Map's right-hand column's width: its widest box (Turn box, Send box or Fog Edge and Backdrop menu). */
  const [cornerWidth, setCornerWidth] = useState(0)
  const cornerRef = useRef<HTMLDivElement>(null)
  /** The side panels' widths: the app's remembered ones, or the one being dragged. */
  const [panelWidths, setPanelWidths] = useState<PanelWidths>(DEFAULT_PANEL_WIDTHS)
  const [notesPane, setNotesPane] = useState<NotesPane>(DEFAULT_NOTES_PANE)
  /** The files last dropped or pasted into a Note, for the Notes tree's Undo (#326). */
  const [notesFilesAdded, setNotesFilesAdded] = useState<{ paths: string[] } | null>(null)
  /** The Stat Block the Place Token tool places. */
  const [placing, setPlacing] = useState<Placing | null>(null)
  /** The area the Place Area tool places, picked from a Token's Stat Block. */
  const [placingEffect, setPlacingEffect] = useState<PlacingEffect | null>(null)
  const placingEffectRef = useRef(placingEffect)
  placingEffectRef.current = placingEffect
  /** The Library as last read: its Spells for the Spell search and Stat Blocks' "place" buttons (ADR-0022), all of it for Library references (#327). */
  const [library, setLibrary] = useState<LibraryView | null>(null)
  const librarySpells = useMemo(() => library?.spells ?? [], [library])
  /** The item a Library reference opened (#327), for the Library drawer to show; a new object each time. */
  const [revealed, setRevealed] = useState<LibraryEntry | null>(null)
  const newAreaInverseRef = useRef(newAreaInverse)
  newAreaInverseRef.current = newAreaInverse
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
  const noteNavigation = useNoteNavigation(ask)
  const { leave: leaveNote, navigate: navigateNotes, replace: replaceNotes } = noteNavigation
  const noteWindows = useNoteWindows(ask)
  const { leave: leaveNoteWindows, setWindows: setNoteWindows, closeNote: closeNoteWindows, closeItem: closeLibraryWindow } = noteWindows
  // PROTOTYPE (#355)
  const win = useVariant('Windows', WINDOWS)
  const proto = win !== 'Today'
  const winRef = useRef(win)
  winRef.current = win
  const vault = useVaultState()
  const [tab, setTab] = useState<Tab>('vault')
  const [tabsWidth, setTabsWidth] = useState(440)
  const [settingsPage, setSettingsPage] = useState<SettingsPage>('table')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const settingsRef = useRef(settingsOpen)
  settingsRef.current = settingsOpen
  const [fileOpen, setFileOpen] = useState(false)
  const fileRef = useRef(fileOpen)
  fileRef.current = fileOpen
  const windowsRef = useRef(noteWindows.windows)
  windowsRef.current = noteWindows.windows
  const closeWindow = (w: NoteWindow | undefined) => void (w && (w.item ? noteWindows.closeItem(w.item) : noteWindows.closeNote(currentNote(w.history)!)))
  noteWindows.arranging.current = win === 'Both'
  const closeWindowRef = useRef(closeWindow)
  closeWindowRef.current = closeWindow
  const { setSection } = vault
  useEffect(() => {
    if (drawer === 'notes') setSection('Note')
  }, [drawer, setSection])
  // C: an item opened from anywhere (a Note Pin, a link, the search) shows its tab.
  const topZ = topNoteWindow(noteWindows.windows)?.z ?? 0
  const seenZ = useRef(0)
  useEffect(() => {
    if (winRef.current === 'Tabs') {
      if (topZ > seenZ.current) {
        setTab('item')
        setDrawer((d) => d ?? 'library')
      } else if (!topZ) setTab((t) => (t === 'item' ? 'vault' : t))
    }
    seenZ.current = topZ
  }, [topZ])
  const openSettings = (page: SettingsPage = settingsPage) => {
    setSettingsPage(page)
    setFileOpen(false)
    if (win === 'Tabs') {
      if (settingsOpen && tab === 'settings' && drawer) return closeSettings()
      setTab('settings')
      if (!drawer) setDrawer('library')
    } else if (settingsOpen) return setSettingsOpen(false)
    setSettingsOpen(true)
  }
  const closeSettings = () => {
    setSettingsOpen(false)
    if (tab === 'settings') setTab('vault')
  }
  const openVault = () => {
    if (win === 'Tabs' && drawer && tab !== 'vault') return setTab('vault')
    if (win === 'Tabs') setTab('vault')
    void toggleDrawer(drawer ?? 'library')
  }

  /** Bumped after each switch of Project or Notes folder, which starts the Note history afresh. */
  const [projectSwitches, setProjectSwitches] = useState(0)
  /**
   * Switches Project or Notes folder with `action`, first asking about unsaved Note edits (#139), which would otherwise
   * be lost or saved into the other folder.
   */
  const switchProject = useCallback(
    async (action: () => Promise<DispatchResponse>): Promise<DispatchResponse> => {
      if (!(await leaveNote()) || !(await leaveNoteWindows())) return { ok: true, result: { canceled: true } }
      const r = await action()
      if (r.ok && !r.result.canceled) setProjectSwitches((n) => n + 1)
      return r
    },
    [leaveNote, leaveNoteWindows],
  )
  const chooseNotesFolder = useCallback(
    () =>
      switchProject(() =>
        api.chooseNotesFolder().then((r): DispatchResponse => (r.ok ? { ok: true, result: r.value ? {} : { canceled: true } } : r)),
      ),
    [switchProject],
  )
  /** The editor open in the Library drawer has unsaved edits. */
  const libraryUnsaved = useRef(false)
  const setLibraryUnsaved = useCallback((unsaved: boolean) => void (libraryUnsaved.current = unsaved), [])
  /** Asks about unsaved edits in the open drawer, before it closes; false when the DM stays in it. */
  const leaveDrawer = useCallback(async () => {
    if (libraryUnsaved.current && !(await leaveUnsaved(ask, 'The Library has edits you have not saved. Leave them without saving?'))) return false
    return drawerRef.current !== 'notes' || leaveNote()
  }, [ask, leaveNote])
  /** Opens or closes a drawer (L, J, the rail, its ✕, Esc); leaving one with unsaved edits asks first. */
  const toggleDrawer = useCallback(
    async (which: 'library' | 'notes') => {
      if (await leaveDrawer()) setDrawer((open) => (open === which ? null : which))
    },
    [leaveDrawer],
  )
  const noteHistoryRef = useRef(noteNavigation.history)
  noteHistoryRef.current = noteNavigation.history
  /**
   * Opens `path` in the Notes drawer; the Note already there is kept as it is, unsaved edits and all. In the Library's
   * place it asks about unsaved edits there, unless `asked` already.
   */
  const openNote = useCallback(
    async (path: string, asked = false) => {
      if (!asked && drawerRef.current === 'library' && !(await leaveDrawer())) return false
      const ok = currentNote(noteHistoryRef.current) === path || (await navigateNotes((h) => openInHistory(h, path)))
      if (ok) setDrawer('notes')
      return ok
    },
    [navigateNotes, leaveDrawer],
  )
  /**
   * Open in drawer from a Note window or pin: asks about the drawer's unsaved edits first, then the Note's window
   * closes, so it is not shown twice (#329).
   */
  const openInDrawer = useCallback(
    (path: string) =>
      void (async () => {
        const overLibrary = drawerRef.current === 'library'
        if ((overLibrary || currentNote(noteHistoryRef.current) !== path) && !(await leaveDrawer())) return
        if (await closeNoteWindows(path)) await openNote(path, overLibrary)
      })(),
    [leaveDrawer, closeNoteWindows, openNote],
  )
  /** Show to players closes the Note's window, leaving only its Handout outline (#329). */
  const closeShownNote = useCallback((path: string) => void closeNoteWindows(path), [closeNoteWindows])
  const modelRef = useRef(model)
  modelRef.current = model
  // A switch of Project starts the Note history afresh. The new Project's model comes before its switch is counted.
  const seenProjectSwitches = useRef(0)
  useEffect(() => {
    if (!model || seenProjectSwitches.current === projectSwitches) return
    seenProjectSwitches.current = projectSwitches
    replaceNotes(() => EMPTY_HISTORY)
    setNoteWindows([])
  }, [model, projectSwitches, replaceNotes, setNoteWindows])
  // Every open Note, in the drawer and the Note windows, is watched for changes on disk.
  // So are the files shown Handouts read, images too: an edit there is an Unsent Change.
  const [handoutFiles, setHandoutFiles] = useState<string[]>([])
  const openNotes = [drawer === 'notes' ? currentNote(noteNavigation.history) : null, ...noteWindows.windows.map((w) => currentNote(w.history))]
  const watchedNotes = JSON.stringify([...new Set([...openNotes.filter((p): p is string => !!p && !isImagePath(p)), ...handoutFiles])].sort())
  const notesFolder = model?.notesFolder
  useEffect(() => void api.watchNotes(JSON.parse(watchedNotes)), [watchedNotes, notesFolder])
  /** Opens a pin's Note in a Note window beside the pin, kept inside the Map. */
  const openNoteWindowAt = useCallback(
    (pin: NotePin) => {
      const s = mapView?.toScreen(pin) ?? { x: 0, y: 0 }
      const host = hostRef.current
      const w = host?.clientWidth ?? 800
      // Beside the pin, on its left when the right has no room, so the window never covers the pin.
      const x = s.x + 30 + NOTE_WINDOW_ROOM.width <= w ? s.x + 30 : s.x - 30 - NOTE_WINDOW_ROOM.width
      const at = { x: Math.max(8, Math.min(w - NOTE_WINDOW_ROOM.width, x)), y: Math.max(8, Math.min((host?.clientHeight ?? 600) - NOTE_WINDOW_ROOM.height, s.y - 60)) }
      setNoteWindows((ws) => openNoteWindow(ws, pin.path, at))
    },
    [mapView, setNoteWindows],
  )
  /** Where a Note window opens in the middle of the Map. */
  const middleOfMap = useCallback(() => {
    const host = hostRef.current
    return { x: Math.max(8, ((host?.clientWidth ?? 800) - NOTE_WINDOW_ROOM.width) / 2), y: Math.max(8, ((host?.clientHeight ?? 600) - NOTE_WINDOW_ROOM.height) / 2) }
  }, [])
  /** Opens a Note the search found: in a Note window in the middle of the Map, or in the Notes drawer. */
  const openSearchedNote = useCallback(
    (path: string, at: NoteTarget | undefined, inDrawer: boolean) => {
      if (inDrawer) return void openNote(path).then((ok) => ok && setNotesScrollTo(at ?? null))
      setNoteWindows((ws) => openNoteWindow(ws, path, middleOfMap(), at && ('line' in at ? at : at.name)))
    },
    [openNote, setNoteWindows, middleOfMap],
  )
  const statusRef = useRef(status)
  statusRef.current = status
  const toolRef = useRef(tool)
  toolRef.current = tool
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  /** The arrow keys' current run (#160): a new one starts at every selection change, so it ends the run's undo step. */
  const nudgeRunRef = useRef(0)
  const setSelection = useCallback((next: Selection) => {
    // Keep the ref current too: the two clicks of a double-click arrive before React re-renders.
    if (next !== selectionRef.current) nudgeRunRef.current++
    selectionRef.current = next
    setSelectionState(next)
  }, [])

  const report = useCallback((response: DispatchResponse) => {
    if (!response.ok) setError(response.error)
    return response
  }, [])
  // The guided tour (#282) starts by itself only on this computer's first start.
  const [touring, setTouring] = useState(false)
  useEffect(() => {
    if (status?.tourSeen === false) setTouring(true)
  }, [status?.tourSeen])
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
      api.onDmModel((m) => {
        setModel(m)
        setTracker((state) => trackerAfterModel(state, { tokenCount: m.tokens.length }))
        view.setModel(m)
      }),
      api.onStatus(setStatus),
    ]
    // React's StrictMode mounts this twice in development: the first view is destroyed before its init ends, and must
    // not become mapView, or the Note Pins follow a dead view that never pans or zooms.
    let live = true
    view.init().then(() => live && (api.ready(), setMapView(view)))
    return () => {
      live = false
      unsubscribers.forEach((u) => u())
      view.destroy()
    }
  }, [dispatch, setSelection])

  useEffect(() => {
    viewRef.current?.setTool(tool)
    setStackPicker(null)
    setTokenMenu(null)
    // The map view drops its calibration corners on a tool change; keep the panel's two-corner flow in step.
    setCalibrationPoints([])
  }, [tool])
  useEffect(() => viewRef.current?.setSelection(selection), [selection])
  useEffect(() => viewRef.current?.setPlacing(placing), [placing])
  useEffect(() => viewRef.current?.setFogBrushFt(fogBrushFt), [fogBrushFt])
  useEffect(() => viewRef.current?.setPlacingEffect(placingEffect), [placingEffect])
  useEffect(() => viewRef.current?.setAnimations(status?.animations ?? true), [status?.animations])
  // Leaving the Place Area tool drops the picked area.
  useEffect(() => {
    if (tool !== 'area') setPlacingEffect(null)
  }, [tool])

  /** A "place" button on a Token's Stat Block: places that area as an Effect Marker. */
  const placeEffect = useCallback<PlaceEffect>((effect, casterTokenId) => {
    setPlacingEffect({ effect, casterTokenId })
    setTool('area')
  }, [])
  /** A Spell placed from the Spell search: placed from `spellCaster`, Esc going back to the tool used before. */
  const placeSpell = useCallback((spell: Spell) => {
    // Placing another Spell while placing one keeps the tool Esc goes back to.
    const from = toolRef.current === 'area' ? (placingEffectRef.current?.spell?.returnTo ?? 'select') : toolRef.current
    setPlacingEffect(pickSpell(spell, spellCaster(selectionRef.current, modelRef.current?.combat ?? null), from))
    setTool('area')
  }, [])
  // The Library's Spells: read on start and again when the Library drawer closes; while the drawer is open it passes
  // up each Library it loads or changes, so Spells edited there are found at once.
  const libraryChanged = useCallback((changed: LibraryView) => setLibrary(changed), [])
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
    [],
  )
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])
  useEffect(() => {
    if (libraryOpen) return
    let current = true
    void api.loadLibrary().then((r) => {
      if (current && r.ok) setLibrary(r.library)
    })
    return () => {
      current = false
    }
  }, [libraryOpen])
  const libraryRefs = useMemo<LibraryRefs>(
    () => ({
      entries: library ? libraryEntries(library) : [],
      open: (entry, inDrawer) => {
        if (!inDrawer) return setNoteWindows((ws) => openLibraryWindow(ws, { kind: entry.kind, id: entry.id }, middleOfMap()))
        // In the drawer, its Note window closes (asking first about unsaved edits), so the item never has two editors.
        void closeLibraryWindow(entry).then((closed) => {
          if (!closed) return
          setLibraryTab(LIBRARY_TAB[entry.kind])
          setRevealed({ ...entry })
          if (drawerRef.current !== 'library') void toggleDrawer('library')
        })
      },
    }),
    [library, toggleDrawer, setNoteWindows, closeLibraryWindow, middleOfMap],
  )
  // Leaving the Place Token tool drops the picked Stat Block.
  useEffect(() => {
    if (tool !== 'token') setPlacing(null)
  }, [tool])

  /** Picks a Stat Block in the Library to place Tokens of, with its Token Image when it is ready. */
  const placeFromLibrary = useCallback(async (statBlock: LibraryStatBlockView) => {
    let tokenImage: Uint8Array | undefined
    if (statBlock.imageState === 'ready') {
      const image = await api.libraryImage(statBlock.id)
      if (image.ok) tokenImage = image.bytes
    }
    setPlacing({ statBlock, ...(tokenImage ? { tokenImage } : {}) })
    setTool('token')
  }, [])

  // Drop selections that no longer exist (after undo, delete or opening another Project).
  useEffect(() => {
    if (!model) return
    const pruned = pruneSelection(selectionRef.current, model)
    if (pruned !== selectionRef.current) setSelection(pruned)
  }, [model, setSelection])

  const notesDocked = drawer === 'notes' && !notesPane.floating
  /** Closes the drawer in the right panel's place, asking first about unsaved edits in it; false when the DM stays in it. */
  const showRightPanel = useCallback(async () => {
    if (!libraryOpen && !notesDocked) return true
    if (!(await leaveDrawer())) return false
    setDrawer(null)
    return true
  }, [libraryOpen, notesDocked, leaveDrawer])
  // A drawer in the right panel's place hides the options of Map Pieces and Calibrate, so the DM leaves them.
  useEffect(() => {
    if ((libraryOpen || notesDocked) && isMapSetupTool(tool)) setTool('select')
  }, [libraryOpen, notesDocked, tool])

  /** Map Pieces… or Calibrate… in a Map tab's menu (#345): opens that Map if needed, then the tool with its options. */
  const setUpMap = async (mapId: string, next: MapSetupTool) => {
    if (!(await showRightPanel())) return
    if (mapId !== modelRef.current?.openMapId && !(await dispatch({ type: 'openMap', mapId })).ok) return
    // Corners clicked on the Map open before are not for this one.
    viewRef.current?.cancelDraft()
    setCalibrationPoints([])
    setTool(next)
  }

  /** Add Map Piece (ADR-0017): picks a file, then selects the new Map Piece in the Map Pieces tool to drag into place. */
  const addMapPiece = useCallback(async (): Promise<DispatchResponse> => {
    if (!(await showRightPanel())) return { ok: true, result: { canceled: true } }
    const r = report(await api.addMapPiece())
    if (r.ok && r.result.createdId) {
      setTool('pieces')
      setSelection(selectMapPiece(r.result.createdId))
    }
    return r
  }, [report, setSelection, showRightPanel])

  const revertToPlayers = useCallback(async () => {
    const unsent = modelRef.current?.unsent
    if (!unsent || unsent.count === 0) return
    const changes = `${unsent.count} Unsent Change${unsent.count === 1 ? '' : 's'}`
    if (await ask(`Revert ${changes} so your screen matches what players see? (Undo with Ctrl+Z)`, 'Revert')) dispatch({ type: 'revert' })
  }, [dispatch, ask])

  /**
   * Next (1) or Previous (-1) turn. The selection stays as it is: the Turn box shows the new turn, and the Detail
   * window opens only on a click (ADR-0024).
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
    if (model && sendBoxState(model, statusRef.current)?.kind === 'ready') dispatch({ type: 'send' })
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
  // the keyboard to itself, so there it stops at the field.
  useEffect(() => trackFieldUndo((step) => openDialogRef.current !== 'startCombat' && projectUndo(step)), [projectUndo])

  // Keyboard shortcuts.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement
      // A slider has no use for Ctrl+Z, so undo works right after dragging one.
      const undoOnSlider = target.matches('input[type=range]') && undoKey(e)
      const esc = e.key === 'Escape'
      const closesFogEdge = esc && !!target.closest('.fog-edge-menu')
      const inDrawer = esc ? target.closest<HTMLElement>('.library-drawer, .notes-drawer, .vault') : null
      // The confirm dialog keeps every key: Ctrl+Space, J or L must not open something over a question.
      if (askingRef.current) return
      // One press, one thing: something inside a drawer (a completion list, a table cell) took this Esc, or it is held.
      if (esc && (e.defaultPrevented || e.repeat)) return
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
      // A contenteditable is the Notes editor (CodeMirror), which keeps its keys.
      if (target.closest('input, textarea, select, [contenteditable="true"]') && !undoOnSlider && !closesFogEdge && !inDrawer) return
      // The Start combat screen keeps the keyboard to itself (Esc and G are its own).
      if (openDialogRef.current === 'startCombat') return
      const ctrl = e.ctrlKey || e.metaKey
      const m = modelRef.current
      const arrow = arrowMove(e.key, toolRef.current, selectionRef.current)
      if (ctrl && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        projectUndo(e.shiftKey ? 'redo' : 'undo')
      } else if (ctrl && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        projectUndo('redo')
      } else if (esc && fogEdgeOpenRef.current && m?.map) {
        // Here, not in the menu, so dialogs over it and text fields get their Esc first.
        setFogEdgeOpen(false)
      } else if (esc && winRef.current !== 'Today' && (fileRef.current || (settingsRef.current && winRef.current !== 'Tabs'))) {
        if (fileRef.current) setFileOpen(false)
        else setSettingsOpen(false)
      } else if (esc) {
        // A Path being drawn is cancelled on its own, keeping its Token selected for another try.
        const busy = !!viewRef.current?.hasWorkInProgress()
        const drawingPath = toolRef.current === 'path' && busy
        const placing = toolRef.current === 'token' || toolRef.current === 'area'
        // Inside a drawer Esc is about the drawer, unless the DM is placing something picked in it or mid-drag on the Map.
        if (inDrawer && !busy && !placing) {
          // A search field with text in it is cleared first, by the browser.
          if (target.matches('input[type=search]') && (target as HTMLInputElement).value) return
          if (closeLinkPreview(inDrawer)) return
          // PROTOTYPE (#355): in D the reading window goes first, then the Vault; a pinned one only by Esc inside it.
          const last = winRef.current === 'Both' ? windowsRef.current.find((w) => w.reader) : undefined
          if (last) closeWindowRef.current(last)
          else if (drawerRef.current) void toggleDrawer(drawerRef.current)
          return
        }
        // Placing a Spell found in the Spell search keeps the search, and the next Esc closes the drawer.
        if (inDrawer) {
          e.preventDefault()
          inDrawer.focus()
        }
        viewRef.current?.cancelDraft()
        if (drawingPath) return
        const after = afterEscape(toolRef.current, placingEffectRef.current, selectionRef.current)
        // PROTOTYPE (#355): Esc on the Map takes the newest window (B) or the reading window (D) first, then the Vault.
        const topWindow = winRef.current === 'Shelf' ? topNoteWindow(windowsRef.current) : winRef.current === 'Both' ? windowsRef.current.find((w) => w.reader) : undefined
        const closes = busy ? null : escapeCloses(toolRef.current, after.tool, selectionRef.current, !!drawerRef.current || !!topWindow)
        if (closes === 'drawer' && topWindow) return closeWindowRef.current(topWindow)
        if (closes === 'ruler' && m?.ruler) dispatch({ type: 'clearRuler' })
        if (closes === 'drawer' && drawerRef.current) void toggleDrawer(drawerRef.current)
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
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && toolRef.current === 'pieces' && selectionRef.current.mapPieceId) {
        dispatch({ type: 'removeMapPiece', mapPieceId: selectionRef.current.mapPieceId })
      } else if (e.key === 'Backspace' && viewRef.current?.takeBack()) {
        // A Polygon being drawn takes Backspace for its last corner, so the selected Effect Marker is kept.
        e.preventDefault()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectionRef.current.tokenId) {
        dispatch({ type: 'removeToken', tokenId: selectionRef.current.tokenId })
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectionRef.current.markerId) {
        dispatch({ type: 'removeEffectMarker', markerId: selectionRef.current.markerId })
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectionRef.current.ruler) {
        // A drag of it ends first, or its next move would bring the Ruler back.
        viewRef.current?.cancelDraft()
        dispatch({ type: 'clearRuler' })
      } else if (arrow && m) {
        e.preventDefault()
        if (arrow.kind === 'playerViewport') {
          const { square } = m.viewport
          dispatch({ type: 'movePlayerViewport', topLeft: fromSquares({ col: square.col + arrow.by.col, row: square.row + arrow.by.row }, m.calibration) })
        } else if (arrow.kind === 'selection') dispatch({ ...arrow.command, run: nudgeRunRef.current })
        else viewRef.current?.panBySquares(arrow.by)
      } else if ((e.key === '[' || e.key === ']') && !ctrl && !e.altKey && isFogTool(toolRef.current)) {
        setFogBrushFt((ft) => steppedFogBrush(ft, e.key === '[' ? -1 : 1))
      } else if ((e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0') && !ctrl && !e.altKey && m?.map) {
        // Player Zoom (ADR 0009): step to the next notch, or back to Table Scale.
        const zoom = e.key === '0' ? 1 : stepZoom(m.viewport.zoom, e.key === '-' ? -1 : 1, m.playerZoom.min)
        if (zoom !== m.viewport.zoom) dispatch({ type: 'zoomPlayerViewport', zoom })
      } else if (e.key === '?') {
        // Matched on the typed character, so it works on any keyboard layout, AltGr ones included.
        toggleHelp()
      } else if (e.key.toLowerCase() === 'l' && !ctrl && !e.altKey) {
        void toggleDrawer('library')
      } else if (e.key.toLowerCase() === 'j' && !ctrl && !e.altKey) {
        void toggleDrawer('notes')
      } else if (e.key.toLowerCase() === 't' && !ctrl && !e.altKey) {
        setTracker(toggleTracker)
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
  }, [dispatch, projectUndo, send, setSelection, toggleHelp, turn, groupSelected, toggleDrawer])

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 6000)
    return () => clearTimeout(t)
  }, [error])

  // A save error shows as a toast, and stays as a warning dot on the rail's File button (ADR-0033).
  const saveError = status?.lastError ?? null
  useEffect(() => {
    if (saveError) setError(saveError)
  }, [saveError])

  // The remembered widths arrive with the app status; each status is a new object, so follow the numbers only.
  const savedRight = status?.panelWidths.rightPanel
  const savedLibrary = status?.panelWidths.libraryDrawer
  const savedNotes = status?.panelWidths.notesDrawer
  const savedTracker = status?.panelWidths.combatTracker
  const savedDetail = status?.panelWidths.detailWindow
  useEffect(() => {
    if (savedRight === undefined || savedLibrary === undefined || savedNotes === undefined || savedTracker === undefined || savedDetail === undefined) return
    setPanelWidths({ rightPanel: savedRight, libraryDrawer: savedLibrary, notesDrawer: savedNotes, combatTracker: savedTracker, detailWindow: savedDetail })
  }, [savedRight, savedLibrary, savedNotes, savedTracker, savedDetail])
  // The same for where the Notes drawer sits: follow the saved value, not each status object, so a drag is not reset.
  const savedNotesPane = status && JSON.stringify(status.notesPane)
  useEffect(() => {
    if (savedNotesPane) setNotesPane(JSON.parse(savedNotesPane) as NotesPane)
  }, [savedNotesPane])
  // Follow the width the Map and a docked detail window share, and the Map's right-hand column's (a pill is narrower).
  useEffect(() => {
    const area = mapAreaRef.current
    const corner = cornerRef.current
    if (!area || !corner) return
    const measure = () => {
      setMapAreaWidth(area.clientWidth)
      setCornerWidth(corner.offsetWidth)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(area)
    observer.observe(corner)
    measure()
    return () => observer.disconnect()
  }, [])
  // shortcut: half the window as drawn, not on each window resize; a resize redraws soon enough through other state.
  const shownWidths = { ...panelWidths, notesDrawer: notesDrawerWidth(panelWidths.notesDrawer, window.innerWidth) }
  const resizer = (panel: ResizablePanel) => (
    <PanelResizer
      panel={panel}
      width={shownWidths[panel]}
      onResize={(width) => setPanelWidths((widths) => ({ ...widths, [panel]: width }))}
      onCommit={(width) => void api.setPanelWidth(panel, width)}
    />
  )

  // The Player Display went away while the Player Screen was up and there are several monitors left to choose
  // from: open the Player Screen settings so the DM picks one there.
  const needsDisplayPick = status?.needsDisplayPick ?? false
  useEffect(() => {
    if (!needsDisplayPick) return
    if (winRef.current === 'Today') return setOpenDialog('playerScreen')
    setSettingsPage('table')
    setSettingsOpen(true)
  }, [needsDisplayPick])

  const warning = model?.map ? zoomWarning(model.viewport.zoom, model.playerZoom.sent) : null
  const detail = model ? detailView(model, selection) : null
  const selectedMarker = model?.effectMarkers.find((m) => m.id === selection.markerId)
  const caster = model?.tokens.find((t) => t.id === spellCaster(selection, model.combat))
  const casterName = caster ? caster.name || caster.label : null
  // PROTOTYPE (#354)
  const layout = useVariant('Layout', LAYOUTS)
  // PROTOTYPE (#356)
  const fit = useVariant('Combat', FITS)
  // PROTOTYPE (#366)
  const noteLook = useVariant('Note window', NOTE_LOOKS)
  const [vaultFolded, setVaultFolded] = useState(false)
  const floating = layout !== 'Today'
  const [listsOpen, setListsOpen] = useState(false)
  const contextKind = model ? panelView(model, selection, tool).kind : 'lists'
  /** What the one window on the right shows (A); closing it uncovers the next. */
  const slot = fogEdgeOpen ? 'fogEdge' : libraryOpen ? 'library' : notesDocked ? 'notes' : contextKind === 'area' || contextKind === 'areas' ? 'context' : detail ? 'detail' : listsOpen && contextKind === 'lists' ? 'lists' : model?.combat ? 'turn' : 'none'
  const word = floating ? 'Table View' : 'Player Screen'
  const detailFloats = detailWindowFloats(mapAreaWidth, panelWidths.detailWindow)
  /** Start combat, from the Combat Tracker's header: opens the Start combat screen (ADR-0015). */
  const startCombat = useCallback(() => setOpenDialog('startCombat'), [])

  // PROTOTYPE (#355)
  const rightWidth = !proto || !drawer || win === 'Browser' ? 0 : win === 'Shelf' || win === 'Both' ? SHELF_WIDTH : tabsWidth
  const placingNow = tool === 'token' || tool === 'area'
  /** D: in the reading window, unless it is pinned, being edited, or the item is already open; then in one of its own. */
  const read = (item: VaultItem, inNew: boolean) => {
    vault.setSelected(`${item.kind}:${item.id}`)
    const target = item.kind === 'Note' ? null : { kind: item.kind, id: item.id }
    // PROTOTYPE (#356): on a small window the Vault makes room; drawn first, so the free spot is under its bar.
    if (fit !== 'Today' && innerWidth < 1600) flushSync(() => setVaultFolded(true))
    setNoteWindows((ws) => {
      const shown = ws.find((w) => (target ? w.item?.kind === target.kind && w.item.id === target.id : !w.item && currentNote(w.history) === item.id))
      if (shown) return focusNoteWindow(ws, shown.id)
      const reader = ws.find((w) => w.reader && !noteWindows.dirty.current.has(w.id))
      if (reader && !inNew) {
        const box = windowBox(reader.id)
        const size = box ? { w: box.w, h: box.h } : reader.size
        return focusNoteWindow(ws, reader.id).map((w) => (w.id === reader.id ? { ...w, size, item: target ?? undefined, heading: undefined, history: target ? EMPTY_HISTORY : openInHistory(w.item ? EMPTY_HISTORY : w.history, item.id) } : w))
      }
      const next = target ? openLibraryWindow(ws, target, { x: 370, y: 80 }) : openNoteWindow(ws, item.id, { x: 370, y: 80 })
      const id = next[next.length - 1].id
      return next.map((w) => (w.id === id ? { ...w, reader: !inNew } : w.reader ? { ...w, reader: inNew } : w))
    })
  }
  const showing = (w: NoteWindow) => (w.item ? `${w.item.kind}:${w.item.id}` : `Note:${currentNote(w.history)}`)
  const keep = (key: string) => win === 'Both' && setNoteWindows((ws) => keepNoteWindow(ws, ws.find((w) => showing(w) === key)?.id))
  useSavedWindows(win === 'Both', model?.notesFolder ?? null, projectSwitches, { windows: noteWindows.windows, vaultOpen: !!drawer, section: vault.section }, (s) => {
    setNoteWindows(s.windows)
    vault.setSection(s.section)
    setDrawer(s.vaultOpen ? 'library' : null)
  })
  /** B: beside the Vault, stepping left and down past the windows already there. A: right of the Combat column. */
  const popOut = (item: VaultItem, inNew = false) => {
    if (win === 'Both') return read(item, inNew)
    const open = windowsRef.current
    const host = hostRef.current!
    const n = open.length % 6
    const at = win === 'Browser' ? { x: Math.max(8, host.clientWidth - 460 - n * 30), y: 62 + n * 34 } : { x: Math.max(8, host.clientWidth - rightWidth - 30 - 440 - n * 30), y: 62 + n * 34 }
    if (item.kind === 'Note') setNoteWindows((ws) => openNoteWindow(ws, item.id, at))
    else setNoteWindows((ws) => openLibraryWindow(ws, { kind: item.kind, id: item.id }, at))
    if (win === 'Tabs') setTab('item')
  }
  const vaultProps = proto && model && library && {
    state: vault, model, library, entries: libraryRefs.entries, filters: libraryFilters, onFiltersChange: setLibraryFilters, placingId: placing?.statBlock.id ?? null,
    onOpen: popOut, onKeep: keep, onPlace: (s: LibraryStatBlockView) => void placeFromLibrary(s), onPlaceSpell: placeSpell, dispatch, onLibraryChange: libraryChanged, onDirtyChange: setLibraryUnsaved, onError: setError, ask,
    onChooseNotesFolder: () => void chooseNotesFolder(), onNoteMoved: (from: string, to: string) => (void dispatch({ type: 'moveNotePins', from, to }), setNoteWindows((ws) => moveInNoteWindows(ws, from, to))), filesAdded: notesFilesAdded, onSearchAll: () => setNoteSearch((n) => n + 1),
  }
  const settingsPages = (shape: 'side' | 'row' | 'long') => model && (
    <SettingsPages shape={shape} page={settingsPage} setPage={setSettingsPage} model={model} status={status} library={library} dispatch={dispatch} onFogEdge={() => (closeSettings(), setFogEdgeOpen(true))} onChooseNotesFolder={() => void chooseNotesFolder()} onLibraryChange={libraryChanged} onTour={() => (closeSettings(), setTouring(true))} onClose={closeSettings} />
  )
  // A Stat Block dragged from the Vault onto the Map places one Token there.
  useEffect(() => {
    const host = hostRef.current
    if (!host || !proto || !mapView) return
    const over = (e: DragEvent) => e.dataTransfer?.types.includes(DRAG_STAT_BLOCK) && e.preventDefault()
    const drop = (e: DragEvent) => {
      const statBlock = library?.statBlocks.find((s) => s.id === e.dataTransfer?.getData(DRAG_STAT_BLOCK))
      if (!statBlock) return
      e.preventDefault()
      const r = host.getBoundingClientRect()
      void dispatch({ type: 'addToken', statBlock, at: mapView.toMap({ x: e.clientX - r.left, y: e.clientY - r.top }) })
    }
    host.addEventListener('dragover', over)
    host.addEventListener('drop', drop)
    return () => (host.removeEventListener('dragover', over), host.removeEventListener('drop', drop))
  }, [proto, mapView, library, dispatch])

  const title = windowTitle(model?.maps.length ? model.projectName : null, status)
  useEffect(() => {
    document.title = title
  }, [title])

  const trackerPane = tracker.open && model && (
          <>
            <CombatTracker
              model={model}
              dispatch={dispatch}
              selection={selection}
              setSelection={setSelection}
              onTurn={turn}
              onStartCombat={startCombat}
              onGroup={groupSelected}
              canGroup={groupableCombatants(model, selection).length >= 2}
              onClose={() => setTracker(closeTracker())}
              width={panelWidths.combatTracker}
            />
            {resizer('combatTracker')}
          </>
        )
  const detailPane = detail && model && (
            <div className={`detail-dock${detailFloats ? ' floating' : ''}`}>
              <div className="detail-window" style={{ width: panelWidths.detailWindow }}>
                <PlaceEffectContext.Provider value={placeEffect}>
                  <DetailWindow
                    key={detail.kind === 'token' ? detail.token.id : detail.kind === 'pc' ? detail.pc.id : detail.combatant.id}
                    model={model}
                    view={detail}
                    dispatch={dispatch}
                    onClose={() => setSelection(emptySelection)}
                  />
                </PlaceEffectContext.Provider>
              </div>
              {resizer('detailWindow')}
            </div>
          )
  const turnPane = model?.combat && (
                <PlaceEffectContext.Provider value={placeEffect}>
                  <TurnBox model={model} dispatch={dispatch} />
                </PlaceEffectContext.Provider>
              )
  return (
    <AskContext.Provider value={ask}>
    <FocusInitiativeContext.Provider value={focusInitiativeOf}>
    <div className="app">
      <LibrarySpellsContext.Provider value={librarySpells}>
      <LibraryRefsContext.Provider value={libraryRefs}>
      <main className="workspace" data-slot={slot} data-turn={!!model?.combat} data-detail={!!detail} data-tracker={tracker.open} data-context={contextKind} data-right={rightWidth > 0} data-placing={proto && placingNow} data-tab={win === 'Tabs' ? (drawer ? tab : 'closed') : undefined} style={cssVars({ '--right-w': `${rightWidth}px` })}>
        <LayoutBar model={model} note={noteLook} />
        <ToolRail
          tool={tool}
          onPick={setTool}
          helpOpen={openDialog === 'help'}
          onHelp={toggleHelp}
          floating={floating}
          before={(layout === 'Hotbar' || layout === 'Mix') && (
            <div className="rail-group">
              <button className="icon" aria-label="Undo" disabled={!model?.canUndo} onClick={() => void dispatch({ type: 'undo' })} title="Undo (Ctrl+Z)"><Undo2 size={20} /></button>
              <button className="icon" aria-label="Redo" disabled={!model?.canRedo} onClick={() => void dispatch({ type: 'redo' })} title="Redo (Ctrl+Shift+Z)"><Redo2 size={20} /></button>
            </div>
          )}
        >
          {floating && (
            <button className={`icon${listsOpen ? ' active' : ''}`} aria-label="On this Map" aria-pressed={listsOpen} disabled={!model} onClick={() => setListsOpen(!listsOpen)} title={`On this Map\nIts Areas and Effect Markers: reveal, hide and select them`}>
              <Layers size={20} />
            </button>
          )}
          <button
            className={`icon${tracker.open ? ' active' : ''}`}
            aria-label="Combat Tracker"
            aria-pressed={tracker.open}
            disabled={!model}
            onClick={() => setTracker(toggleTracker)}
            title={`Combat Tracker (T)\nEvery Token and PC; Start combat from its header`}
          >
            <ListOrdered size={20} />
          </button>
          {proto && (
            <>
              <button className={`icon${drawer && (win !== 'Tabs' || tab !== 'settings') ? ' active' : ''}`} aria-label="Vault" aria-pressed={!!drawer} onClick={openVault} title={`Vault (L; J for its Notes)\nYour Notes, Stat Blocks, Spells, Lair Actions and Conditions`}>
                <VaultIcon size={20} />
              </button>
              <button className={`icon${settingsOpen ? ' active' : ''}`} aria-label="Settings" aria-pressed={settingsOpen} onClick={() => openSettings()} title={`Settings\nTable View, Appearance, the Vault's folders and updates`}>
                <Gear size={20} />
              </button>
              <button className={`icon${fileOpen ? ' active' : ''}`} aria-label="File" aria-pressed={fileOpen} onClick={() => setFileOpen(!fileOpen)} title={`File\n${saveStatusText(status)}`}>
                <Folder size={20} />
              </button>
            </>
          )}
          {!proto && (<>
          <button
            className={`icon${libraryOpen ? ' active' : ''}`}
            aria-label="Library"
            aria-pressed={libraryOpen}
            onClick={() => void toggleDrawer('library')}
            title={`Library (L)\nYour monsters and NPCs: search them, read their Stat Blocks and place them as Tokens`}
          >
            <BookOpen size={20} />
          </button>
          <button
            className={`icon${drawer === 'notes' ? ' active' : ''}`}
            aria-label="Notes"
            aria-pressed={drawer === 'notes'}
            onClick={() => void toggleDrawer('notes')}
            title={`Notes (J)\nYour Notes folder (an Obsidian vault works): read, edit and link Notes`}
          >
            <NotebookText size={20} />
          </button>
          <button className="icon" aria-label={word} disabled={!model} onClick={() => setOpenDialog('playerScreen')} title={`${word}\n${word} settings: show/hide, Player Display, grid overlays`}>
            <Monitor size={20} />
          </button>
          <button className="icon" aria-label="File" onClick={() => setOpenDialog('file')} title={`File\nProject file: Import Map, Open, Save as, Appearance\n${saveStatusText(status)}`}>
            <Folder size={20} />
            {saveError && <span className="warning-dot" aria-hidden />}
          </button>
          </>)}
        </ToolRail>
        {layout === 'Mix' && fit !== 'Today' && model ? (
          (tracker.open || detail || model.combat) && (
            <CombatFit
              fit={fit}
              model={model}
              tracker={trackerPane || null}
              turn={turnPane}
              detail={detailPane}
              detailId={detail ? (detail.kind === 'token' ? detail.token.id : detail.kind === 'pc' ? detail.pc.id : detail.combatant.id) : null}
              detailName={detail ? (detail.kind === 'token' ? detail.token.name : detail.kind === 'pc' ? detail.pc.name : detail.combatant.name) : ''}
              onDeselect={() => setSelection(emptySelection)}
              onTurn={turn}
              onOpenTracker={() => setTracker(openTracker())}
            />
          )
        ) : layout === 'Mix' ? (
          (tracker.open || detail) && (
            <div className="combat-column">
              {trackerPane}
              {detail ? detailPane : turnPane}
            </div>
          )
        ) : (
          trackerPane
        )}
        <div className="map-area" ref={mapAreaRef}>
          <MapTabs model={model} dispatch={dispatch} onAddMap={() => void api.importMap().then(report)} onSetUp={(mapId, tool) => void setUpMap(mapId, tool)} />
          {/* The Detail window and the Map side by side; a floating Detail window floats over this row. */}
          <div className="map-row">
          {layout !== 'Mix' && detailPane}
          <div className="map-host" ref={hostRef}>
            {model?.map && <NotePinsLayer view={mapView} folder={model.notesFolder} pins={model.notePins} rotation={model.viewport.rotation} squarePx={model.calibration.pixelsPerSquare} dispatch={dispatch} onOpen={openNoteWindowAt} onOpenInDrawer={(pin) => openInDrawer(pin.path)} onShow={(pin) => closeShownNote(pin.path)} onWatch={setHandoutFiles} />}
            {(model?.notesFolder || noteWindows.windows.length > 0) && <NoteWindows state={noteWindows} folder={model?.notesFolder ?? null} library={library} onLibraryChange={libraryChanged} ask={ask} onOpenInDrawer={openInDrawer} onError={setError} onFilesAdded={(paths) => setNotesFilesAdded({ paths })} headerActions={handoutActions} />}
            <div className="map-corner" ref={cornerRef}>
              {fogEdgeOpen && model?.map && <FogEdgeMenu model={model} dispatch={dispatch} onPreview={previewFogEdge} onClose={() => setFogEdgeOpen(false)} />}
              {layout !== 'Mix' && turnPane}
              <div className="send-box-slot">
                {model && (
                  <SendBox
                    model={model}
                    status={status}
                    zoomWarning={warning}
                    zoomControl={floating ? <ZoomControl model={model} dispatch={dispatch} /> : undefined}
                    onSend={send}
                    onRevert={() => void revertToPlayers()}
                    onUndo={() => dispatch({ type: 'undo' })}
                    onRedo={() => dispatch({ type: 'redo' })}
                    onShowPlayerScreen={() => void api.showPlayerScreen()}
                    onTableScale={() => dispatch({ type: 'zoomPlayerViewport', zoom: 1 })}
                  />
                )}
              </div>
            </div>
            {!model?.map && (
              <div className="empty">
                <p>No Map yet.</p>
                <button className="primary" onClick={() => switchProject(api.importMap).then(report)}>
                  Import a Map (PNG, JPG or .dd2vtt)
                </button>
                <button onClick={() => switchProject(api.openProject).then(report)}>Open a Project</button>
              </div>
            )}
          </div>
          </div>
          {selectedMarker && model && (
            <EffectMarkerBox key={selectedMarker.id} marker={selectedMarker} combat={model.combat} docked={!floating && mapBoxDocks(mapAreaWidth, cornerWidth)} dispatch={dispatch} onClose={() => setSelection(emptySelection)} />
          )}
        </div>
        {resizer(libraryOpen ? 'libraryDrawer' : notesDocked ? 'notesDrawer' : 'rightPanel')}
        {/* One right panel: the Library takes the right panel's place while open, so the Map and its boxes make room (ADR-0033). */}
        <div className="right-side">
          <aside className="sidebar" data-kind={contextKind} hidden={floating ? contextKind === 'lists' && !listsOpen : libraryOpen || notesDocked} style={{ width: panelWidths.rightPanel }}>
            <PlaceEffectContext.Provider value={placeEffect}>
              {model && (
                <ContextPanel
                  model={model}
                  dispatch={dispatch}
                  tool={tool}
                  selection={selection}
                  setSelection={setSelection}
                  calibrationPoints={calibrationPoints}
                  placing={placing}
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
              )}
            </PlaceEffectContext.Provider>
          </aside>
          {vaultProps && drawer && win === 'Browser' && <VaultBrowser {...vaultProps} away={placingNow} onPopOut={(item) => (popOut(item), void toggleDrawer(drawer))} onClose={() => void toggleDrawer(drawer)} />}
          {vaultProps && drawer && win === 'Both' && <VaultList2 {...vaultProps} folded={fit !== 'Today' && vaultFolded} onFold={fit === 'Today' ? undefined : () => setVaultFolded(!vaultFolded)} onClose={() => void toggleDrawer(drawer)} />}
          {vaultProps && drawer && win === 'Shelf' && <VaultShelf {...vaultProps} onClose={() => void toggleDrawer(drawer)} />}
          {vaultProps && drawer && win === 'Tabs' && (
            <TabWindow {...vaultProps} tab={tab} setTab={setTab} width={tabsWidth} setWidth={setTabsWidth} windows={noteWindows.windows} settings={settingsOpen ? settingsPages('row') : null} onCloseSettings={closeSettings} onShowItem={(w) => (setNoteWindows((ws) => focusNoteWindow(ws, w.id)), setTab('item'))} onCloseItem={closeWindow} onClose={() => void toggleDrawer(drawer)} />
          )}
          {settingsOpen && (win === 'Browser' || win === 'Both') && <DockPopover label="Settings" right={10} onClose={closeSettings}>{settingsPages('side')}</DockPopover>}
          {settingsOpen && win === 'Shelf' && <FloatFrame id="Settings" title="Settings" className="settings-window" first={() => ({ x: innerWidth - Math.max(rightWidth, 10) - 460, y: 62, w: 440, h: Math.min(innerHeight - 200, 620) })} onClose={closeSettings}>{settingsPages('long')}</FloatFrame>}
          {fileOpen && (
            <DockPopover label="File" right={10} onClose={() => setFileOpen(false)}>
              <InlineDialog.Provider value>
                <FileDialog projectOnly model={model} status={status} report={report} switchProject={switchProject} onChooseNotesFolder={chooseNotesFolder} onAddMapPiece={addMapPiece} onAppearance={() => {}} onClose={() => setFileOpen(false)} />
              </InlineDialog.Provider>
            </DockPopover>
          )}
          {!proto && libraryOpen && (
              <LibraryDrawer
                onClose={() => void toggleDrawer('library')}
                tab={libraryTab}
                onTabChange={setLibraryTab}
                filters={libraryFilters}
                onFiltersChange={setLibraryFilters}
                spellFilters={spellFilters}
                onSpellFiltersChange={setSpellFilters}
                recentSpells={model?.recentSpells ?? []}
                casterName={casterName}
                onPlaceSpell={placeSpell}
                dispatch={dispatch}
                fiveEIcons={model?.fiveEIcons ?? {}}
                damageTypeTextures={model?.markerTextures.damageTypes ?? {}}
                onLibraryChange={libraryChanged}
                onDirtyChange={setLibraryUnsaved}
                onPlace={(s) => void placeFromLibrary(s)}
                placingId={placing?.statBlock.id ?? null}
                reveal={revealed}
                shared={library}
                width={panelWidths.libraryDrawer}
              />
          )}
          {!proto && drawer === 'notes' && (
            <NotesDrawer
              folder={model?.notesFolder ?? null}
              notes={noteNavigation}
              ask={ask}
              onClose={() => void toggleDrawer('notes')}
              onError={setError}
              onMoved={(from, to) => {
                void dispatch({ type: 'moveNotePins', from, to })
                setNoteWindows((ws) => moveInNoteWindows(ws, from, to))
              }}
              onChooseFolder={() => void chooseNotesFolder().then((r) => !r.ok && report(r))}
              filesAdded={notesFilesAdded}
              onFilesAdded={(paths) => setNotesFilesAdded({ paths })}
              width={shownWidths.notesDrawer}
              pane={notesPane}
              onPane={(pane, save) => {
                setNotesPane(pane)
                if (save) void api.setNotesPane(pane)
              }}
              onSearch={() => setNoteSearch((n) => n + 1)}
              scrollTo={notesScrollTo}
            />
          )}
        </div>
      </main>
      {noteSearch > 0 && <QuickSearch key={noteSearch} onPickNote={openSearchedNote} onClose={() => setNoteSearch(0)} />}
      </LibraryRefsContext.Provider>
      </LibrarySpellsContext.Provider>
      {openDialog === 'file' && <FileDialog model={model} status={status} report={report} switchProject={switchProject} onChooseNotesFolder={chooseNotesFolder} onAddMapPiece={addMapPiece} onAppearance={() => setOpenDialog('appearance')} onClose={() => setOpenDialog(null)} />}
      {openDialog === 'playerScreen' && model && (
        <PlayerScreenDialog
          model={model}
          status={status}
          dispatch={dispatch}
          onFogEdge={() => {
            setOpenDialog(null)
            setFogEdgeOpen(true)
          }}
          onClose={() => setOpenDialog(null)}
        />
      )}
      {openDialog === 'startCombat' && model && !model.combat && <StartCombatDialog model={model} dispatch={dispatch} onBegun={() => setTracker(openTracker())} onClose={() => setOpenDialog(null)} />}
      {openDialog === 'appearance' && <AppearanceDialog appearance={appearance} onClose={() => setOpenDialog(null)} />}
      {openDialog === 'help' && (
        <HelpDialog
          sections={HELP_SECTIONS}
          onTour={() => {
            setOpenDialog(null)
            setTouring(true)
          }}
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
          <button onClick={() => void api.restartToInstall()} title={`Quit, install version ${status.updateReady} and open the app again`}>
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
