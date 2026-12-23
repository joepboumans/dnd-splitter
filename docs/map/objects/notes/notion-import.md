---
type: object
cluster: notes
universe: live
status: verified: 2026-12-23 8e06de0
title: Notion import
entity: src/main/notionImport/index.ts
description: "Copies a Notion Markdown & CSV export into a folder of the Notes folder, as Notes, and updates them on the next import (#289)."
---

# Notion import

The DM picks the zip Notion exported; its pages become Notes in a folder of the Notes folder, named after the
export's top page (`Notion` when there are several). Importing again updates that folder, and asks only about Notes
changed on both sides. Spec: #289.

## Why this shape

One step per file in `src/main/notionImport/`: read the export into entries, plan the Notes (page id to path), match
them to the DM's Notes, convert each page's text, compare, write. A page's 32-hex id is the only thing that stays the same between exports, so everything is
keyed by it. Every final path is known before the first page is converted, so links can point at a Note the DM moved.

The DM's text comes first. Nothing is written while a Note changed on both sides waits for a choice, so Cancel is free.
Applying the choices looks at the folder afresh, and a choice counts only for the bytes the DM was asked about: a Note
edited since is asked about again. Writing is all or nothing: the old Notes wait in a hidden `.notion-import-…` folder,
each Note is checked once more right before it is written, and a failure puts them all back. If one can't be put back,
that folder stays and the error names it. A folder of the same name without imported Notes is refused.

## Shape

- `importNotionExport` runs the steps: `readExport`, `planNotes`, `matchNotes`, `convertPage` and `stampNote`,
  `compareNotes`, `writeNotes`. It answers a summary, or the conflicts with a `resolve` to go on.
- `matchNotes`: each page's final path (`path`), and the Notes whose page is gone. A new page goes beside its parent.
- `compareNotes`: Notion's side is changed when the converted text's hash is not `notion-hash`; the DM's side when the
  Note's own hash is not. Links the app rewrote after a move don't count as a change.
- `splitId`, `pageId`, `cleanName`: an export's names (`Title <id>.md`) and the names Notes get.
- `noteHash`: the Note's text without its `notion-hash` line; equal to `notion-hash` while nobody changed the Note.
  Keep mine and Keep both set `notion-hash` to Notion's text, so the same export does not ask again. Keep both's
  `Title (Notion).md` has no `notion-id`: it is the DM's own Note.
- Channel `notes:import-notion` answers a `NotionImportResult`; main shows the file dialog and keeps a waiting import, which
  `notes:resolve-notion-import` finishes or drops.

Citations: `src/main/notionImport/readExport.ts:18`, `planNotes.ts:22`, `matchNotes.ts:39`, `convertPage.ts:2`,
`stamp.ts:7`, `:13`, `:19`, `:27`, `compareNotes.ts:25`, `writeNotes.ts:16`, `names.ts:4`, `:10`, `:16`;
`src/main/index.ts:775`, `:780`; `src/shared/api.ts:341`, `:346`, `:435`.

## Connected to

- **owns:** the front matter `notion-id` and `notion-hash` of the Notes it writes.
- **owned-by:** [Note and Notes folder](note.md): it writes only through `NotesStore`.
- **joins:** nothing.
- **looks-like-but-is-not:** a live link to Notion; the [Library import](../../processes/library-import.md).

## If you change this

- **Hits:** `src/main/notionImport/notionImport.test.ts` and `reimport.test.ts`,
  `src/renderer/src/dm/NotionImportDialog.tsx`, `NotionConflicts.tsx` (the conflict list), `NotesTree.tsx` (its menu),
  `e2e/notionImport.spec.ts`, `e2e/notionReimport.spec.ts`. A change to what `noteHash` covers makes
  every Note imported before look changed by the DM.
- **Does not hit:** the Project file; Notes the import did not write.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | Import from Notion… in the Notes tree's menu, the import box with its conflict list |
| the Notes folder | the imported Notes |

## See

- Source: [`src/main/notionImport/index.ts`](../../../../src/main/notionImport/index.ts)
- Word: `GLOSSARY.md`, Notion import. Export format: `docs/research/notion-export.md` on branch `research/notion-export`.
