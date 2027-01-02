# Architecture

How DnD Splitter fits together: the Electron processes, the IPC and model flow, the runtime rules that keep the
Table View window in step with the DM View, and the seven source modules. The diagrams on this page are kept by hand.
For the import graph as the code has it today, generate it (see [Generated diagrams](#generated-diagrams)).

Domain terms are defined in [`GLOSSARY.md`](../../GLOSSARY.md); the decisions behind the rules are in
[`docs/adr/`](../adr/).

- [System](#system)
  - [System context](#system-context)
  - [Process components](#process-components)
  - [IPC and model flow](#ipc-and-model-flow)
  - [Send vs live](#send-vs-live)
  - [Lifecycle](#lifecycle)
  - [Displays](#displays)
  - [Assets](#assets)
- [Modules](#modules)
- [Generated diagrams](#generated-diagrams)

## System

### System context

Who uses DnD Splitter, what it draws on, and what lives outside it.

```mermaid
flowchart LR
  subgraph people["People"]
    dm["DM"]
    players["Players at the table"]
  end

  subgraph windows["Application windows"]
    dmView["DM View<br/>full Map, all controls"]
    tableViewWindow["Table View window<br/>display-only, Fog outside revealed Areas and Clearings"]
  end

  app["DnD Splitter<br/>Electron app"]

  subgraph displays["Physical displays"]
    dmDisplay["DM Display"]
    tableDisplay["Table Display<br/>flat on the table"]
  end

  subgraph local["Local storage (userData and chosen folders)"]
    projectFiles["Project files<br/>.dndsplit: one or more Maps (Areas, Tokens,<br/>each Map's last Send), Combat, PCs,<br/>no Undo history"]
    settings["settings.json<br/>last Project, Table Display,<br/>panel widths, Library folder,<br/>last Notes folder, Animations"]
    libraryFolder["Library folder<br/>library.json + images/"]
    notesFolder["Notes folder<br/>Markdown Notes, images<br/>(an Obsidian vault works)"]
    importFiles["Files the DM imports<br/>map images, .dd2vtt,<br/>5etools, Open5e, Improved Initiative,<br/>More Purple More Better sheets (PDF)"]
  end

  open5e["Open5e web API"]

  dm -->|works in| dmView
  dm -->|picks Table Display and settings| dmView
  dmView <-->|commands, models, status| app
  dmView --> dmDisplay
  app <-->|models, ready, image bytes| tableViewWindow
  tableViewWindow --> tableDisplay
  players -->|watch only, never interact| tableViewWindow
  players -->|move physical minis on the Map| tableDisplay

  app <-->|read and write| projectFiles
  app <-->|read and write| settings
  app <-->|"read Library, store images,<br/>take in a Project's Custom Conditions,<br/>Stat Blocks and Lair Actions"| libraryFolder
  app <-->|"list, read, write, move, delete (to .trash) Notes;<br/>watch the open Notes and Story Boards;<br/>Open in Obsidian (obsidian://)"| notesFolder
  importFiles -->|"import Maps, Map Pieces,<br/>Library entries or Character Sheets"| app
  app <-->|"HTTPS when downloading an Open5e<br/>document's creatures or spells"| open5e
```

- A Project saves to one self-contained `.dndsplit` file (ADR-0005) holding one or more Maps and the parts they
  share, such as Combat and the PCs (ADR-0029). Autosave is debounced by 800 ms; an unsaved
  Project autosaves to `userData/unsaved/` so it never overwrites another Project.
- The Library lives outside any Project: `library.json` (Stat Blocks, Spells, Feature Templates, Custom Conditions, Lair Actions)
  plus `images/`. A Project file carries its own copies of the Stat Blocks, Token Images and Custom Conditions its
  Tokens and Combatants use (ADR-0011, ADR-0012, ADR-0025).

### Process components

Which modules live in the main process, preload, the two renderers and shared/core, and which side owns what. Arrows
point at the module used.

```mermaid
flowchart TB
  subgraph main["Main process (Node, src/main)"]
    mainIndex["index.ts<br/>app lifecycle, the DM View's window, IPC handlers,<br/>broadcast, autosave wiring"]
    tableViewPart["tableViewWindow.ts<br/>TableViewWindow: the life of the Table View window:<br/>shown or Hidden, on which display, opening and closing it"]
    pagePart["page.ts<br/>loads a window's page,<br/>and how closed off it is"]
    projectStore["projectStore.ts<br/>Autosaver, settings, atomic file writes"]
    libraryStore["libraryStore.ts<br/>Library files, image prep,<br/>file and Open5e imports, Custom Conditions,<br/>a Project's Stat Blocks on open"]
    notesStore["notesStore.ts<br/>Notes folder files, link and .canvas rewrites on move,<br/>delete to .trash, watch the open files"]
    sheetFiles["characterSheetFiles.ts<br/>A Character Sheet's PDF on disk: import,<br/>changed since the import, which stored paths to follow"]
    sheetReader["characterSheetReader.ts<br/>Reads an MPMB sheet's PDF into a Character Sheet,<br/>with characterSheetSpells.ts, characterSheetTooltips.ts<br/>and pdfFields.ts"]
    sheetSpellAsking["sheetSpellAsking.ts<br/>What to ask about the spells of each sheet imported,<br/>one import at a time"]
    notionImport["notionImport/<br/>Notion import: read the export's zip,<br/>plan the Notes and files, match them to the DM's,<br/>convert each page, compare, write"]
    displayParts["displays.ts, identify.ts<br/>Table Display choice, physical resolution"]
    trayParts["tray.ts, appIcon.ts<br/>Tray icon and its menu,<br/>the logo on windows and tray"]
    updatesPart["updates.ts<br/>Updates: wraps electron-updater,<br/>loaded for the check after the start, Restart now"]
    heldOpen["heldOpen.ts<br/>Keeps the DM View open while it has<br/>something unsaved on a Story Board"]
  end

  subgraph preload["Preload (sandboxed, contextIsolation)"]
    bridge["index.ts<br/>contextBridge exposes window.dndSplitter"]
  end

  subgraph shared["Shared contract (src/shared)"]
    api["api.ts<br/>DndSplitterApi, IPC channels,<br/>request/response DTOs"]
    sharedParts["panelWidths, floatRect, theme, displayNames"]
  end

  rendererApi["renderer/src/api.ts<br/>window.dndSplitter"]

  subgraph dm["DM renderer (src/renderer/src/dm)"]
    dmMain["main.tsx to App<br/>keyboard, dialogs, Dock, the Settings and File pop-ups under it"]
    dmHotbar["Hotbar, hotbarPlace<br/>Undo, Redo and the tools; above them the tool's options<br/>or the selected Effect Marker's Map box"]
    dmArrangement["panelArrangement<br/>what is open where: under the Dock,<br/>Combat Tracker, their widths, none over another"]
    dmMap["MapView + tools<br/>Pixi scene over the whole window, pointer input, previews, Paths"]
    dmFreeArea["freeArea<br/>what the fixed panels leave uncovered of the Map,<br/>what a new Item window opens clear of, and boxes as drawn"]
    dmPins["NotePins<br/>Note Pins in HTML over the DM Map"]
    dmHandouts["HandoutOutline, handoutContent<br/>Handout outlines; reads shown Notes"]
    dmWindows["ItemWindows, itemWindowList, freeSpot<br/>Item windows over the DM Map: a Note, a Library item, a Character Sheet or a Story Board;<br/>one Reading window, and those kept open (#394)<br/>WindowFrame: the frame of each, with its title bar and Esc<br/>LibraryWindow: a Library item's card, or its editor in EditorForm (#398)<br/>useLibrary: the Library as last read, for the Vault and those windows<br/>Vault, vaultSections: the Vault window in the same stack (#396)<br/>NotesSection, useNotesUndo, noteFiles: its tree of the Notes folder, with counts (#407) and Undo (#399)<br/>FloatingBox, floatingRoom: their frame, and where it may lie<br/>savedWindows, useSavedWindows: saved in the Project and back when it opens (#401)<br/>StatBlockDrop: a Stat Block's row dropped on the Map"]
    dmPanels["On this Map, selected Areas, Combat column<br/>(Combat Tracker or Turn bar, Turn box and Details in tabs), Send box"]
    dmBoard["storyBoard/<br/>StoryBoardWindow: a Story Board's Item window (#524), its files (boardFiles) and what it says of a damaged or missing one<br/>BoardChanges: the one way a change enters the file, and its Undo (#525)<br/>CardTyping: what the DM types in a card, until it is saved (#526)<br/>boardTools, BoardMenu, CardMenu: the tool column and the right-click menus (#527)<br/>Board, boardNodes, Card, CardText, Line, Frame: drawn and arranged with React Flow, loaded when the first board opens"]
    dmNotes["Parts of a Note's window: NoteView editor with FormatBar, noteTables (table cells),<br/>noteEmbeds (Embed widgets, Link previews), noteCompletion ([[, [[@ and / lists),<br/>libraryCard (Library reference cards, from StatBlockView and SpellCard)"]
  end

  subgraph player["Player renderer (src/renderer/src/player)"]
    playerMain["main.ts<br/>the scene: draws a model"]
    playerIncoming["incoming.ts<br/>what main sends: shows a model once its Map's images are here,<br/>has the window appear, loads the open Map's images ahead"]
    playerStrip["strip.ts, stripLook.ts, cardFlashes.ts<br/>Turn Order Strip"]
    playerMotion["transition.ts<br/>easing the Table View rectangle, marker fades, Token glides,<br/>and what goes on live while a Sent Map loads"]
    playerHandouts["handouts.ts<br/>Handout cards in HTML over the Map"]
  end

  subgraph render["Render layers (src/renderer/src/render)"]
    layers["Map Pieces and their images, Tokens, Fog,<br/>Effect Markers and their Marker Textures,<br/>Grid, Condition Icons, Wounds, Pings, the Ruler, Concentration ring,<br/>Handout card and HTML sanitizer"]
  end

  subgraph core["Core domain (pure TypeScript, no Electron)"]
    session["session/<br/>Session: commands to models,<br/>undo/redo, Send, Revert, save/load;<br/>combat, markers, tokens, areas,<br/>handouts handle their own Commands;<br/>combatViews builds the Combat views"]
    types["types.ts<br/>Command, DmViewModel,<br/>TableViewWindowModel"]
    domain["library, converters, combat, concentration,<br/>conditions, movement, grid, mapPieces, effectMarkers,<br/>ping, ruler, tableScale, tokens, turnBox, turnFolds, turnOrderStrip,<br/>noteLinks, linkSafeName, noteEmbeds, noteTables, notePins, libraryRefs, storyBoard,<br/>characterSheet, combatOptions, sheetSpellMatch, sheetSpellArea, sheetSpellIntake,<br/>sheetTracking, pcSpells, spellAnswers,<br/>spells, spellWording, spellFill, spellImport"]
  end

  dmMain --> dmMap
  dmMain --> dmArrangement
  dmArrangement --> dmHotbar
  dmWindows --> dmFreeArea
  dmMap --> dmFreeArea
  dmPins --> dmFreeArea
  dmWindows -- "the margin" --> dmHotbar
  dmFreeArea -- "the margin" --> dmHotbar
  dmFreeArea -- "their room (floatingRoom)" --> dmWindows
  dmMain --> dmPins
  dmPins --> dmMap
  dmPins --> dmHandouts
  dmMain --> dmWindows
  dmWindows --> dmNotes
  dmWindows --> dmBoard
  dmBoard -- "a card's text, drawn and cleaned as an Embed" --> dmNotes
  dmBoard --> domain
  dmWindows --> dmMap
  dmWindows --> sharedParts
  dmWindows -- "Library item cards and editors, the Character Sheet" --> dmPanels
  dmMain --> dmHotbar
  dmMain --> dmPanels
  dmMain --> rendererApi
  dmMap --> layers
  playerMain --> layers
  playerMain --> playerStrip
  playerMain --> playerMotion
  playerMain --> playerIncoming
  playerIncoming --> playerMotion
  playerIncoming --> layers
  playerIncoming --> rendererApi
  playerMain --> rendererApi
  playerMain --> sharedParts
  playerStrip --> layers
  layers --> rendererApi
  layers --> sharedParts

  rendererApi --> bridge
  bridge --> api
  api --> types
  api --> sharedParts

  mainIndex --> session
  mainIndex --> projectStore
  mainIndex --> libraryStore
  mainIndex --> notesStore
  mainIndex --> notionImport
  mainIndex --> displayParts
  mainIndex --> tableViewPart
  mainIndex --> pagePart
  tableViewPart --> pagePart
  tableViewPart --> api
  tableViewPart --> types
  tableViewPart --> displayParts
  tableViewPart --> trayParts
  mainIndex --> trayParts
  mainIndex --> updatesPart
  mainIndex --> heldOpen
  mainIndex --> api
  mainIndex --> sharedParts
  session --> types
  session --> domain
  projectStore --> sharedParts
  libraryStore --> domain
  libraryStore --> api
  notesStore --> domain
  notesStore --> api
  notesStore --> projectStore
  mainIndex --> sheetFiles
  sheetFiles --> sheetReader
  sheetFiles --> domain
  sheetReader --> domain
  mainIndex --> sheetSpellAsking
  sheetSpellAsking --> domain
  sheetSpellAsking --> libraryStore
  sheetSpellAsking --> session
  sheetSpellAsking --> api
  notionImport --> notesStore
  notionImport --> domain
  notionImport --> api
  displayParts --> domain

  dmArrangement --> sharedParts
  dmMain --> types
  dmMain --> api
  dmMap --> domain
  dmPanels --> domain
  dmPanels --> layers
  dmNotes --> domain
  dmNotes --> dmPanels
  playerMain --> types
  layers --> domain
  playerStrip --> domain
```

- **Main process is the source of truth.** `src/main/index.ts` owns one `Session` (`src/core/session/`), the
  windows, settings, autosave, Library and display handling.
- **Renderers are clients.** The DM and Player renderers reach the main process only through `window.dndSplitter`,
  the `DndSplitterApi` exposed by `src/preload/index.ts` and typed in `src/shared/api.ts`. The renderers also import
  `shared/api.ts` for its types, never for runtime calls.
- **Preload** is a thin bridge: each `DndSplitterApi` method maps to one `ipcRenderer.invoke`, `send` or `on`, using
  the channel names in `shared/api.ts`. The one property, `initialAppearance`, is a `sendSync` read once at load so
  the Theme is there before the first paint, on both screens. No domain logic.
- **Core** is pure TypeScript shared by main and the renderers, with no IO: images arrive as bytes on commands, and
  persistence is bytes in and out of `projectFile.ts`.

### IPC and model flow

The command and model channels. Channels come from `shared/api.ts`; `main/index.ts` owns the handlers and
`broadcast()`.

```mermaid
flowchart LR
  subgraph dmRenderer["DM renderer"]
    ui["App, MapView, panels, dialogs"]
    dmApi["window.dndSplitter"]
  end

  subgraph preload["Preload bridge"]
    invoke["ipcRenderer.invoke / send"]
    receive["ipcRenderer.on"]
  end

  subgraph main["Main process"]
    handlers["ipcMain.handle / ipcMain.on"]
    dispatcher["Session.dispatch(command)"]
    changed["changed()"]
    autosaver["Autosaver.schedule()"]
    broadcast["broadcast()"]
    models["dmModel(), playerModel(), openMapImages(), status()"]
  end

  subgraph state["Session state"]
    prep["Live DM state<br/>prep (every Map), open Map,<br/>each Map's reveal, Clearings and Table View rectangle, display"]
    sent["Each Map's last Send, and the shown Map<br/>(null until first Send = player black)"]
  end

  subgraph playerRenderer["Player renderer"]
    playerUi["Pixi scene, Turn Order Strip"]
  end

  files[("Project file / recovery file")]

  ui --> dmApi --> invoke --> handlers
  playerUi -->|mapImage, tokenImage, conditionIcon, markerTexture, handoutImage, ready| invoke
  handlers -->|"dm:dispatch<br/>(send refused while the Table View window is Hidden,<br/>MAIN_ONLY_COMMANDS always)"| dispatcher
  handlers -->|"dm:show-and-send (#518)<br/>send, then show the Table View window;<br/>a send that fails shows none"| dispatcher
  dispatcher --> prep
  dispatcher -->|send| sent
  dispatcher -->|"every other command"| changed
  dispatcher -->|"showInProgressEffectMarker,<br/>setRuler while dragging"| playerOnly["sendPlayerModel() only<br/>no autosave, no DM model"]
  dispatcher -->|"provideMapPixels, ping, setRuler, clearRuler<br/>no autosave"| broadcast
  playerOnly --> receive
  changed --> autosaver --> files
  changed --> broadcast
  broadcast --> models
  models -->|"model:dm, with the status (onDmModel, onStatus)"| receive
  models -->|"model:player (onPlayerModel, null = black), with its number"| receive
  models -->|"map:load-ahead (onLoadAhead), Table View window only, before each model:player but those of a drag:<br/>which images the open Map has, and nothing else of it (#517)"| receive
  models -->|"app:status (onStatus)"| receive
  handlers -->|"app:theme (onTheme), Table View window only:<br/>before its first model and at every change"| receive
  receive --> ui
  receive --> playerUi
  invoke -->|"app:ready"| handlers
  invoke -->|"app:map-drawn, from the DM View: its first frame with every<br/>Map Piece of the open Map (#510); only npm run measure:start uses it"| handlers
  invoke -->|"model:player-drawn, from the Table View window: it has drawn the model<br/>with this number (#514); the window appears with the last one"| handlers
  handlers -->|"on ready: broadcast"| broadcast

  handlers -->|"map:image, token:image, condition:icon, marker:texture, handout:image"| bytes["Session.mapImageBytes()<br/>Session.tokenImageBytes()<br/>Session.conditionIconBytes()<br/>Session.markerTextureBytes()<br/>Session.handoutImageBytes()<br/>BytesResponse"]
  bytes --> ui
  bytes --> playerUi

  note["Library calls (library:*) are request/response invoke channels<br/>answered from LibraryStore, outside the Session.<br/>Every Library edit goes through one channel, library:edit,<br/>as a LibraryCommand that editLibrary() has LibraryStore make.<br/>importOpen5eDocument takes the content: creatures or spells.<br/>library:edit setConditionIcon also sets the icon on the Session and broadcasts;<br/>setMarkerTexture, chooseKeptUpload, createSpell and updateSpell do so with the Marker Texture.<br/>library:edit deleteCustomCondition and deleteSpell have the Session keep the icon or Marker Texture<br/>for what is already placed. library:choose-folder gives the Session the new Library's icons and Marker Textures.<br/>Open5e progress, import-files-picked and library:intake<br/>(what opening a Project added, ADR-0036) are main-to-renderer events.<br/>library:resolve-clashes sends only choices; LibraryStore holds the clashes."]
  note -.-> handlers

  sheetNote["Character Sheets (#277): sheet:import (a PC id, or null for a new PC) asks for the PDF in main's dialog;<br/>sheet:reimport reads the PDF the PC's stored sheet names, or asks when it is not there;<br/>both read it in main, then dispatch importCharacterSheet and changed().<br/>sheet:changed compares the PDF's modified time with the import, when the PC's Details open.<br/>No window ever gives main a path, so importCharacterSheet is refused over dm:dispatch.<br/>A stored path may come from someone else's Project: only a local .pdf is followed;<br/>for any other, sheet:changed answers not-followed and the Details tell the DM.<br/>sheet:spells (main to DM View) holds what an import asks about its spells, or null when that is over;<br/>sheet:answer-spells sends back only choices, by question id (#488, ADR-0041)."]
  sheetNote -.-> handlers
  themeNote["Appearance (dm:appearance sync at preload, dm:set-appearance,<br/>dm:export-theme, dm:import-theme) is a device setting<br/>saved in settings.json, outside the Session; it comes back in app:status for the DM View. The Table View window gets the chosen Theme<br/>on its own channel, app:theme (#422, ADR-0037), apart from model:player and Send: never saved in the Project,<br/>an Unsent Change or an Undo step."]
  themeNote -.-> handlers
  animationsNote["Animations (#285): dm:set-animations is a device setting in settings.json,<br/>outside the Session. It comes back in app:status for the DM View, and goes with<br/>every model:player as its second value, so the Table View window follows without Send."]
  animationsNote -.-> handlers
  updateNote["Updates (#281): dm:set-check-for-updates (a device setting in settings.json),<br/>dm:check-for-updates and dm:restart-to-install go to Updates, which wraps electron-updater<br/>and GitHub Releases; a downloaded version comes back in app:status as updateReady."]
  updateNote -.-> handlers
  quitNote["Quitting (#525): dm:unsaved tells main when the DM View has something on a Story Board that is not saved, and when it no longer has.<br/>While it has, main holds the DM View's closing itself (HeldOpen), brings that to the front and sends app:ask-to-leave:<br/>the DM View answers at once with dm:unsaved, saves or asks the DM, and closes its window when the DM leaves.<br/>One that has not answered by the next try, or has crashed, closes."]
  quitNote -.-> handlers
  openFolderNote["Open folder (#405): dm:open-folder takes only the word library or notes, never a path.<br/>Main looks up where that folder is (settings.json, or the Session for the Notes folder), refuses what is not a folder,<br/>and shows it in the system’s file browser."]
  openFolderNote -.-> handlers
  arrangeNote["Window arrangement (#401): dm:arrange-windows saves the Vault window and the Item windows at every change,<br/>and where each Story Board was left, open or closed (#530).<br/>Main dispatches arrangeWindows and autosaves, and sends only app:status: the DM View has them already.<br/>Every model:dm has as its second value which of the opened Projects it is of; dm:arrange-windows gives that back,<br/>and main drops it when another Project was opened since. The DM View reads the arrangement<br/>from the first model of each Project."]
  arrangeNote -.-> handlers
  notesNote["Notes (#272): notes:choose-folder, notes:list, notes:read, notes:read-file, notes:write (a Story Board's with the text it was made in: answered with what the file holds by now when that is another, #525),<br/>notes:create-note, notes:create-folder, notes:add-file, notes:pick-files, notes:import-notion, notes:resolve-notion-import, notes:open-file, notes:move, notes:trash, notes:watch (every Note open in an Item window, every file a shown Handout read, and each open Story Board with the files it shows: one list, which watchedFiles.ts puts together),<br/>notes:is-obsidian-vault, notes:open-in-obsidian and notes:open-web-page are invoke channels<br/>answered from NotesStore on the Project's Notes folder, outside the Session; paths outside it are refused.<br/>notes:choose-folder sets the folder on the Session (setNotesFolder) and as the last one in settings.json.<br/>notes:trash moves the item into the folder's .trash and answers its path there; notes:move back undoes it.<br/>notes:changed is a main-to-renderer event with a watched file's new text, or null when it was deleted, which only a Story Board heeds.<br/>notes:list-changed is a main-to-renderer event after notes:create-note, add-file, pick-files, import-notion, resolve-notion-import, move or trash succeed, so the Map's pins list the folder again.<br/>app:command (#313) forwards the DM window's browser-backward/forward app-command (Windows mouse buttons) to the Item window under the pointer.<br/>notes:open-in-obsidian builds the obsidian://open link itself and hands it to shell.openExternal.<br/>notes:add-file (#326) saves the bytes of a file dropped or pasted in the renderer under a free name, never overwriting;<br/>notes:pick-files (#331) shows the computer's file dialog in main and copies the picked files the same way (paths never come from the renderer);<br/>notes:import-notion (#289) shows the file dialog in main for a Notion export's zip, copies its pages, images and attachments into a folder of the Notes folder (or updates the Notes there) and answers the summary, or null on Cancel;<br/>when Notes changed on both sides it writes nothing and answers their list: main keeps the import, and notes:resolve-notion-import finishes it with the DM's choices or drops it;<br/>notes:notion-progress (#372) is a main-to-renderer event with how far that import is, from 0 to 1;<br/>notes:open-file hands a file inside the Notes folder to shell.openPath;<br/>notes:open-web-page (#524) hands the address on a Story Board's web page card to shell.openExternal, and refuses all but http and https, as another app may have written it."]
  notesNote -.-> handlers
```

Each kind of command takes its own path:

| Command kind | Examples | Table View window | Autosave / Undo |
| --- | --- | --- | --- |
| Prep edit | Map Pieces, Areas, Clearings (`addClearingStroke`, `fogEverything`), the Fog Edge (`setFogEdge`), Tokens, Token Paths, the Table View rectangle, grid overlay, Move to Map (`moveTokenToMap`) | Unchanged until `send` | Autosaved; most prep edits are undoable (Reveal State is not). |
| Map tabs | `addMap`, `renameMap`, `reorderMaps`, `removeMap`, `openMap` | Unchanged; a deleted shown Map stays up, with its Effect Markers, until `send` | Autosaved; undoable except `openMap`, which is no edit and never an Unsent Change. |
| Send | `send` | Publishes the open Map's snapshot and makes it the shown Map; black ends | Autosaved; not an Undo step. |
| Live Effect Marker | `showInProgressEffectMarker` | Player model only, at pointer rate | Neither saved nor undoable while dragging. |
| Committed Effect Marker | `addEffectMarker`, `updateEffectMarker`, `removeEffectMarker` | Immediate, through `broadcast`, for markers on the shown Map only | Autosaved and undoable. |
| Ping | `ping` | Immediate, through `broadcast`, where players could see a Token there | Neither saved nor undoable; it runs out after 2.5 s. |
| Ruler | `setRuler`, `clearRuler` | Immediate, over Fog too, while the open Map is the shown one, on the Squares of the Sent Calibration; the player model only while `dragging`, else through `broadcast` | Neither saved nor undoable; gone when another Map opens, or when a new Calibration snaps both ends to one point. |
| Combat tracker | `nextTurn`, `changeHp`, `addCondition`, Concentrating, Friendly, Groups | Immediate, through the live Turn Order Strip | Autosaved and undoable. |
| Display / Table Scale | `setDisplay`, resolution override, Table Display choice | Immediate | Settings and/or Project, not Unsent Changes. |
| Handout | `showHandout`, `hideHandout` (a Note Pin's card, its width); `setHandoutContent` (what it shows now) | Unchanged until `send`, like prep; its images fetched by `handout:image` | Show and Hide autosaved and undoable; `setHandoutContent` neither. |
| Theme | `setAppearance` (not a command: `dm:set-appearance`) | Immediate, through `app:theme` | In settings.json, never the Project; not undoable. |
| Notes folder | `setNotesFolder` | Unchanged | Autosaved in the Project; not undoable. |
| Window arrangement | `arrangeWindows` (main's own, from `dm:arrange-windows`) | Never sent to it | Autosaved in the Project; not undoable, never an Unsent Change, and Revert leaves it. |
| Revert | `revert` | DM View matches the last Send again | One Undo step; Effect Markers and Combat stay as they are. |

A Handout (#319) is read on the DM View: `HandoutOutline` reads each shown pin's Note or image through `notes:read` and `notes:read-file` when the shown pins change, when `notes:changed` reports a file it read (the Note, its embedded
Notes and images, all watched through `notes:watch`) and when the Notes list changes (`NotePins` lists it again on `notes:list-changed`, so a Note made in the app since counts,
and on coming back to the window, for files deleted in another app); it renders the Note with its Embeds, cuts it down to plain formatting and hands the
Session the HTML and image bytes, never paths (`setHandoutContent`); a change since the last Send is an Unsent Change.
Send copies it into the Map's last Send, saved with the Project; the Table View window cuts the HTML down again.
A Story Board never goes to players (#531): the Session refuses to show its pin, drops the mark from a Project file that has one, and the DM View leaves links to boards out of a shown Note's HTML.

`provideMapPixels`, `ping`, `setRuler`, `clearRuler` and `setHandoutContent` broadcast models without scheduling an autosave, because none is Project data. With
`provideMapPixels` the DM View hands the Session a small copy of a Map Piece image, shrunk from the one the Map is drawn with, so it
can sample the Backdrop colour.

The four pushes:

| Model | Built from | Sent to |
| --- | --- | --- |
| `DmViewModel` | The Map tabs, the open Map's live prep, Reveal State and Table View rectangle, display, Combat across every Map, Backdrop, Undo availability, the Window arrangement and an `unsent` diff against the open Map's last Send. | DM View via `model:dm`. |
| `TableViewWindowModel` | The shown Map's last Send, plus the shown Map's live Effect Markers and the Marker Textures the DM chose, live Combat (Turn Order Strip and Conditions of Tokens players see), the running Pings players see, the Ruler and the live display; the Handouts come with the last Send; `null` means black. | Table View window via `model:player`. |
| `MapPieceImage[]` | The ids and file types of the open Map's images, and nothing else of it (`Session.openMapImages()`, #517). | Table View window via `map:load-ahead`, before each `model:player` but those of a drag. |
| `AppStatus` | Project path/dirty/error, displays and Table Display choice, detected/overridden resolution, diagonal unit, panel widths, Appearance, Animations, Check for updates and a downloaded update waiting to install. | DM View with each `model:dm`, and via `app:status` when only the status changed. |

### Send vs live

The central rule: the Table View window follows the last Send (ADR-0006), except Effect Markers (ADR-0008), Combat
(ADR-0013), Pings, the Ruler (#346), the Animations switch (#285), the Marker Textures the DM chose (#286, #451) and the physical display settings, which are live. Players see one Map, the shown Map: the one last
Sent. The DM edits the open Map, which may be another (ADR-0029); then players see no Pings and no Ruler.

```mermaid
sequenceDiagram
  participant DM as DM View
  participant Preload
  participant Main as Main process
  participant Session
  participant Player as Table View window

  Note over DM,Player: Prep edit (Map Piece, Area, Token move or Path, Table View rectangle, grid overlay, ...)
  DM->>Preload: dispatch(command)
  Preload->>Main: IPC dm:dispatch
  Main->>Session: dispatch(command)
  Session-->>Main: CommandResult, updated state
  Main->>Main: changed(): autosave.schedule() and broadcast()
  Main-->>DM: model:dm (live DM state, Unsent Changes), with the status (dirty)
  Main-->>Player: map:load-ahead (which images the open Map has) and model:player
  Player->>Player: load those images ahead, without showing them (#517)
  Note over Player: The model is built from the shown Map's last Send, so Map,<br/>Areas, Clearings, Fog Edge, Tokens and the Table View rectangle do not change.<br/>Its Effect Markers and Combat stay live.

  Note over DM,Player: Send
  DM->>Preload: dispatch({ type: 'send' })
  Preload->>Main: IPC dm:dispatch
  Main->>Main: refuse while the Table View window is Hidden
  Main->>Session: dispatch(send)
  Session->>Session: the open Map's sent = snapshotForSend(),<br/>it becomes the shown Map, then drop the Tokens' Paths,<br/>in undo and redo too
  Main->>Main: changed(): autosave.schedule() and broadcast()
  Main-->>Player: model:player (the new Sent state, with the Path of each Token<br/>clear of Fog somewhere along it)
  Main-->>DM: model:dm (Unsent Changes cleared), with the status
  Note over Player: The first Send ends the black screen of a window shown from Settings.<br/>On the same Map, the Table View rectangle eases to its<br/>Sent position and a Token with a Path glides along it,<br/>under any Fog on the way (ADR-0026), other Tokens<br/>jump. Another Map, or a new Map Piece, waits until its images<br/>are loaded (5 s at most), which they mostly are as the open Map<br/>is loaded ahead (#517); then all of the Send shows in one frame.<br/>Until then the old picture stays, and Combat on it goes on live (#516).

  Note over DM,Player: Show and Send (#518): in the Send box while nothing was Sent and the Table View window is Hidden
  DM->>Preload: showAndSend()
  Preload->>Main: IPC dm:show-and-send
  Main->>Session: dispatch(send)
  Main->>Main: autosave.schedule(), then TableViewWindow.show() (see Displays), which broadcasts once for both
  Main-->>DM: model:dm (Unsent Changes cleared), with the status (shown)
  Note over Player: Its page asks for the model once it is ready,<br/>so the window appears with this Map and never black.
  Note over DM,Main: A send that fails opens no window, and the DM View shows the error.

  Note over DM,Player: Live Effect Marker drag and commit (ADR-0008)
  DM->>Preload: dispatch({ type: 'showInProgressEffectMarker', ... })
  Preload->>Main: IPC dm:dispatch
  Main->>Session: dispatch(...)
  Main-->>Player: model:player only
  Note over Main: No autosave and no DM model:<br/>the DM View draws the drag itself.<br/>Both draw a new marker as its placer.<br/>A drag on a Map that is not shown never reaches players.
  DM->>Preload: dispatch(addEffectMarker / updateEffectMarker / removeEffectMarker)
  Main->>Session: apply and record undo history
  Main->>Main: changed(): autosave.schedule() and broadcast()
  Main-->>Player: model:player with the committed marker
  Main-->>DM: model:dm with the status

  Note over DM,Player: Combat tracker change (ADR-0013)
  DM->>Preload: dispatch(nextTurn, changeHp, addCondition, ...)
  Preload->>Main: IPC dm:dispatch
  Main->>Session: dispatch(command)
  Main->>Main: changed(): autosave.schedule() and broadcast()
  Main-->>DM: model:dm (Combat Tracker and Turn box)
  Main-->>Player: model:player with the live Turn Order Strip:<br/>active turn, health, Conditions, Concentrating, sides
  Note over Player: Moving, hiding or deleting a Token<br/>still waits for Send (ADR-0010).

  Note over DM,Player: Ping
  DM->>Preload: dispatch({ type: 'ping', target })
  Preload->>Main: IPC dm:dispatch
  Main->>Session: dispatch(ping)
  Main->>Main: broadcast() only, no autosave
  Main-->>DM: model:dm with every Ping on the open Map (seenByPlayers or not)
  Main-->>Player: model:player with the Pings players see:<br/>only while the open Map is the shown one
  Note over DM,Player: Each screen draws it until 2.5 s after startedAt.

  Note over DM,Player: Ruler
  DM->>Preload: dispatch({ type: 'setRuler', mapId, ruler, dragging })
  Main->>Session: dispatch(setRuler): snap both ends to half Squares
  Main-->>Player: model:player only, one update at a time
  DM->>Preload: dispatch(setRuler) on release, or clearRuler
  Main->>Main: broadcast() only, no autosave
  Main-->>DM: model:dm with the Ruler
  Main-->>Player: model:player with the Ruler, while the open Map is the shown one

  Note over DM,Player: Revert
  DM->>Preload: dispatch({ type: 'revert' })
  Main->>Session: restore the open Map's last Sent prep and live view state, drop unsent Paths
  Session->>Session: one Undo step. Effect Markers and Combat are left as they are
  Main->>Main: changed(): autosave.schedule() and broadcast()
  Main-->>DM: model:dm (matches the last Send again)
  Main-->>Player: model:player (unchanged Sent state)
```

- `TableViewWindowModel` is built from the `sent` snapshot, not from the live DM state. Before the first Send it is
  `null`, and a Table View window shown from Settings stays black; Show and Send opens it with the Map. Opening another Project blackens it
  again until the next Send.
- `playerModel()` overlays the shown Map's current Effect Markers and the current Combat on its Sent Map, Areas,
  Tokens and Table View rectangle. Combat reaches players only for Tokens they see, so a Condition never gives away a
  hidden Token. Effect Markers on other Maps never reach players. Deleting the shown Map leaves it up, with the Effect
  Markers it had then, until the next Send.
- Send sends the open Map. When players see another Map, "Send switches players to Cave." stands above the Send box in amber,
  and that switch counts as one Unsent Change.
- Diagonal, resolution and Turn Order Strip edge come from the current `display`, so Table Scale changes take effect
  at once. The Table View rectangle position and Table Zoom still wait for Send.
- The Table View window draws, bottom to top: Backdrop, Map Pieces, Grid, Tokens, Fog, Effect Markers, then the parts of
  Tokens clear of Fog, so the Fog hides Tokens and a Token players see sits above a marker. The Turn Order Strip is
  HTML over the canvas.

### Lifecycle

Startup, opening or importing a Project, autosave, Save As and quit.

```mermaid
sequenceDiagram
  participant Main as Main process
  participant Settings as settings.json
  participant Store as Project file / recovery file
  participant Library as LibraryStore
  participant Session
  participant DM as DM View
  participant Player as Table View window

  Note over Main,Player: Startup
  Main->>Main: app.whenReady()
  Main->>Settings: readSettings()
  Main->>Store: readFileIfExists(lastProjectPath)
  Store-->>Main: bytes or nothing
  Main->>Session: Session.load(bytes) when present
  Main->>Library: takeInProject(session.libraryItems()) when a file was reopened (ADR-0025, ADR-0036): adds the Custom Conditions, Stat Blocks and lair actions the Library lacks in one write, holds clashes
  Main->>Main: register IPC, create DM window, openTray(), tableViewWindow.place()
  Note over Player: The Table View window starts Hidden.<br/>Nothing is shown until the DM opens it (see Displays).
  DM->>Main: app:ready as soon as the page is there, while Pixi still starts, so the Map's images load meanwhile (#513)
  Main-->>DM: broadcast(): model:dm with the status
  Main-->>DM: library:intake when the open added items or found clashes
  DM->>Main: app:map-drawn after the first frame with every Map Piece of the open Map
  Main-->>Player: model:player only when the window exists
  Main->>Main: 3 s after the DM View's page is there: updates.start(), which loads electron-updater in a packaged app, unless updates are Manual

  Note over Main,Player: Open another Project (ADR-0006)
  DM->>Main: invoke openProject()
  Main->>Main: showOpenDialog(.dndsplit)
  Main->>Session: Session.load(bytes)
  Main->>Library: takeInProject(session.libraryItems()) (ADR-0025, ADR-0036), one write
  Main-->>DM: library:intake: "Added N Stat Blocks…", and clashes (with ids and images) for Resolve duplicates
  Main->>Session: dispatch(blackOutTableViewWindow)
  Main->>Main: replaceSession(): flush autosave, set filePath, sync display, saveNow, broadcast
  Main-->>DM: model:dm with the status
  DM->>Main: invoke library:resolve-clashes(choices by clash id, ids it no longer holds are ignored), answered with the Library
  Main-->>Player: model:player = null (black) until the next Send

  Note over Main,Player: Import a Character Sheet, and its spells (#277, #488, ADR-0041)
  DM->>Main: invoke sheet:import or sheet:reimport
  Main->>Main: read the PDF: the sheet, and beside it the full text of its spells
  Main->>Session: dispatch(importCharacterSheet), then changed()
  Main->>Library: sheetSpellQuestions(sheet, texts, what the DM answered before)
  Main-->>DM: sheet:spells: what to add or fill in, and what differs (not sent when there is nothing to ask, or while an earlier import is still asked about)
  DM->>Main: invoke sheet:answer-spells(question, choices by id), after the last of the two windows (closing one sends no choice for it)
  Main->>Library: settleSheetSpells(): one write, without what the Library says otherwise since it was asked
  Main->>Session: dispatch(rememberSpellAnswers), then changed()
  Main-->>DM: sheet:spells: what is left to ask, the next import, or null
  Note over Main: Each change of the Project (broadcast) also closes a question whose PC or import is gone.

  Note over Main,Player: New Project (#283)
  DM->>Main: invoke newProject() (asks first in the app's dialog when never saved to a file and not empty: New Project, Save as… then new, or Cancel)
  Main->>Session: session.emptyProject() keeps the Table Display settings
  Main->>Main: replaceSession(next, null): flush autosave, then save to userData/unsaved
  Main-->>DM: model:dm (empty DM View), with the status
  Main-->>Player: model:player = null (black)

  Note over Main,Player: Open sample, from File or the guided tour (#282)
  DM->>Main: invoke openSample() (asks first like New Project)
  Main->>Session: session.emptyProject(), then dispatch the bundled Map (resources/sample-map.png), Grid, one Area, two Goblins, then clearHistory()
  Main->>Main: replaceSession(sample, null), the New Project path
  Main-->>DM: model:dm with the status
  Main-->>Player: model:player = null (black)
  DM->>Main: invoke markTourSeen() (dm:tour-seen) when the tour ends or is skipped
  Main->>Main: settings.tourSeen = true in settings.json, and app:status carries it

  Note over Main,Player: Import Map into a Project that has Maps (ADR-0029)
  DM->>Main: invoke importMap()
  Main->>Main: showOpenDialog(image or .dd2vtt) and read bytes
  Main->>Session: dispatch(addMap) into the existing Session
  Main->>Main: changed(): autosave.schedule() and broadcast()
  Main-->>DM: model:dm with the new Map open
  Main-->>Player: model:player unchanged until the next Send

  Note over Main,Player: Import Map before the first Map
  DM->>Main: invoke importMap()
  Main->>Main: showOpenDialog(image or .dd2vtt) and read bytes
  Main->>Session: session.emptyProject() (keeps the display settings), dispatch(importImageMap or importDd2vtt)
  Main->>Main: showSaveDialog
  Main->>Session: dispatch(arrangeWindows) with the Window arrangement of the empty Project, whose windows stay (#401)
  Main->>Main: replaceSession()
  Main-->>DM: model:dm with the status
  Main-->>Player: black until Send

  Note over Main,Store: Autosave on every changed() dispatch
  Main->>Main: autosaver.schedule() after 800 ms
  Main->>Store: saveNow(): Session.save(), atomic write
  Note over Main: With no Save As path, the target is<br/>userData/unsaved/<project>-<timestamp>.dndsplit.
  Main-->>DM: app:status (dirty clears, lastError on failure)

  Note over Main,Store: Save As and quit
  DM->>Main: invoke saveProjectAs()
  Main->>Main: showSaveDialog, cancel pending autosave, remember path
  Main->>Store: saveNow()
  Main->>Main: before-quit: close the DM View, as its X, the tray's Quit and Restart now do
  opt the DM View told dm:unsaved of a Story Board (#525)
    Main->>DM: app:ask-to-leave, the DM View held open and in front
    DM->>Main: dm:unsaved at once (else the next try closes it), save or ask, and close the window unless the DM wants to go back
  end
  Main->>Main: before-quit again, once it is closed: autosaver.flush()
```

On Linux a packaged build starts through `scripts/linux-launcher.sh`, which has the executable's name; Electron is
`dnd-splitter.bin` beside it (`scripts/after-pack.mjs`). On a native Wayland desktop the launcher adds the switch for XWayland
(ADR-0007), and then becomes Electron, in the same process. The app can't make that choice itself and start again:
`app.relaunch` starts a helper from inside the AppImage's mount, which goes away when the app closes, so the app never comes back (#501).
`npm start` (`scripts/start.mjs`), `npm run dev` (`scripts/run-electron-vite.mjs`) and the e2e tests make that choice with `scripts/electronDisplay.mjs`,
whose rule for the switches the launcher repeats in shell.

### Displays

Choosing, showing, hiding and escaping the Table View window, plus display hot-plug and Table Scale resolution
(ADR-0003, ADR-0006, ADR-0007).

```mermaid
sequenceDiagram
  participant DM as DM View / settings
  participant Main as Main process
  participant Windows as Electron windows
  participant Display as OS displays
  participant Session
  participant Player as Table View window

  Note over DM,Player: Choosing and opening the Table View window
  DM->>Main: invoke chooseTableDisplay(displayId or null)
  Main->>Main: save playerDisplayId in settings.json
  alt Table View window is shown
    Main->>Windows: make a new one on that display or Windowed, as below, and keep the old one until it appears (#515)
  else Table View window is hidden
    Main->>Main: remember display choice, syncDisplayResolution()
  end
  Main-->>DM: broadcast(): model:dm with the status

  DM->>Main: invoke showTableViewWindow(), or showAndSend(), which first Sends (#518)
  Main->>Main: TableViewWindow.show(): shown = true
  Main->>Display: choose the picked display, else Windowed
  Main->>Windows: make it, not on the screen yet: on the Table Display, or a normal window
  Main-->>Player: load player.html
  Main->>Session: syncDisplayResolution() when the physical display is known
  Main-->>DM: broadcast(): model:dm with the status

  Player->>Main: app:ready as soon as the page is there, while Pixi still starts
  Main-->>Player: app:theme (the Theme in use, before the model)
  Main-->>Player: map:load-ahead, and model:player (black until the first Send), numbered; again for what is Sent meanwhile
  Player->>Player: load the Map's images, then draw everything at once in its place, without waiting for a frame:<br/>an invisible window gets one a second
  Player->>Main: model:player-drawn with the number (at once for black)
  alt it is the last one sent
    Main->>Windows: have the page hand over what it drew, then the window appears (#514);<br/>after a switch under the old one, which closes once this one has drawn on the screen (#515)
    Main-->>Player: true: from now on changes ease, glide and fade,<br/>and the open Map's images are loaded ahead (#517)
  else a newer one is on its way
    Main-->>Player: false: the page tells again once that one is drawn
  end
  Note over Main,Windows: Without word from the page the window appears after 4.5 s<br/>with what there is: the Backdrop where an image did not come.

  Note over DM,Player: Hiding and fullscreen escape
  DM->>Main: invoke hideTableViewWindow()
  Main->>Windows: destroy the Table View window, also one that is not on the screen yet, and the old one after a switch
  Main->>Main: shown = false, needsDisplayPick = false
  Main-->>DM: broadcast(): model:dm with the status

  Note over Player: Escape on a Fullscreen Table View window
  Player->>Main: before-input-event Escape
  Main->>Windows: make a Windowed one, and keep this one until it appears
  Main-->>DM: broadcast(): model:dm with the status

  Note over Main,Display: Display hot-plug and resolution changes
  Display->>Main: display-added / display-removed / display-metrics-changed
  alt Table Display needs deciding or disappeared
    Main->>Main: TableViewWindow.place()
  else Windowed Table View window stays where the DM put it
    Main->>Session: syncDisplayResolution()
    Main-->>DM: broadcast()
  end

  Note over Session: Table Scale depends on the Table Display:<br/>typed resolution override, else detected resolution.<br/>These settings apply at once, not as Unsent Changes.
  Main->>Session: dispatch(setDisplay) when resolution changed
  Main->>Main: autosaver.schedule()
```

The Table Display is the saved display if still connected, else the only extra display, else the DM is asked once
they want the Table View window up, else Windowed. Resolution is the panel's real pixels (scaled bounds times
`scaleFactor`).

The Table View window is Hidden or shown, and while its page loads and draws it is shown, but not on the screen yet. `shown` in `tableViewWindow.ts` and the
DM View's Show and Hide are about what the DM chose, so they don't wait for the window. What the DM does counts at once, also before it is on the screen:
Hide means it never appears, and what is Sent is in its first picture.

Switching between Windowed, Fullscreen and Table Displays makes a new window, so for a moment there are two: the one players still see and the one that
loads (#515). Both get what is Sent and what goes live. Once its Map is drawn the new one is shown under the old one, as it is black until its first
frame is on the screen; then the old one closes, which is not Hidden. Of several switches
the last one counts, and one back to where the old window is keeps that window. The X of the old one hides the Table View, and so does Hide: neither stays.

### Assets

Map Piece and Token Images by id, Map pixels for the Backdrop colour, and Library Token Image preparation. Images
never travel inside the models; the screens fetch bytes by id.

```mermaid
sequenceDiagram
  participant DM as DM View
  participant Player as Table View window
  participant Preload
  participant Main as Main process
  participant Session
  participant Library as LibraryStore
  participant Disk as Files / Open5e

  Note over DM,Session: Map Piece and Token Images of the open Project
  DM->>Preload: mapImage(imageId) or tokenImage(imageId)
  Preload->>Main: IPC map:image / token:image
  Main->>Session: mapImageBytes(imageId) / tokenImageBytes(imageId)
  Session-->>Main: bytes or null
  Main-->>DM: { ok: true, bytes } or { ok: false, error }
  Player->>Preload: same calls for ids in TableViewWindowModel, and mapImage for those in map:load-ahead
  Preload->>Main: IPC map:image / token:image
  Main->>Session: mapImageBytes / tokenImageBytes
  Main-->>Player: { ok: true, bytes } or error

  Note over DM,Session: Backdrop colour from Map Piece pixels
  Main-->>DM: model:dm.mapPixelsNeeded
  DM->>DM: shrink the decoded image the Map Piece is drawn with, after the first frame that has it
  DM->>Preload: dispatch({ type: 'provideMapPixels', imageId, pixels })
  Preload->>Main: IPC dm:dispatch
  Main->>Session: store pixels, resample and fill missing Backdrops
  Main->>Main: broadcast() without autosave
  Main-->>DM: model:dm
  Main-->>Player: model:player with the new backdropColour

  Note over DM,Library: Library Token Images are prepared on the DM View (ADR-0012)
  DM->>Preload: libraryImageSource(statBlockId)
  Preload->>Main: IPC library:image-source
  Main->>Library: imageSource(statBlockId)
  Library->>Disk: read file or net.fetch URL
  Disk-->>Library: original bytes
  Library-->>Main: original bytes
  Main-->>DM: { ok: true, bytes }
  DM->>DM: shrink to at most 512 px and encode WebP
  DM->>Preload: storeLibraryImage(statBlockId, webp)
  Preload->>Main: IPC library:store-image
  Main->>Library: storePreparedImage()
  Library->>Disk: write images/... and library.json
  Main-->>DM: { ok: true, library }
  DM->>Preload: libraryImage(statBlockId)
  Preload->>Main: IPC library:image
  Main->>Library: imageBytes(statBlockId)
  Main-->>DM: prepared WebP bytes

  Note over DM,Library: Condition Icon uploads (ADR-0032), prepared on the DM View like Token Images
  DM->>Preload: pickConditionIcon()
  Preload->>Main: IPC library:pick-condition-icon
  Main->>Disk: open dialog, read the PNG, WebP or JPEG (refused over 25 MB)
  Main-->>DM: { ok: true, bytes } (null when cancelled)
  DM->>DM: crop to a centred square, shrink to 128 px WebP
  DM->>Preload: library({ type: 'setConditionIcon', target, webp or null })
  Preload->>Main: IPC library:edit
  Main->>Library: apply() → setConditionIcon() writes condition-icons/<id>.webp and library.json
  Main->>Session: setConditionIcon(), then changed()
  Main-->>DM: model:dm, { ok: true, library }
  Main-->>Player: model:player with each Token's icon ids
  Player->>Preload: conditionIcon(iconId)
  Preload->>Main: IPC condition:icon
  Main->>Session: conditionIconBytes(iconId)
  Main-->>Player: WebP bytes

  Note over DM,Library: Marker Texture uploads (#286), kept as the PNG they are<br/>(a built-in choice has no file: setMarkerTexture with its name and colour, #451, or for a Spell in its own fields, #452)
  DM->>Preload: pickMarkerTexture()
  Preload->>Main: IPC library:pick-marker-texture
  Main->>Disk: open dialog, read the PNG (any other file, over 25 MB or too large to draw is refused)
  Main-->>DM: { ok: true, bytes } (null when cancelled)
  DM->>DM: ask the frame count, preview the frames
  DM->>Preload: library({ type: 'setMarkerTexture', damageType, texture, default put back or null }), 'chooseKeptUpload', or 'createSpell' / 'updateSpell' with texture
  Preload->>Main: IPC library:edit
  Main->>Library: editLibrary(): checks type, size and frames, writes marker-textures/<id>.png and library.json
  Main->>Session: setMarkerTexture(), then changed()
  Main-->>DM: model:dm, { ok: true, library }
  Main-->>Player: model:player with the choices by Spell and damage type
  Player->>Preload: markerTexture(image)
  Preload->>Main: IPC marker:texture
  Main->>Session: markerTextureBytes(image)
  Main-->>Player: PNG bytes, cut into frames by the renderer

  Note over Main,Library: Opening a Project file (takeInLibrary), then any Project switch (useLibraryArt)
  Main->>Library: takeInProject(project's Custom Conditions with their icon images, …) on a file open only
  Main->>Library: conditionIcons(), markerTextures()
  Main->>Session: useLibraryConditionIcons(), useLibraryMarkerTextures(): the Library's win, defaults put back included (#447)

  Note over Main,Library: Choosing another Library folder (nothing is merged into it)
  Main->>Library: conditionIcons(), markerTextures()
  Main->>Session: useLibraryConditionIcons(), useLibraryMarkerTextures(): in place of the old Library's, then changed()

  Note over DM,Library: Deleting a Custom Condition in its Item window
  DM->>Preload: library({ type: 'deleteCustomCondition', name })
  Preload->>Main: IPC library:edit
  Main->>Library: apply() → deleteCustomCondition()
  Main->>Session: forgetCustomCondition(): its icon goes once no Combatant uses it
  Note over Main,Session: 'deleteSpell' likewise: forgetSpell() leaves its Marker Texture to the markers placed with it
```

## Modules

Seven modules under `src/`. "Imports" lists the other modules a module may import; anything not listed is off
limits. `src/renderer/src/api.ts` is one line shared by the renderers: it reads `window.dndSplitter` and types it as
`DndSplitterApi`.

| Module | Imports | Imported by |
| --- | --- | --- |
| `core` | nothing | all others except preload (`shared` for types only) |
| `main` | `core`, `shared` | nothing (Electron main entry) |
| `preload` | `shared` | nothing (preload entry) |
| `shared` | `core` (types only) | `main`, `preload`, `renderer-dm`, `renderer-render`, `renderer/src/api.ts` |
| `renderer-dm` | `core`, `shared` (types), `renderer-render`, `renderer/src/api.ts` | nothing (`dm.html` entry) |
| `renderer-player` | `core`, `renderer-render`, `renderer/src/api.ts` | nothing (`player.html` entry) |
| `renderer-render` | `core`, `shared` (types), `renderer/src/api.ts` | `renderer-dm`, `renderer-player` |

### core (`src/core`)

The headless domain: Project state, commands, the models each screen draws, and the pure rules for Maps, Grid, Areas,
Tokens, Combat, the Library and outside formats. No Electron, DOM, filesystem or network of its own; `Session` is the
only stateful object.

- **Entrypoints:** `index.ts` (barrel for main: `Session`, `grid`, `types`, `tableScale`, `mapSize`, `backdrop`,
  `FORMAT_VERSION`), `session/index.ts` (`Session`: dispatch, undo/redo, Send, Revert, `dmModel()`/`playerModel()`,
  `save()`/`load()`, the Maps of a Project and Move to Map; it hands Combat Commands to `session/combat.ts`,
  Effect Marker Commands to `session/markers.ts`, Token Commands to `session/tokens.ts` and Area and Fog Commands
  to `session/areas.ts`, and builds the Combat Tracker, Turn Order Strip and Token marks with
  `session/combatViews.ts`; `session/markerTextures.ts` keeps the Marker Textures the DM chose; they share the Project state types in `session/state.ts`; outside
  `session/`, nothing imports them, ADR-0034), `types.ts` (the `Command` union and both screen models), `sameJson.ts` (whether two models hold the same),
  `projectFile.ts` (the `.dndsplit` format, one or more Maps since format 18), `windowArrangement.ts` (the DM View's windows as saved, #401). Main also imports `areaEffects` (a type), `characterSheet`, `conditions`, `converters`, `imageInfo`, `library`, `libraryCustomConditions`, `libraryFeatureTemplates`,
  `libraryLairActions`, `libraryMarkerTextures`, `linkSafeName`, `markerTexture`, `noteEmbeds`, `noteLinks`, `open5eWeb`, `sheetSpellIntake`, `spellAnswers`, `spellWording`, `storyBoard` and `tableScale` directly; renderers
  and `shared` import submodules directly.
- **Imports:** no other module. **Imported by:** main, shared (types), renderer-dm, renderer-player, renderer-render.

### main (`src/main`)

The Electron main process: the only owner of OS resources (windows, screens, dialogs, files, network) and the only
place that constructs a `Session`. It marshals between core and the renderers through IPC.

- **Entrypoints:** `index.ts` (lifecycle, the DM View's window, IPC handlers, `broadcast()`), with `tableViewWindow.ts` (the life of the
  Table View window; `page.ts` loads a window's page), `projectStore.ts` (`Autosaver`,
  settings, atomic writes), `libraryStore.ts` (Library folder, images, imports, Open5e, Custom Conditions, Lair Actions, Marker Textures),
  `notesStore.ts` (the Notes folder: files, link-safe names for added files with `core/linkSafeName.ts`, link rewrites on move with `core/noteLinks.ts` (an imported Note keeps counting as unedited, through `notionImport/stamp.ts`), and in `.canvas` files with `core/storyBoard.ts`, delete into the folder's `.trash`, writing a Story Board only over the text that the change was made in (`writeOver`, #525), watching a file for a change or its deletion),
  `characterSheetFiles.ts` (a Character Sheet's PDF on disk: importing it, whether it changed since, and which stored
  paths main follows; it loads the reader at the first import, so a start does without pdf-lib),
  `characterSheetReader.ts` (`readCharacterSheet`: a More Purple More Better sheet's PDF bytes to a Character Sheet reading;
  `characterSheetSpells.ts` for its spells, `characterSheetTooltips.ts` for what their tooltips say of them before a feature changed
  them, `pdfFields.ts` for the form fields through pdf-lib; the PDF is untrusted, so
  the sheet's JavaScript is only parsed, with JSON5),
  `sheetSpellAsking.ts` (what the DM is asked about the spells of each sheet imported, with core's `sheetSpellIntake.ts`: it holds the questions and the
  imports that wait, so a window sends only choices),
  `notionImport/` (Notion import, one step per file: `readExport.ts` the zip into entries, a piece at a time through `zipFile.ts`, with attachments kept in temporary files, `planNotes.ts` page id to Note path and where files go, `importFolder.ts` which folder an earlier import is in, `matchNotes.ts` and `matchFiles.ts` each page and file to the DM's own and its final path, `linkTargets.ts` what a link to each is written as, `convertNotes.ts` what each Note says, from `convertPage.ts` a page's text and `readDatabase.ts` a database's rows and their properties out of its table (`readCsv.ts`) and row pages, `pageSource.ts` what it says in Notion whatever the DM moved, `stamp.ts` its front matter, `compareNotes.ts` which side changed, `keepLinks.ts` older links stay on the Note they opened, `writeNotes.ts` all or nothing: Notes and files through `NotesStore`, its backup and putting back directly on disk, `takeTurns.ts` keeps the app responsive and lets it stop the import; `index.ts` runs them),
  `displays.ts`, `identify.ts`, `tray.ts` (the tray icon: Show DM View, Quit), `appIcon.ts` (the logo for windows and tray)
  `heldOpen.ts` (whether the DM View may close: not while it has something unsaved on a Story Board, unless it doesn't answer, #525)
  and `updates.ts` (electron-updater behind a small seam, loaded at the first check).
- **Imports:** core, shared. **Imported by:** nothing.

### preload (`src/preload`)

A single sandboxed bridge: `index.ts` builds a `DndSplitterApi` from `ipcRenderer` and exposes it as
`window.dndSplitter`. No state, IO or rules.

- **Entrypoints:** `index.ts`.
- **Imports:** shared. **Imported by:** nothing.
- A new channel goes in `shared/api.ts` first, then its handler in main, then its method here.

### shared (`src/shared`)

The contract between processes: types, IPC channel names and small pure helpers, imported by at least two other
modules.

- **Entrypoints:** `api.ts` (`DndSplitterApi`, the `IPC` channel names, response unions and DTOs such as `AppStatus`,
  `LibraryView` and `LibraryCommand`, the one message for every Library edit), `panelWidths.ts`, `floatRect.ts` (the box of a floating window, kept inside the app window), `theme.ts` (Themes: colour roles, those of the Map among them, ready-made Themes, Theme files), `displayNames.ts`.
- **Imports:** core types only. **Imported by:** main, preload, renderer-dm, renderer-player, renderer-render,
  `renderer/src/api.ts`.

### renderer-dm (`src/renderer/src/dm`)

The DM View: a React app around the Pixi `MapView`, the tool system, panels, dialogs, the Vault and Item windows, Combat
Tracker, Turn box and Details. It edits the Session by dispatching commands. Library calls come from the Vault
(`LibraryTransfer.tsx`: import and export, #398), the Item window of a Library item (`LibraryWindow.tsx`: its card or its editor, also of a
new item), the Conditions box (saving a new Custom Condition) and choosing a Library folder. `useLibrary.ts` holds the Library
once for all of them (`LibraryShelf`): it reads it when the Vault opens or on Reload, and prepares the Token Images. The cards and
editors are a file per kind: `StatBlockDetails.tsx` and `StatBlockEditor.tsx`, `SpellItem.tsx` and `SpellEditor.tsx`, `LairActionsCard.tsx`,
`ConditionCard.tsx` (Condition Icon uploads too), `FeatureTemplateCard.tsx` and `MarkerTextureCard.tsx` (built-in Marker Textures and their
colours, with `BuiltInTextureFields.tsx` as in the Spell editor; uploads in both with `TextureSheet.tsx`). What they only read is drawn by a part of its own, which the
Notes use too: `StatBlockView.tsx`, and `SpellCard.tsx`, whose `SpellLines` also draw a PC's version of a spell: `PcSpellDetails.tsx`, in the Combat options
(`CombatSpells.tsx`) and in both faces of the Character Sheet (`SpellNames.tsx`, with the open one in `useOpenSpell.ts`).
`ResolveDuplicates.tsx` asks about the clashes of a Project just opened (ADR-0036) and has the parts for it that `SheetSpellQuestions.tsx`
uses for an imported sheet's spells (ADR-0041).

- **Entrypoints:** `main.tsx` (mounts `App.tsx`, the state hub), `MapView.ts` (Pixi scene and input routing),
  `NotePins.tsx` (the open Map's Note Pins, of Notes, images and Story Boards, drawn in HTML over the Map, placed with `MapView`'s `toScreen`/`toMap`),
  `ItemWindows.tsx` (Item windows over the Map, one per Note, with `NoteView` and `useNoteFile`; or
  one per Library item, #337, #398, from `LibraryWindow.tsx`, saving through `api.library`; or a PC's Character Sheet to read, #402; or a Story Board, #524, below), whose rules are in
  `itemWindowList.ts` (what an open replaces, what Esc closes, which is on top, #394) and `freeSpot.ts` (where a new one opens and how large, #395; a Story Board's in `boardSpot`); `Vault.tsx` (the Vault window in the same stack, #396, which folds to its title bar, #400: its rows, searched and filtered with core's rules for the Library, from `vaultSections.ts`, what a search says around them from `VaultFound.tsx`, Place through
  `App`, a dragged row dropped by `StatBlockDrop.tsx`; its Notes from `NotesSection.tsx`, with the list `useNotesList.ts` reads once for it and the windows and the Undo `useNotesUndo.ts` holds for each folder, #399), sharing its frame with them (`FloatingBox.tsx`; `WindowFrame.tsx` has the title bar of an Item window), which stays whole below the Dock (`floatingRoom.ts`); `keptFocus.ts` keeps the focus in a window whose focused button or text goes,
  `savedWindows.ts` and `useSavedWindows.ts` (the windows as the Project saves them, and bringing them back, #401; where a closed Story Board was left, #530),
  `storyBoard/` (a Story Board's window, #524: `StoryBoardWindow.tsx` is its frame, loaded with the app, and `Board.tsx` is what draws the board in it, a chunk of its own with React Flow
  that `lazy` loads when the first board opens, so only `Board.tsx` and what it draws may import `@xyflow/react`. `Card.tsx`, `CardText.tsx`, `Line.tsx`, `Frame.tsx` and `Sides.tsx`, where
  lines end, draw a part each; `boardHost.ts` is what they need of the window, `boardFiles.ts` holds the files it shows and follows them on disk, `boardLooks.ts` the colours and when only names show.
  `boardChanges.ts` is the one way in which a change enters the board and its file, with its Undo (#525); `boardNodes.ts` has what is picked and dragged, and `boardKeys.ts` which keys go on to the DM View, the only ones `App` listens to while a board is in full screen (#530).
  `cardTyping.ts` holds what the DM types in a card and saves it, in the board or in its Note (#526); `TypeInCard.tsx` is the editor there, `NoteView.tsx` without its formatting bar.
  `boardTools.tsx` has the one list of tools, for the column and the menu of an empty spot (#527); `NoteOrImage.tsx` and `WebPage.tsx` are the two that ask something first. `boardKit.ts` is what tools and menus can do with the board, `BoardMenu.tsx` what opens over it,
  `CardMenu.tsx` what is in a card's menu, and `WholeCard.tsx` measures how tall a Note's card must be for all of its text.
  What a board holds, and each change to its text, comes from core's `storyBoard.ts`, which knows nothing of React Flow; what a file opens as from `fileKind` in core's `noteLinks.ts`, which every way to open one asks),
  `FrameRate.tsx` (F7: the frame rate graph over the Send box, #495), `HandoutOutline.tsx` (a shown pin's Handout outline, the windows' Show to players / Hide, and reading what it shows),
  `tools/index.ts` (`createTool`) with tool metadata in `tools/rail.ts` (`RAIL_GROUPS`, and
  `MAP_SETUP_TOOLS` for Map Pieces and Calibrate, which open from the Map tab's menu).
- **Imports:** core, shared (types), renderer-render, `renderer/src/api.ts`. **Imported by:** nothing.

### renderer-player (`src/renderer/src/player`)

The display-only Table View window: it receives `TableViewWindowModel`, and which images to load ahead, draws the model with the render layers, animates its
rectangle, Effect Markers and Token glides, and draws the Turn Order Strip as HTML. It dispatches no commands.

- **Entrypoints:** `main.ts` (`start()`), with `incoming.ts` (`Incoming`: takes what main sends, and has the scene show it), `strip.ts` (`TurnOrderStrip`), `transition.ts` (`TableViewRectTransition`,
  `MarkerFades`, `TokenGlides`, `snapsOnReceive`, `whileMapLoads`) and `handouts.ts` (the Handout cards, images by `handout:image`).
- **Imports:** core, shared (`theme.ts`), renderer-render, `renderer/src/api.ts`. **Imported by:** nothing.

### renderer-render (`src/renderer/src/render`)

Pixi layers both screens compose: Map Pieces, Fog, Grid, Tokens, Effect Markers, Pings, the Ruler, plus texture loading and extent
helpers. No UI state, tools or commands. `paceFrames` (`frames.ts`) draws each window's Map only when something on it changed (ADR-0040): Pixi says
what it saw change (`sceneChanged`, `animates` in `stillLayer.ts`), and `FogLayer.changed` and `drifting` what it can't. `StillLayer` shows what stands still
under the Effect Markers as one picture while only they move, and draws just the parts of it round the Tokens that changed again (#502; `fewRects.ts` joins those that are close together). `frameRate.ts` has the numbers of the frame rate graph. A Token's Wounds are baked from art bundled with the app
(`src/renderer/src/assets/wounds/`), not fetched over IPC. The built-in Condition Icons (`conditionIcons.ts`, art in
`src/renderer/src/assets/condition-icons/`) are bundled the same way, for the Tokens and the Turn Order Strip; uploaded
ones load over IPC like Token Images. `drawMarkers` draws a new Effect Marker being aimed as its placer (`placer.ts`, a mist shader on the noise of `noise.ts`), fills any other so that it fades inward from its edge (#429, on the geometry of `inwardFade` in `markerBand.ts`), grows a newly placed Effect Marker in and, for one with a Marker
Texture, draws the texture on a band along its outline (`markerTextures.ts`, on the geometry of `markerBand.ts`).
The built-in ones are drawn live (#449): `liveTextures.ts` runs the shaders of `liveLooks.ts` in a WebGL context of its
own, one tile for every marker and preview that shows the texture in the same colour at about the same size, and draws
what stands still in one, Cold's crystals (#450), only once for all colours; an uploaded one loads over IPC and is cut
into frames there. What the Theme colours on the Map is asked for by role as it is drawn, with `mapColour` (`mapColours.ts`, #422); each window sets them with `setMapColours` and draws again.
Text on the Map takes `MAP_FONT`, or `MAP_NUMBER_FONT` for a number by itself (`mapFonts.ts`, #425); each window waits for
`mapFontsReady` before it draws anything. Text on Tokens and the symbols of their Condition Icons are drawn by `TokenText` (`tokenText.ts`, #502) for their size on the screen, so that they are as
sharp as the page's, and again once a zoom is at rest; Pixi's own `Text` is one picture made larger or smaller. Each picture is in the corner of a canvas whose sides
are powers of two: without a graphics card, Mesa compiles Pixi's shader again for each mix of textures with and without such sides. Discs, rings, lines and squares on Tokens are
`SmoothShapes` (`smoothShapes.ts`, #502): one shader works out how much of each pixel they cover, where a `Graphics` leaves its edges to the few samples of the graphics card.
Rings that touch are the `strokes` of one shape, so nothing shows between them; shapes that look the same share their geometry, so a redraw of all Tokens sends little to the card.
A line or ring that needs a dark edge, to show on a light Map, is stroked with
`strokeEdged` (`edgedLine.ts`, #428); a circle stroked over another takes `circle` from there, so no gap shows where they start (#377).

- **Entrypoints:** `paceFrames`, `mapDrawn`, `StillLayer`, `MapImages` (loads, keeps and frees the images of Map Pieces), `MapPieceLayer` (draws them), `FogLayer` (`'dm' | 'player'`), `TokenLayer`, `PingLayer`, `RulerLayer`, `drawMarkers`, `drawGrid`,
  `InverseRegion`, `grownExtent`, `mapColour`, `mapFontsReady`, `strokeEdged`.
- **Imports:** core, shared (types, `theme.ts`), `renderer/src/api.ts` (image bytes). **Imported by:** renderer-dm,
  renderer-player.

## Generated diagrams

`npm run arch:module` draws the import graph from the code with dependency-cruiser:

```text
npm run arch:module              # overview.md plus one file per module
npm run arch:module -- core      # one module: core, main, preload, shared,
                                 # renderer-dm, renderer-player or renderer-render
```

Each run writes `docs/architecture/generated/<name>.md`, one Mermaid block that GitHub and most Markdown previews
draw. A module's file shows its own files and imports, with every other module it imports as a single node.
`overview.md` collapses `src` to the seven modules. Tests, e2e and fixtures are left out
(`.dependency-cruiser.cjs`). The module list lives in `scripts/arch/module.mjs`.

The folder is gitignored: generate it when you need it, and compare it with the diagrams above. Where they disagree,
the code is right and the hand-kept diagram needs updating.
