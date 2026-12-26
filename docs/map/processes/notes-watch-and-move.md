---
type: process
status: verified: 2026-12-23 8df2b76
title: Notes watch and move
description: "Open Notes follow edits on disk; moving a Note rewrites links and moves its pins."
consumes: [../objects/notes/note.md]
produces: [../objects/notes/embed-and-link.md, ../objects/notes/note-pin.md]
---

# Notes watch and move

Open Notes follow changes made outside the app, and moving a Note keeps every link and pin pointing at it.

## Input → Movement → Output

The Notes folder on disk and the DM's moves. Main polls each open Note and sends its new text; a move renames the
file, rewrites links in every Note, and the DM View dispatches `moveNotePins`. Output: current Note text on screen,
and links and pins that still resolve.

## Why this shape

The DM edits the same folder in Obsidian. Editors save by replacing the file, which a native watcher loses, so the
app polls every 300 ms on mtime, size and inode. Moving pins rewrites history too, so undo never brings back a pin
to a path that no longer exists.

## Steps

1. `watchNotes(paths)` → `NotesStore.watch` (poll 300 ms) → `IPC.noteChanged` (`src/main/index.ts:727`; `src/main/notesStore.ts:208`).
2. Calls that add, move or delete files send `IPC.notesListChanged` (`src/main/index.ts:770`, `:777`).
3. `NotesStore.move` renames and `rewriteLinks` in every `.md` (`src/main/notesStore.ts:159`; `src/core/noteLinks.ts:129`).
4. DM View dispatches `moveNotePins`; Session moves pins in every Map, undo step and Sent Handout
   (`src/renderer/src/dm/App.tsx:1121`; `src/core/session/index.ts:887`).
5. Switching Projects stops all watches (`src/main/index.ts:182`).

## If you change this

- **Hits:** `src/main/notesStore.ts`, notes IPC, `src/main/notesStore.test.ts`, `e2e/noteFiles.spec.ts`,
  `e2e/notePins.spec.ts`; `moveInItemWindows` and `saveNotes` for the open Item windows (`e2e/itemWindows.spec.ts`).
- **Does not hit:** the Project file beyond pin paths.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Notes drawer, Item windows |
| other editors | change files in the folder |

## See

- Objects: [Note and Notes folder](../objects/notes/note.md), [Note Pin](../objects/notes/note-pin.md)
- Source: [`src/main/notesStore.ts`](../../../src/main/notesStore.ts)
