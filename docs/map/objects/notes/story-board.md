---
type: object
cluster: notes
universe: live
status: verified: 2027-01-02 0022e181
title: Story Board
entity: src/core/storyBoard.ts
description: "A `.canvas` file in the Notes folder, shown as cards, lines and Frames in a large Item window (#523)."
---

# Story Board

A `.canvas` file in the Notes folder (JSON Canvas 1.0, [ADR-0042](../../../adr/0042-a-story-board-is-a-canvas-file.md)), shown in an Item window of its own.
In the code a board's `node` is a card or a Frame (`group` in the file) and its `edge` a line. The DM arranges its cards (#525): adds, picks, moves, resizes and takes them off, and types in them (#526). New cards come from a column of tools, and menus on a right-click or the Menu key (#527).

## Why this shape

The file is Obsidian's too, so what is read is kept apart from the file's text: `readBoard` gives only what can be drawn, and what the
format or the app does not know stays in the file. The core knows nothing of React Flow (`@xyflow/react`), which draws the board: that is a third of a
megabyte, so `Board.tsx` is a chunk of its own, loaded with the first board that opens.

Each change is saved at once, and one way leads into the file: `change` of `BoardChanges`. A change is not a new board but what it does to a text (`BoardChange`),
so it can be made again in the version another app wrote meanwhile, and replaces only what it is about: what the app doesn't know stays as it was. Nothing is ever
written over a text that the change was not made in, over a damaged file, or where the file is gone. Main looks and writes in one go (`NotesStore.writeOver`), as only there nothing comes between.

What the DM types is held by the board's window and not by the card (`CardTyping`), so it is still there when the card goes out of view, another app takes that off the board, or its Note is gone.
It is no change until the DM stops: then a text becomes one change of the board, and a Note is saved in its own file, as its own window does, with no part in the board's Undo. Typing only ends once that worked.

What a file opens as is asked in one place, `fileKind` (`src/core/noteLinks.ts:48`): a Note, an image, a Story Board or another file. Every way to open one
comes through `open` in `useItemWindows` (`src/renderer/src/dm/ItemWindows.tsx:167`), so nothing shows a board as a Note's text.

Only the DM sees it: the core refuses to show a board's [Note Pin](note-pin.md) to players, and a shown Note loses its links to boards ([Handout](handout.md), #531).

## Shape

- The text: `readBoard` (`src/core/storyBoard.ts:51`; null when damaged, a file that is empty when it is opened is an empty board), `lineSides` (`:121`; the nearest sides for a line without),
  `textCardName` (`:86`), `rewriteBoardPaths` (`:203`, on a move).
- The changes: `placeCards`, `addCards`, `removeCards` (`:144`, `:161`, `:177`), each from a text to a text. They find what to replace with `placeIn`, which knows where each value lies.
- Their way into the file: `BoardChanges` (`src/renderer/src/dm/storyBoard/boardChanges.ts:32`), one for each window: `change` (`:59`) shows it and saves it, `undo`, `redo`, `save` (`:80`), and `file` (`:85`) is
  told what the file holds. What it can't save stays on the board, is tried again with the next change, and is asked about when the window closes (`leaveEdits`, `src/renderer/src/dm/ItemWindows.tsx:93`) or the app quits. For that `holdApp` (`:115`) tells main
  at once of what is not saved: main then holds the DM View open (`src/main/heldOpen.ts:5`) until `askToLeave` (`src/renderer/src/dm/ItemWindows.tsx:140`) has asked, however busy the page is.
- Typing: `CardTyping` (`src/renderer/src/dm/storyBoard/cardTyping.ts:27`), in one card at a time: `start`, `save`, `stop`, and `follow` when the board or a file changed. A card it holds that is not in the file, a new one or one another app took off, is drawn all the same.
  A text goes in the file by `typeCard` (`src/core/storyBoard.ts:166`), a Note by `BoardFiles.write`. `TypeInCard` (`src/renderer/src/dm/storyBoard/TypeInCard.tsx:25`) is the Note's own editor (`inCard`, `src/renderer/src/dm/NoteView.tsx:39`), whose lists hang in the page, as the card would cut them off; a press outside it and the keyboard going elsewhere end it.
  `typeIn` in `Board` is where it begins. Of its keys `Board` takes only Esc and a Tab that the editor has no use for. A key pressed before the editor is there, while its Note is read or the one before it is saved, is not the board's either: `hold` keeps it, and the editor gets it (`pressAgain`).
