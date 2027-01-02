---
type: object
cluster: notes
universe: live
status: verified: 2027-01-02 730a231b
title: Embed and Link
entity: src/core/noteLinks.ts
description: "Wikilinks, Markdown links, embeds, Link previews and Library references in a Note."
---

# Embed and Link

How a Note points elsewhere: Obsidian wikilinks and Markdown links (`src/core/noteLinks.ts`), Embeds and front
matter (`src/core/noteEmbeds.ts`, #312), and Library references (`src/core/libraryRefs.ts`).

## Why this shape

Obsidian's syntax, so the same folder works in both apps. Links resolve against every path in the Notes folder;
moving a file rewrites links to it (`rewriteLinks`), and in `.canvas` files also the cards and group backgrounds that
point at it (`rewriteBoardPaths`, `src/core/storyBoard.ts:191`; the links in a text card follow the same rules as a Note's).
Embeds nest at most `EMBED_DEPTH` (3) deep and stop on a loop.
A link to a Library name (Stat Block, Spell, Lair Actions, Condition) opens that entry.
A link to a [Story Board](story-board.md) must name `.canvas`, as in Obsidian, and shows without it (`shownTarget`). `![[Chapter 1.canvas]]` is that same link and not the board (`embedIsLink`),
as `![[...]]` is for every file that is no Note or image. A Handout leaves a link to a board out (#531).
In a table a link's `|` is written `\|`; its cell shows the link until the DM edits it (`src/renderer/src/dm/noteTables.ts`).

## Shape

- `NoteLink`, `WIKILINK`, `parseLinks`, `resolveLink`, `rewriteLinks`, `isImagePath`, `fileKind` (what a file opens as: every way to open one asks it), `linkKind` (the same for a link, also one to a file that is not there).
- `noteSection`, `noteFrom` (from a heading to the Note's end, for a card of a [Story Board](story-board.md)), `EMBED_DEPTH`, `embedStatus` (`show` / `loop` / `too deep`), `parseFrontMatter`.
- `LIBRARY_KINDS`, `libraryEntries`, `resolveLibraryRef`, `libraryRefName`.
- The `[[` list has Notes and Story Boards, the `![[` list Notes and images (`src/renderer/src/dm/noteCompletion.ts:75`).
- Safe names for links: `src/core/linkSafeName.ts`.
- An Embed and a Link preview keep their own text size, whatever the Note's is (#406): `.note-embed` and `.note-preview`
  in `src/renderer/src/dm/styles.css:1004`, `:1017`.

Citations: `src/core/noteLinks.ts:7`, `:28`, `:65`, `:118`, `:157`; `src/renderer/src/dm/noteRender.ts:62`; `src/core/noteEmbeds.ts:13`, `:34`, `:40`, `:69`;
`src/core/libraryRefs.ts:10`, `:21`, `:34`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Note](note.md) text.
- **joins:** [Library](../library/library.md) entries, other Notes, [Note and Notes folder](note.md) moves.
- **looks-like-but-is-not:** [Notion import](notion-import.md), which makes Notes from an export.

## If you change this

- **Hits:** `src/renderer/src/dm/noteRender.ts`, `src/renderer/src/dm/noteEmbeds.ts`, `noteCompletion.ts`, `NotesStore.move`, `src/core/storyBoard.ts`,
  `livePreview.ts`, `src/core/noteLinks.test.ts`, `e2e/noteEmbeds.spec.ts`, `e2e/storyBoardPins.spec.ts`, `e2e/embedWhileEditing.spec.ts`, `e2e/linkSafeNames.spec.ts`, `e2e/noteText.spec.ts`.
- **Does not hit:** Handouts already Sent.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Note view, Link previews, completion |
| Obsidian | the same syntax |

## See

- Source: [`src/core/noteLinks.ts`](../../../../src/core/noteLinks.ts)
