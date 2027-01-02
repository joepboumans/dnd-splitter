---
type: object
cluster: screens
universe: live
status: verified: 2027-01-02 8abb2fc8
title: DM View
entity: src/renderer/src/dm/App.tsx
description: "The DM window: full Map and all controls."
---

# DM View

The DM's window: the whole Open Map, and over it the Combat column, Map tabs, Dock, Hotbar and Send box (`App` in `src/renderer/src/dm/App.tsx`,
loaded from `dm.html`).

## Why this shape

It holds no Project state of its own but where its floating windows are, which it saves as they change (#401). It sends Commands over IPC and draws the `DmViewModel` that main broadcasts
after each one (not after each step of a marker or Ruler drag, which only players need), so a crash or reload loses
nothing. Only drag previews are local, and they use the same `grid.ts` as Session so they match what is stored. No top
bar (ADR-0033): tools sit in the Hotbar at the bottom centre (ADR-0038).

## Shape

- `App` holds the model (`useState<DmViewModel>`) and subscribes with `api.onDmModel`. It asks for the first one (`api.ready`) before
  `MapView` has started, so the Map's images load meanwhile and the panels can be there before the canvas (#513).
- What is open where, and how wide: `PanelArrangement` in `src/renderer/src/dm/panelArrangement.ts` (pure: which panel
  opens and closes which), held by `usePanelArrangement.ts`, which follows the remembered widths. The Details are
  there while the selection has something to show in them (`detailView`, `src/renderer/src/dm/combatTrackerRules.ts:157`), during Combat in a tab
  beside the turn's (`src/renderer/src/dm/combatTabs.ts`, pure, held by `useCombatTabs.ts`).
- Where each is: the Combat column (`CombatTracker.tsx`, under it `TurnBox.tsx` or `Details.tsx`, with `CombatTabBar.tsx` while there are both; `TurnBar.tsx` for a closed tracker in Combat) on the left, the Map tabs right of
  it, the Dock (`Dock.tsx`) at the top right with what it opens under it, the Hotbar at the bottom centre and the Send box
  (`SendBox.tsx`) at the bottom right. None covers another: `widestPanels` in `panelArrangement.ts` ends the Combat column just before
  the Hotbar in the middle of the window, and narrows what is under the Dock where a tool's options need the room. The widths the DM chose are kept (`src/shared/panelWidths.ts`). `e2e/frameFits.spec.ts` checks every combination.
- Keyboard handler in `App.tsx`, with the help overlay's list above it (`HELP_SECTIONS`); the tool rows in that list come
  from the tools' own list (`toolHelp` in `src/renderer/src/dm/help.ts`).
- Tools and their keys: `RAIL_GROUPS` in `src/renderer/src/dm/tools/rail.ts`, drawn by `src/renderer/src/dm/Hotbar.tsx`
  after Undo and Redo. Map Pieces and Calibrate (`MAP_SETUP_TOOLS`) are not in the Hotbar but in each Map tab's menu (`src/renderer/src/dm/MapTabs.tsx`).
- One thing at a time sits right above the Hotbar: the options of the tool in hand, or the Map box of an Effect
  Marker selected after it (`aboveHotbar` in `src/renderer/src/dm/contextPanel.ts`). A tool without a button in the Hotbar
  (`hasHotbarButton`) keeps its options there. Nothing that opens takes its place.
- Where the Hotbar goes between the panels: `src/renderer/src/dm/hotbarPlace.ts`. It is centred with padding, never with
  a CSS transform: that would move its fixed menu.
- Esc closes an open menu or pop-over and nothing else (`useEscape` in `src/renderer/src/dm/dialogs.tsx`); then
  `src/renderer/src/dm/escape.ts` says what it does: the Reading window goes first, then the Vault window, then what is open under the Dock
  (`escapeCloses`, `:39`). With focus in an Item window it closes that
  window (`escapeTakenBy`, `:27`), in the Vault window the Reading window and then the Vault window (`closedByEsc`, `src/renderer/src/dm/itemWindowList.ts:184`), also when the button or text that had the focus is
  gone (`src/renderer/src/dm/keptFocus.ts:30`). From inside either, an Esc while the DM places something or draws on the Map ends only that. Closing a window with
  unsaved edits asks first, and so do another Project and another Library (`leaveUnsaved` in `src/renderer/src/dm/dialogs.tsx`).
- Settings (`src/renderer/src/dm/Settings.tsx:16`, #404; its small pages in `src/renderer/src/dm/settingsPages.tsx:8`, `:42`, `:91`) and File
  (`src/renderer/src/dm/FilePopup.tsx:9`, #405) are pop-ups over all that, one at a time (`DOCK_POPUPS`, `src/renderer/src/dm/Dock.tsx:27`):
  `src/renderer/src/dm/DockPopup.tsx:9` places them under the Dock and catches the clicks outside them, so they reach neither the Map nor a
  panel. The Dock rises above that (`.dock.over`, `src/renderer/src/dm/styles.css:105`); its button of a panel that shows closes only the
  pop-up (`toggleInDock`, `src/renderer/src/dm/App.tsx:1154`). `App` keeps the page last used (`:410`).
- Item windows float over the Map (#394): one Reading window that the next opened item replaces, and those the DM keeps
  open, as a PC's [Character Sheet](../combat/character-sheet.md) always opens (#402). `src/renderer/src/dm/itemWindowList.ts:150` holds the rules, `src/renderer/src/dm/ItemWindows.tsx:260` draws them.
- A new Item window opens in a free spot (#395): `src/renderer/src/dm/freeSpot.ts` (pure) tries sizes from 400×560 down to 280×200
  clear of the open windows, the Vault window and the panels, nearest the Vault window where it stands now (`Room.beside`, #403), or while that is closed
  nearest the place left of where it first opens (`Room.wishedCorner`); then right against them, without the 10 px margin; and overlaps when nothing
  fits. `roomNow` (`src/renderer/src/dm/freeArea.ts`) measures the panels (`PANELS`, those with
  `windowsAvoid`), and the open windows count where they are drawn. Dragging and resizing avoid nothing.
- A [Story Board](../notes/story-board.md)'s window (#524) is always kept open too, and opens large, over windows but not over panels (`boardSpot` in `freeSpot.ts`), or where it was left (`OpenHow.closed`, #530).
  In full screen it lies over the Map and every panel and under the other windows and the Vault; the Map's keys then do nothing, and Esc from the Vault or with the focus nowhere leaves full screen last (`closedByEsc`).
  A key pressed in it never does anything on the Map, but for those `leavesBoard` lets through (#525).
- The Vault window (#396, `src/renderer/src/dm/Vault.tsx`) is one more window in that stack; `useItemWindows` holds where it is, its
  section and whether it is open. Its box on screen is that of `.vault`. While the DM places something or drags one of its
  rows (`data-faded` on `.item-windows`), all these windows fade and let the mouse through to the Map; while a Note is dragged the
  Vault window does not, as its folders take the Note too. Its Notes section is `NotesSection.tsx` ([Note](../notes/note.md), #399).
  `src/renderer/src/dm/StatBlockDrop.tsx` takes the dropped row. The Vault's search and filters (#397) narrow the rows in `vaultGroups`
  (`src/renderer/src/dm/vaultSections.ts`), and the Notes in `foundNotes` there, whose hits take the place of the tree: the text lives as long as
  the window is open, the filters in `App` until a restart. Esc in the search with text in it is the browser's, which clears it (`filled search` in `escape.ts`).
- The Vault window folds to its title bar (#400): `folded` in `VaultWindow` (`src/renderer/src/dm/vaultSections.ts:28`), beside its `box`,
  which keeps the size it unfolds to. Its button does it at any size (`src/renderer/src/dm/Vault.tsx:205`); an item opened from a row does it under
  `VAULT_FOLDS_UNDER` (1600 px, `src/renderer/src/dm/vaultSections.ts:51`; `openFromVault`, `src/renderer/src/dm/ItemWindows.tsx:177`), and `freeSpot` then puts a new window right
  under the bar (`Room.under`, `src/renderer/src/dm/freeArea.ts:25`; `rightUnder`, `src/renderer/src/dm/freeSpot.ts:40`). The rows stay in the DOM, so the list keeps its scroll. L, J and the Dock's button unfold it (`src/renderer/src/dm/ItemWindows.tsx:89`; `toggledSection`, `src/renderer/src/dm/vaultSections.ts`).
  A Note opened from the tree leaves the focus on its row, but where the Vault folds its window has it.
  Where the row is no longer under the mouse after the first click, the fast clicks that follow in the same place are taken: the second
  keeps the item open and none reaches the Map (`takeSecondClick`, `src/renderer/src/dm/secondClick.ts:21`). The browser counts them.
- A dialog (`Dialog`, `src/renderer/src/dm/dialogs.tsx:88`) is drawn in `document.body`, over all of these, and makes the rest
  of the page `inert`; while one shows (`dialogShows`, `:73`) the shortcuts in `App.tsx` do nothing. Help keeps its own.
- All these windows share a frame (`src/renderer/src/dm/FloatingBox.tsx`), which draws them whole below the Dock, and the Vault window
  also beside what is open under it (`src/renderer/src/dm/floatingRoom.ts`). In a smaller room only where they are drawn changes; the
  place the DM chose is kept until the DM moves or resizes the window.
- The Project saves these windows (#401): `src/renderer/src/dm/savedWindows.ts` (pure) turns them into the `WindowArrangement` and back (`arrangementOf`, `:69`;
  `openedArrangement`, `:83`), and
  `src/renderer/src/dm/useSavedWindows.ts` saves every change with `api.arrangeWindows` (`:74`) and brings them back when a Project opens, which it
  sees by the `opened` number that comes with each model (`:27`; `src/renderer/src/dm/App.tsx:668`). A Library item is saved with the last name the Library had
  for it, also when that is another Library now (`nameLibraryItems`, `src/renderer/src/dm/savedWindows.ts:49`). Character Sheets show at once. A Note waits for the Notes folder and a Library item for
  the Library (`Floating.waiting`, `src/renderer/src/dm/savedWindows.ts:16`): unseen but saved, for as long as those can't be read, and left out when the item is gone (`bringBackNotes`, `:126`; `bringBackLibraryItems`, `:136`; `setNotesAside`, `:146`). They come back
  `quiet`, without the focus. What is found by name is all that has an Item window (`libraryItems`, `src/renderer/src/dm/itemWindowList.ts`), so a new kind goes in
  there and in `ITEM_KINDS` (`src/core/windowArrangement.ts`); a new item is not saved until it is in the Library (`isNew`, `savedWindows.ts`). Another Notes folder closes the open Notes (`leaveNotesFor`, `src/renderer/src/dm/ItemWindows.tsx:160`) and brings back those that wait for it.
- The Map fills the window (`.map-host`) and the panels lie over it in `.frame`, which lets clicks between them through
  (ADR-0038). No panel moves the Map. `MapView` fits it when it opens and when the window changes size, until the DM pans
  or zooms; a click on a Combat Tracker row brings its Token into sight (`showToken`).
- The first click of a double-click can open a panel under the pointer. So after a press on the Map the panels let clicks
  through until the pointer moves or `DOUBLE_CLICK_MS` has passed (`awaitSecondClick` in `MapView`). A click on a
  row of the Vault window does the same for the window it opens (`openOnClick`, `src/renderer/src/dm/secondClick.ts:6`).
- Both use the free area: `src/renderer/src/dm/freeArea.ts` lists the panels and the edge each takes its room from
  (`PANELS`), and measures them as drawn. The Send box counts only while it stands above the Hotbar, and the Combat column takes its room from the top while it is only the Turn bar. A new or moved fixed panel changes that one list, which also says what lies over a Token and what a new Item window keeps clear of.
- The Map is drawn only when something on it changed, and not at all at rest (`paceFrames`, `src/renderer/src/render/frames.ts`, ADR-0040), but for
  about 30 times a second while a Marker Texture or the mist of an Effect Marker being aimed moves on it. Pixi sees what
  is added, moved or redrawn; a change inside a texture or a shader's settings has to be reported, as `FogLayer.changed` does, or the old
  picture stays. `under` (`StillLayer`) in `MapView.ts` holds what stands still under the Effect Markers, the Fog too, and is one picture while only a marker moves.
  When a Token changes or its Concentration ring turns, only the part round it is drawn again (#502), so nothing in `under` may be drawn through a filter.
- Just after the first frame with every Map Piece of the open Map in it, the DM View tells main that the Map is drawn (`mapDrawn`,
  `src/renderer/src/render/mapDrawn.ts:8`; `app:map-drawn`, #510). Only `npm run measure:start` uses it: then main writes down when that was, and shows the Table View
  window if a Map was Sent, to time that as well (`measureShow`).
- F7 shows the frame rate graph (`src/renderer/src/dm/FrameRate.tsx`) above the Send box, of the frames `paceFrames` keeps for 30 seconds. It is
  a gauge, not a panel: it is not in `PANELS`, and clicks go through it.
- Theme applied from settings (`applyTheme`).

Citations: `src/renderer/src/dm/App.tsx:103`, `:386`, `:394`, `:479`, `:669`, `:936`, `:1000`, `:1203`, `:1256`, `:595`;
`src/renderer/src/dm/panelArrangement.ts:13`, `:32`, `:64`, `:95`; `src/renderer/src/dm/usePanelArrangement.ts:10`;
`src/renderer/src/dm/help.ts:22`; `src/renderer/src/dm/dialogs.tsx:33`; `src/renderer/src/dm/escape.ts:14`, `:27`, `:39`;
`src/renderer/src/dm/MapTabs.tsx:151`; `src/main/index.ts:314`, `:126`;
`src/renderer/src/render/frames.ts:22`; `src/renderer/src/render/stillLayer.ts:60`; `src/renderer/src/dm/FrameRate.tsx:13`;
`src/renderer/src/dm/MapView.ts:102`, `:138`, `:527`, `:537`, `:589`, `:1016`; `src/renderer/src/dm/freeArea.ts:59`, `:98`, `:127`; `src/renderer/src/dm/freeSpot.ts:60`; `src/renderer/src/dm/tools/rail.ts:43`, `:97`, `:112`;
`src/renderer/src/dm/contextPanel.ts:41`; `src/core/types.ts:1001`.

## Connected to

- **owns:** panels, windows, tools, the guided tour (`tourSteps.ts`, which names each control it points at), local drag previews.
- **owned-by:** main (the DM window).
- **joins:** [Session](../project/session.md) through `api.dispatch` (`src/shared/api.ts:249`); [Theme](theme.md).
- **looks-like-but-is-not:** the [Table View window](table-view-window.md), which draws from a different model.

## If you change this

- **Hits:** `HELP_SECTIONS` in `App.tsx` when a shortcut or mouse control changes (rule in
  `docs/agents/conventions.md`), e2e specs for the screen touched, `docs/architecture/README.md` if a new IPC channel is added.
- **Does not hit:** Session or the saved file, unless a new Command is added or what a window saves changes (`WindowArrangement`).

## Surfaces

| Surface | Role |
|---|---|
| DM | uses it |
| e2e (`e2e/*.spec.ts`) | drives it |

## See

- Source: [`src/renderer/src/dm/App.tsx`](../../../../src/renderer/src/dm/App.tsx)
- As built: [ADR-0033](../../../adr/0033-a-dm-screen-without-a-top-bar.md), and the places of its panels in
  [ADR-0038](../../../adr/0038-the-map-fills-the-window.md); when it draws the Map in [ADR-0040](../../../adr/0040-the-map-is-drawn-only-when-something-changed.md)
