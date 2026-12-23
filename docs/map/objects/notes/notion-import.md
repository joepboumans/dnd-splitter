---
type: object
cluster: notes
universe: live
status: verified: 2026-12-23 cb96754
title: Notion import
entity: src/main/notionImport/index.ts
description: "Copies a Notion Markdown & CSV export into a new folder of the Notes folder, as Notes (#289)."
---

# Notion import

The DM picks the zip Notion exported; its pages become Notes in a new folder of the Notes folder, named after the
export's top page (`Notion` when there are several). Spec: #289.

## Why this shape

One step per file in `src/main/notionImport/`: read the export into entries, plan the Notes (page id to path), convert
each page's text, write. A page's 32-hex id is the only thing that stays the same between exports, so everything is
keyed by it. Writing is all or nothing: a folder that is already there is refused, and a failed write takes the new
folder away again. Importing the same pages again is refused for the same reason.

## Shape

- `importNotionExport` runs the steps: `readExport`, `planNotes`, `convertPage` and `stampNote`, `writeNotes`.
- `splitId`, `pageId`, `cleanName`: an export's names (`Title <id>.md`) and the names Notes get.
- `noteHash`: the Note's text without its `notion-hash` line; equal to `notion-hash` while nobody changed the Note.
- Channel `notes:import-notion` answers a `NotionImportSummary`; main shows the file dialog.

Citations: `src/main/notionImport/readExport.ts:18`, `planNotes.ts:22`, `convertPage.ts:2`, `stamp.ts:7`, `:13`,
`writeNotes.ts:9`, `names.ts:4`, `:10`, `:16`; `src/main/index.ts:767`; `src/shared/api.ts:319`, `:408`.

## Connected to

- **owns:** the front matter `notion-id` and `notion-hash` of the Notes it writes.
- **owned-by:** [Note and Notes folder](note.md): it writes only through `NotesStore`.
- **joins:** nothing.
- **looks-like-but-is-not:** a live link to Notion; the [Library import](../../processes/library-import.md).

## If you change this

- **Hits:** `src/main/notionImport/notionImport.test.ts`, `src/renderer/src/dm/NotionImportDialog.tsx`,
  `src/renderer/src/dm/NotesTree.tsx` (its menu), `e2e/notionImport.spec.ts`. A change to what `noteHash` covers makes
  every Note imported before look changed by the DM.
- **Does not hit:** the Project file; Notes the import did not write.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | Import from Notion… in the Notes tree's menu, the import box |
| the Notes folder | the imported Notes |

## See

- Source: [`src/main/notionImport/index.ts`](../../../../src/main/notionImport/index.ts)
- Word: `GLOSSARY.md`, Notion import. Export format: `docs/research/notion-export.md` on branch `research/notion-export`.
