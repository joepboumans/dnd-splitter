---
type: object
cluster: notes
universe: live
status: verified: 2026-12-21 2ef0fcd
title: Note and Notes folder
entity: src/main/notesStore.ts
description: "Markdown files in the DM's Notes folder, read and watched on disk."
---

# Note and Notes folder

A Note is a Markdown file in the Notes folder, a folder on disk the DM picks per Project (`NotesStore`, #272).
Notes are never inside the Project file.

## Why this shape

Plain files, Obsidian's conventions: the DM can edit the same folder in Obsidian or any editor, and the app watches
open Notes for changes on disk. Every path is relative to the folder and is refused if it resolves outside it,
symlinks included, so a Note link can never reach other files. A link may open only documents and media in the
default app (`OPENABLE`), never a program. Deleting moves to `.trash` (Obsidian's convention), so moving back undoes it.
Moving a file rewrites the links to it in every Note.

## Shape

- `NotesStore`: `list`, `read`, `write`, `createNote`, `addFile`, `createFolder`, `move`, `trash`, `watch`,
  `openablePath`, `isObsidianVault`, `obsidianUri`; guarded by `inside` and `real`.
- Project: `SavedState.notesFolder` (absolute path or null); command `setNotesFolder`; main keeps `lastNotesFolder`.
- Main sends `IPC.noteChanged` and `IPC.notesListChanged` to the DM Screen.
- Tables: `src/core/noteTables.ts`; panes: `src/shared/notesPane.ts`.

Citations: `src/main/notesStore.ts:2`, `:18`, `:22`, `:29`, `:137`, `:163`, `:186`; `src/core/session/state.ts:269`;
`src/core/session/index.ts:1009`; `src/main/index.ts:411`, `:679`, `:690`, `:701`.

## Connected to

- **owns:** the files.
- **owned-by:** the DM's disk; the [Project](../project/project.md) holds only the folder's path.
- **joins:** [Note Pin](note-pin.md), [Handout](handout.md), [Embed and Link](embed-and-link.md).
- **looks-like-but-is-not:** a [Library](../library/library.md) entry.

## If you change this

- **Hits:** `src/main/notesStore.ts` path guards (security), the notes IPC channels in `src/shared/api.ts`,
  `src/renderer/src/dm/NotesDrawer.tsx`, `NotesTree.tsx`, `NoteView.tsx`, `NoteWindows.tsx`, `src/main/notesStore.test.ts`,
  `e2e/notesDrawer.spec.ts`, `e2e/noteFiles.spec.ts`.
- **Does not hit:** the Project file's format (only the path is saved).

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | Notes drawer, Note windows, editor |
| the Notes folder | also edited by Obsidian or any editor |

## See

- Source: [`src/main/notesStore.ts`](../../../../src/main/notesStore.ts)
