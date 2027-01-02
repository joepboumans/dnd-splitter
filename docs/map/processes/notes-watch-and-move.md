---
type: process
status: verified: 2027-01-02 52694930
title: Notes watch and move
description: "Open Notes and Story Boards follow edits on disk; moving a Note rewrites the links and `.canvas` files that point at it, and moves its pins."
consumes: [../objects/notes/note.md]
produces: [../objects/notes/embed-and-link.md, ../objects/notes/note-pin.md]
---

# Notes watch and move

Open Notes follow changes made outside the app, and moving a Note, image or Story Board keeps every link and pin pointing at it.

## Input → Movement → Output

The Notes folder on disk and the DM's moves. Main polls each open Note, and each open Story Board with the files it shows, and sends its new text; a move renames the
file, rewrites links in every Note and paths in every `.canvas` file, and the DM View dispatches `moveNotePins`. Output:
current Note text on screen, and links, cards and pins that still resolve.

## Why this shape

The DM edits the same folder in Obsidian. Editors save by replacing the file, which a native watcher loses, so the
app polls every 300 ms on mtime, size and inode. Moving pins rewrites history too, so undo never brings back a pin
to a path that no longer exists. A `.canvas` file (ADR-0042) is changed only in the strings that hold a moved path, so
what another app wrote in it stays, its layout too; one that is empty or damaged is left as it is and stops nothing.
So is it when the DM arranges the board (#525), which also waits for no poll: each save gives the text it was made in, and gets back what the file holds by now.

## Steps

1. `watchFiles` (`src/renderer/src/dm/watchedFiles.ts:7`) puts what the open Notes, the shown Handouts and each Story Board want watched in one list → `watchNotes(paths)` → `NotesStore.watch` (poll 300 ms) → `IPC.noteChanged` (`src/main/index.ts:752`; `src/main/notesStore.ts:225`).
   A deleted file is told as `null`, at the second look: a [Story Board](../objects/notes/story-board.md) then says "Not found", an open Note keeps its text.
   What an open Story Board gets goes to its `BoardChanges.file` (`src/renderer/src/dm/storyBoard/boardChanges.ts:85`): its own writing comes back as known, and a change that was not saved yet is made again in another app's.
2. Calls that add, move or delete files send `IPC.notesListChanged` (`src/main/index.ts:812`).
3. `NotesStore.move` renames, then `rewriteLinks` in every `.md` and `rewriteBoardPaths` in every `.canvas`
   (`src/main/notesStore.ts:174`; `src/core/noteLinks.ts:157`; `src/core/storyBoard.ts:191`). Undo is a move back, so it
   does the same. A delete rewrites neither (`trash`, `src/main/notesStore.ts:202`).
4. DM View dispatches `moveNotePins`; Session moves pins in every Map, undo step and Sent Handout
   (`src/renderer/src/dm/App.tsx:820`; `src/core/session/index.ts:896`).
5. The Item windows follow: the moved Note's keeps its place, and the others read theirs again for the rewritten links
   (`noteMoved`, `src/renderer/src/dm/ItemWindows.tsx:207`).
6. Switching Projects stops all watches (`src/main/index.ts:178`).

## If you change this

- **Hits:** `src/main/notesStore.ts`, `src/core/storyBoard.ts`, notes IPC, `src/main/notesStore.test.ts`, `e2e/noteFiles.spec.ts`,
  `e2e/notePins.spec.ts`; `moveInItemWindows`, `noteMoved` and `saveNotes` for the open Item windows (`e2e/itemWindows.spec.ts`, `e2e/vaultNotes.spec.ts`).
- **Does not hit:** the Project file beyond pin paths.

## Surfaces

| Surface | Role |
|---|---|
| DM View | the Vault window's Notes section, Item windows |
| other editors | change files in the folder |

## See

- Objects: [Note and Notes folder](../objects/notes/note.md), [Note Pin](../objects/notes/note-pin.md)
- Source: [`src/main/notesStore.ts`](../../../src/main/notesStore.ts)
