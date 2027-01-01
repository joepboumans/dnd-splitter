---
type: object
cluster: notes
universe: live
status: verified: 2027-01-02 730a231b
title: Story Board
entity: src/core/storyBoard.ts
description: "A `.canvas` file in the Notes folder, shown as cards, lines and Frames in a large Item window (#523)."
---

# Story Board

A `.canvas` file in the Notes folder (JSON Canvas 1.0, [ADR-0042](../../../adr/0042-a-story-board-is-a-canvas-file.md)), shown in an Item window of its own.
In the code a board's `node` is a card or a Frame (`group` in the file) and its `edge` a line. So far it is only shown (#524): nothing writes the file but a move of the files it points at (#522).

## Why this shape

The file is Obsidian's too, so what is read is kept apart from the file's text: `readBoard` gives only what can be drawn, and what the
format or the app does not know stays in the file. The core knows nothing of React Flow (`@xyflow/react`), which draws the board: that is a third of a
megabyte, so `Board.tsx` is a chunk of its own, loaded with the first board that opens.

What a file opens as is asked in one place, `fileKind` (`src/core/noteLinks.ts:48`): a Note, an image, a Story Board or another file. Every way to open one
comes through `open` in `useItemWindows` (`src/renderer/src/dm/ItemWindows.tsx:117`), so nothing shows a board as a Note's text.

Only the DM sees it: the core refuses to show a board's [Note Pin](note-pin.md) to players, and a shown Note loses its links to boards ([Handout](handout.md), #531).

## Shape

- The text: `readBoard` (`src/core/storyBoard.ts:50`; null when damaged, an empty file is an empty board), `lineSides` (`:115`; the nearest sides for a line without),
  `textCardName` (`:80`), `rewriteBoardPaths` (`:136`, on a move).
- The window: `StoryBoardWindow` (`src/renderer/src/dm/storyBoard/StoryBoardWindow.tsx:18`), always kept open (`isBoardWindow`, `src/renderer/src/dm/itemWindowList.ts:93`), first at two
  thirds of the free area, over windows but no panel (`boardSpot`, `src/renderer/src/dm/freeSpot.ts:110`). It keeps showing the board as last read while the file is damaged (`:32`), and says "Not found" when it is deleted.
- Its files: `BoardFiles` (`src/renderer/src/dm/storyBoard/boardFiles.ts:19`) reads the board, its cards' Notes and images and what those embed, each once, and again when it changes on disk.
  Each part that draws one asks for it with `useBoardFiles` (`:90`) and is drawn again only for that one. `watchFiles` (`src/renderer/src/dm/watchedFiles.ts:7`) puts what every window wants watched in one list.
- What is drawn: `Board` (`src/renderer/src/dm/storyBoard/Board.tsx:18`), `Card.tsx` (a Note's or image's card under 72 high shows only its name, `:20`), `CardText.tsx` (`renderNote`, so cleaned as an Embed),
  `Line.tsx`, `Frame.tsx`. React Flow ends a line at the handles it finds in a card once that is drawn (`Sides.tsx:5`), and at those it is told of (`node`, `Board.tsx:98`) for a card out of view, which is not drawn.
- The looks: `src/renderer/src/dm/styles.css:1112`. The format's six colours are mixed for the Theme in use, a hex colour is drawn as it is (`boardColour`, `src/renderer/src/dm/storyBoard/boardLooks.ts:7`).
  Below 50% (`isFar`, `:4`) cards show only names, which keep their size on the screen by `--k`.
- Smooth with 200 cards: while the board moves it is one layer on the graphics card (`data-moving`, `styles.css:1123`), and `--k` may lag a quarter behind (`sizeNames`, `Board.tsx:41`), as each change of it draws
  every card again. `e2e/storyBoardSpeed.spec.ts` measures it.
- Opened from the Notes tree, a [Note Pin](note-pin.md), a [link](embed-and-link.md) in a Note and Search all, which finds it by name and not by its text, and says "Story Board" (`hitKind`, `src/renderer/src/dm/noteMatch.ts:67`; #531).
- A web page opens in the browser through `IPC.openWebPage` (`src/main/index.ts:898`), which takes only `http` and `https` (`webAddress`, `src/core/noteLinks.ts:60`).

Citations: in the lines above.

## Connected to

- **owns:** its cards, lines and Frames, in the file.
- **owned-by:** the [Notes folder](note.md); the [Project](../project/project.md) saves only that its window is open.
- **joins:** [Note and Notes folder](note.md) (what a card shows), [Embed and Link](embed-and-link.md) (how its text is drawn, and links to it), [Note Pin](note-pin.md) (by path), [DM View](../screens/dm-view.md) (its window).
- **looks-like-but-is-not:** the [Map](../project/map.md) (a battlemap, drawn with Pixi); a [Group](../combat/group.md), which a Frame is not.

## If you change this

- **Hits:** `src/core/storyBoard.ts` and its test, `src/renderer/src/dm/storyBoard/`, `e2e/storyBoard.spec.ts` (what it does), `e2e/storyBoardLooks.spec.ts` (how it looks, in every Theme),
  `e2e/storyBoardPins.spec.ts` and `src/core/storyBoardPinSession.test.ts` (its pins, links and Search all, and that players never get it), `e2e/storyBoardSpeed.spec.ts` when what draws it changes, `HELP_SECTIONS` in `src/renderer/src/dm/App.tsx`, `NotesStore.move`.
- **Does not hit:** the Table View window and Send, as only the DM sees it; the Project file's format.

## Surfaces

| Surface | Role |
|---|---|
| DM View | the Vault window's Notes section, Item windows |
| Obsidian | reads and writes the same file |

## See

- Source: [`src/core/storyBoard.ts`](../../../../src/core/storyBoard.ts), [`src/renderer/src/dm/storyBoard/`](../../../../src/renderer/src/dm/storyBoard/)
