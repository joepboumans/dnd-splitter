---
type: object
cluster: notes
universe: live
status: verified: 2026-12-23 cb96754
title: Notion import
entity: src/main/notionImport/index.ts
description: "Copies a Notion Markdown & CSV export into a new folder of the Notes folder, as Notes with working links, images and callouts (#289)."
---

# Notion import

The DM picks the zip Notion exported; its pages become Notes in a new folder of the Notes folder, named after the
export's top page (`Notion` when there are several). Spec: #289.

## Why this shape

One step per file in `src/main/notionImport/`: read the export into entries, plan the Notes (page id to path) and files,
convert each page's text, write. A page's 32-hex id is the only thing that stays the same between exports, so everything is
keyed by it. Writing is all or nothing: a folder that is already there is refused, and a failed write takes the new
folder away again. The zip is read from disk a piece at a time, as an export can be GBs, and every file in it is checked
before the first Note is written. Importing the same pages again is refused for the same reason.

Links are found by id and written from a map of id to the Note's path that the caller gives, not from the export's own
paths: a Note may since have been renamed or moved. A name any other file in the Notes folder has too gets its folder in
front. So a link's text can change without a change in Notion, when the DM adds or moves a file of that name.

## Shape

- `importNotionExport` runs the steps, reports progress and always removes its temporary folder: `readExport`,
  `planNotes`, `linkTargets`, `convertPage` and `stampNote`, `writeNotes`.
- `readExport`: every file of the export, all `Part-N` zips as one. Pages and database tables are in memory; any other
  file's `bytes` is read from the temporary folder each time it is asked for.
- `listZip`, `storedZip`, `unpack`: a zip on disk, Zip64 included. Why finding the files is not left to fflate's `Unzip`
  is written in `zipFile.ts`.
- `linkTargets`: Notion id, or a file's path in the export, to the name in `[[…]]`. Give it a database's id and links to
  its CSV work too.
- `convertPage`: page links to `[[…]]`, images and attachments to `![[…]]`, a missing target to plain text, `<aside>` to
  `> [!note]`. Code, web links and other HTML stay as exported.
- Images and attachments go in the page's folder, beside its sub-pages; a database's CSV files are skipped (#370).
- `splitId`, `pageId`, `isDatabase`, `cleanName`: an export's names (`Title <id>.md`) and the names Notes get.
- `noteHash`: the Note's text without its `notion-hash` line; equal to `notion-hash` while nobody changed the Note.
- Channel `notes:import-notion` answers a `NotionImportSummary`; main shows the file dialog. Channel
  `notes:notion-progress` tells the import box how far it is.

Citations: `src/main/notionImport/readExport.ts:27`, `zipFile.ts:56`, `planNotes.ts:35`, `linkTargets.ts:17`, `convertPage.ts:11`,
`stamp.ts:7`, `:13`, `writeNotes.ts:12`, `names.ts:4`, `:10`, `:13`, `:19`; `src/main/index.ts:767`;
`src/shared/api.ts:319`, `:410`.

## Connected to

- **owns:** the front matter `notion-id` and `notion-hash` of the Notes it writes.
- **owned-by:** [Note and Notes folder](note.md): it writes only through `NotesStore`.
- **joins:** nothing.
- **looks-like-but-is-not:** a live link to Notion; the [Library import](../../processes/library-import.md).

## If you change this

- **Hits:** `src/main/notionImport/notionImport.test.ts`, `readExport.test.ts`,
  `src/renderer/src/dm/NotionImportDialog.tsx`, `src/renderer/src/dm/App.tsx` (holds the box),
  `src/renderer/src/dm/NotesTree.tsx` (its menu), `src/renderer/src/dm/livePreview.ts` (shows `![[file.pdf]]` as a link),
  `e2e/notionImport.spec.ts`. A change to what `noteHash` covers makes every Note imported before look changed by the DM.
- **Does not hit:** the Project file; Notes the import did not write.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | Import from Notion… in the Notes tree's menu, the import box, aside at the bottom while it imports |
| the Notes folder | the imported Notes |

## See

- Source: [`src/main/notionImport/index.ts`](../../../../src/main/notionImport/index.ts)
- Word: `GLOSSARY.md`, Notion import. Export format: `docs/research/notion-export.md` on branch `research/notion-export`.
