---
type: object
cluster: notes
universe: live
status: verified: 2027-01-02 da906386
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
Moving a file rewrites the links to it in every Note and `.canvas` file; an imported Note the DM did not edit still counts as such
([Notion import](notion-import.md)).

## Shape

- `NotesStore`: `list`, `read`, `write`, `createNote`, `createCopy`, `addFile`, `createFolder`, `move`, `trash`, `watch`,
  `openablePath`, `isObsidianVault`, `obsidianUri`; guarded by `inside`, and by `real` and `savePath`, which follow
  symlinks, wherever a file is written with content or opened in another app.
- Project: `SavedState.notesFolder` (absolute path or null); command `setNotesFolder`; main keeps `lastNotesFolder`.
- Main sends `IPC.noteChanged` and `IPC.notesListChanged` to the DM View.
- Item windows (#394): `src/renderer/src/dm/itemWindowList.ts` (pure: what an open replaces, `:150`; what Esc closes, `:184`;
  stacking, `:93`; a renamed or deleted Note, `:224`) and `src/renderer/src/dm/ItemWindows.tsx:69` (`useItemWindows`: every
  way to open or close one, asking about unsaved edits). They show Library items, Character Sheets and [Story Boards](story-board.md) too. A new one opens in a free spot
  (`src/renderer/src/dm/freeSpot.ts`, [DM View](../screens/dm-view.md)).
- The tree is the Vault window's Notes section (#399, `src/renderer/src/dm/NotesSection.tsx:172`): it opens, makes, renames, moves, deletes and
  adds files. Its Undo is held outside it, for each Notes folder until the app quits, so it goes on while the Vault is closed
  (`src/renderer/src/dm/useNotesUndo.ts:13`; rules in `noteFiles.ts`). The focus stays in the tree after a click or an action. `useNotesList.ts:24` reads the folder once for the tree and the windows, so links in
  an open Note know a renamed one at once. Pin on Map is a tool of one click (`tools/notePin.ts:5`).
- The tree's look (#407): a folder shows how many files are in it and its subfolders (`folderCounts`, `src/renderer/src/dm/noteFiles.ts:15`), images and other
  files too, as the section's heading counts them, from the same list, so it follows that. Guide lines and the room before a row come from its
  `--depth` in `styles.css:869`, `:871`; the steps get smaller in a narrow Vault with deep folders. The open Note's row is filled, the row last clicked, where New Note goes, only outlined.
- A search of the Vault finds Notes and files by name or folder, the best name first (`foundNotes`, `src/renderer/src/dm/vaultSections.ts`); what it finds takes the place of
  the tree, with the same actions, and New Note ends it. Their text is searched only by Search all.
- A move or delete in the tree first saves what is typed in the Item windows, so nothing is lost
  (`src/renderer/src/dm/NotesSection.tsx:255`, `:269`; `saveNotes`, `src/renderer/src/dm/ItemWindows.tsx:199`). A window follows its Note, and the others
  read theirs again, as main has rewritten the links in them (`noteMoved`, `:207`).
- How its text looks (#406): `src/renderer/src/dm/livePreview.ts` marks the lines (headings, `:279`; the small gap under
  one, in a quote too, `isGap`, `:149`; list items set in by their marks' room, `listItemLook`, `:203`) and
  `src/renderer/src/dm/styles.css` (`.note-live`, `:937`; its font, `:944`) draws them. Only the look: the file's text is never changed for it, so
  the gap is still a blank line and ↑/↓ stop at it (`ontoGap`, `livePreview.ts:163`). A window under 370 px has smaller text
  (`styles.css:945`), by the `note-window` container that each window showing a Note must be (`:943`).
- Line ends (#490): the editor holds LF only, and what it saves gets the kind of the file's first line break on every line (`withLineEndingsOf`, `livePreview.ts:47`,
  used in `src/renderer/src/dm/NoteView.tsx:140`). So a CRLF Note stays CRLF, and a file that mixes both gets one kind at its first edit. Opened and saved without
  typing, any file stays as it is.
- The frame of an Item window with a Note or an image (#408): `WindowFrame` (`src/renderer/src/dm/WindowFrame.tsx:20`) gives it a `plain` title bar, which
  `.plain-bar` (`src/renderer/src/dm/styles.css:1102`) draws as one line without a border: the folder where there is room for it whole (`:1112`), the name, and only
  the buttons that can be used (`src/renderer/src/dm/ItemWindows.tsx:348`, `:364`), faint until the pointer or the focus is in the window (`styles.css:1103`). Any part of it but a
  button drags the window (`src/renderer/src/dm/FloatingBox.tsx:83`).
- A Note's text scrolls between that and the formatting bar (`src/renderer/src/dm/FormatBar.tsx:26`), one row along the bottom of its window
  (`src/renderer/src/dm/NoteView.tsx:238`; `styles.css:1034`). The bar's menus open upwards (`styles.css:1042`) in the browser's top layer (`onTop`, `FormatBar.tsx:54`),
  so no window or panel cuts them off; whatever opens over the page closes them, or they would lie on top of it (`useCloseUnder`, `src/renderer/src/dm/dialogs.tsx:22`).
  Under 370 px the bar leaves out Image, Table and Code (`.format-wide`, `styles.css:1036`), which stay in the / menu.
- "Type / for more" on the empty line with the cursor (#408) is a class on that line (`slashHint`, `src/renderer/src/dm/noteCommands.ts:186`) and text the
  style sheet draws (`styles.css:955`): never in the Note, so never saved.
- Tables: `src/core/noteTables.ts`.

Citations: `src/main/notesStore.ts:20`, `:24`, `:31`, `:41`, `:106`, `:174`, `:202`, `:225`; `src/core/session/state.ts:292`;
`src/core/session/index.ts:1107`; `src/main/index.ts:421`, `:663`, `:672`, `:732`, `:749`.

## Connected to

- **owns:** the files.
- **owned-by:** the DM's disk; the [Project](../project/project.md) holds only the folder's path.
- **joins:** [Story Board](story-board.md), [Note Pin](note-pin.md), [Handout](handout.md), [Embed and Link](embed-and-link.md).
- **looks-like-but-is-not:** a [Library](../library/library.md) entry.

## If you change this

- **Hits:** `src/main/notesStore.ts` path guards (security), the notes IPC channels in `src/shared/api.ts`,
  the Folders page of Settings (`src/renderer/src/dm/settingsPages.tsx`), `src/renderer/src/dm/NotesSection.tsx`, `NoteView.tsx`, `FormatBar.tsx`, `noteCommands.ts`, `ItemWindows.tsx`, `itemWindowList.ts`, `src/main/notesStore.test.ts`,
  `e2e/vaultNotes.spec.ts`, `e2e/notesTree.spec.ts`, `e2e/noteFiles.spec.ts`, `e2e/itemWindows.spec.ts`, `e2e/noteText.spec.ts`, `e2e/noteLineEnds.spec.ts`, `e2e/noteFrame.spec.ts`, `e2e/formatBar.spec.ts`.
- **Does not hit:** the Project file's format (only paths are saved: the folder's, those of Note Pins and of the Notes open in Item windows, #401); a change of the text's look does not reach
  [Handouts](handout.md), which have their own (`src/renderer/src/render/handoutCard.ts:34`).

## Surfaces

| Surface | Role |
|---|---|
| DM View | the Vault window's Notes section, Item windows with the editor |
| the Notes folder | also edited by Obsidian or any editor |

## See

- Source: [`src/main/notesStore.ts`](../../../../src/main/notesStore.ts)