- Tools and menus (#527): `TOOLS` (`src/renderer/src/dm/storyBoard/boardTools.tsx:26`) is the one list of tools, each a `BoardTool` of its own; `ToolColumn` and the menu of an empty spot (`SpotEntries`) are both made from it. With a tool in hand `Board` takes the click before what lies there gets it (`onClickCapture`), puts Select back and calls the tool's `use`.
  `use` and the menus reach the board by the `BoardKit` (`src/renderer/src/dm/storyBoard/boardKit.ts:34`), one object as long as the board is open: `add` a card at a spot, `typeIn`, `typeInNew` (a New Note, with the keys pressed while it is being made), `openMenu`. What `openMenu` shows is drawn by `BoardMenu` (`src/renderer/src/dm/storyBoard/BoardMenu.tsx:11`) in the page, whole inside the DM View; it has the keyboard and gives it back.
  `onContextMenu` in `Board` opens the two menus, by the mouse or a key; an event that another handler took (`defaultPrevented`) is left alone. `CardEntries` (`src/renderer/src/dm/storyBoard/CardMenu.tsx:12`) has what fits the cards. "Show whole Note" draws the card out of sight to see how tall it is (`src/renderer/src/dm/storyBoard/WholeCard.tsx:8`), as from afar or low its text isn't on the board.
  A web address, asked for or pasted, goes through `wholeAddress` (`src/renderer/src/dm/storyBoard/WebPage.tsx:7`). Pasting is listened for in the page and judged by what has the keyboard, as the browser gives it to where text was last selected.
- The window: `StoryBoardWindow` (`src/renderer/src/dm/storyBoard/StoryBoardWindow.tsx:27`), always kept open (`isBoardWindow`, `src/renderer/src/dm/itemWindowList.ts:97`), first at two
  thirds of the free area, over windows but no panel (`boardSpot`, `src/renderer/src/dm/freeSpot.ts:110`). It keeps showing the board as last read, with the DM's changes, while the file is damaged or emptied by another app (`emptied`, `src/renderer/src/dm/storyBoard/boardChanges.ts:129`), and says "Not found" when it is deleted, with the board still there while the DM types.
  A key pressed in it goes to `Board`, and on to the DM View only when `leavesBoard` lets it (`src/renderer/src/dm/storyBoard/boardKeys.ts:11`), so the Map's shortcuts stay out.
- Full screen (#530): `full` on its `ItemWindow`, switched by `toggleFullScreen`. `coveringBoard` is the one that covers the Map, of several the one last used. CSS makes it fill the DM View (`.item-window.full`), so `at` and `size` stay those of the window it goes back to,
  and `drawnZ` draws it under every other window. Meanwhile `.workspace.covered` hides the Map and the panels, so nothing shows through or takes the focus, and `App` lets only the keys of `leavesBoard` through, wherever the focus is. While the DM places something the board fades, and the Map is there again.
  With the focus nowhere the board takes it, but only after the windows that open had their turn: two that take it in one render go on taking it from each other.
- Where it was left (#530): `onView` in `Board` gives the spot in the middle and the zoom at each end of a move (`BoardView`), and `viewBoard` puts them in the window. The spot stays in the middle when the board gets another size. Once its window closes it is in `Floating.closed`, where `openItemWindow` finds it again.
- Its files: `BoardFiles` (`src/renderer/src/dm/storyBoard/boardFiles.ts:19`) reads the board, its cards' Notes and images and what those embed, each once, and again when it changes on disk.
  Each part that draws one asks for it with `useBoardFiles` (`:119`) and is drawn again only for that one. `watchFiles` (`src/renderer/src/dm/watchedFiles.ts:7`) puts what every window wants watched in one list.
- What is drawn: `Board` (`src/renderer/src/dm/storyBoard/Board.tsx:69`: what the mouse and the keys do), `Card.tsx` (a Note's or image's card under 72 high shows only its name, `:23`), `CardText.tsx` (`renderNote`, so cleaned as an Embed),
  `Line.tsx`, `Frame.tsx`. What is picked, and where a card is while the DM has hold of it, is only in `useBoardNodes` (`boardNodes.ts:17`), never in the file. React Flow ends a line at the handles it finds in a card once that is drawn (`Sides.tsx:5`), and at those it is told of (`node`, `src/renderer/src/dm/storyBoard/boardNodes.ts:54`) for a card out of view, which is not drawn.
- The looks: `src/renderer/src/dm/styles.css:1121`. The format's six colours are mixed for the Theme in use, a hex colour is drawn as it is (`boardColour`, `src/renderer/src/dm/storyBoard/boardLooks.ts:7`).
  Below 50% (`isFar`, `:4`) cards show only names, which keep their size on the screen by `--k`.
- Smooth with 200 cards: while the board moves it is one layer on the graphics card (`data-moving`, `styles.css:1134`), and `--k` may lag a quarter behind (`sizeNames`, `Board.tsx:320`), as each change of it draws
  every card again. With a card picked the lines fade by their own colour there, as fading each with its arrowheads took two to three times longer (`styles.css:1172`). `e2e/storyBoardSpeed.spec.ts` measures it, dragging too.
- Opened from the Notes tree, a [Note Pin](note-pin.md), a [link](embed-and-link.md) in a Note and Search all, which finds it by name and not by its text, and says "Story Board" (`hitKind`, `src/renderer/src/dm/noteMatch.ts:67`; #531).
- A web page opens in the browser through `IPC.openWebPage` (`src/main/index.ts:831`), which takes only `http` and `https` (`webAddress`, `src/core/noteLinks.ts:60`).

Citations: in the lines above.

## Connected to

- **owns:** its cards, lines and Frames, in the file.
- **owned-by:** the [Notes folder](note.md); the [Project](../project/project.md) saves where each was left, never what is on it.
- **joins:** [Note and Notes folder](note.md) (what a card shows), [Embed and Link](embed-and-link.md) (how its text is drawn, and links to it), [Note Pin](note-pin.md) (by path), [DM View](../screens/dm-view.md) (its window).
- **looks-like-but-is-not:** the [Map](../project/map.md) (a battlemap, drawn with Pixi); a [Group](../combat/group.md), which a Frame is not.

## If you change this

- **Hits:** `src/core/storyBoard.ts` and its test, `src/renderer/src/dm/storyBoard/`, `e2e/storyBoard.spec.ts` (what it does), `e2e/storyBoardArrange.spec.ts` (its mouse and keys), `e2e/storyBoardSaving.spec.ts` (what another app does meanwhile, and what can't be saved), `e2e/storyBoardTyping.spec.ts` and `e2e/storyBoardTypingSaved.spec.ts` (the same two for typing), `e2e/storyBoardTools.spec.ts` and `e2e/storyBoardMenus.spec.ts` (the tool column, and the menus), `e2e/storyBoardLooks.spec.ts` (how it looks, in every Theme),
  `e2e/storyBoardPins.spec.ts` and `src/core/storyBoardPinSession.test.ts` (its pins, links and Search all, and that players never get it), `e2e/storyBoardFullScreen.spec.ts` (what it covers, the keys, Esc), `e2e/storyBoardLeft.spec.ts` (what the Project keeps of it), `e2e/storyBoardSpeed.spec.ts` when what draws it changes, `HELP_SECTIONS` in `src/renderer/src/dm/App.tsx`, `NotesStore.move`.
- **Does not hit:** the Table View window and Send, as only the DM sees it; the Project file's format, unless what it keeps of a board changes (`BoardView`, `src/core/windowArrangement.ts`).

## Surfaces

| Surface | Role |
|---|---|
| DM View | the Vault window's Notes section, Item windows |
| Obsidian | reads and writes the same file |

## See

- Source: [`src/core/storyBoard.ts`](../../../../src/core/storyBoard.ts), [`src/renderer/src/dm/storyBoard/`](../../../../src/renderer/src/dm/storyBoard/)
