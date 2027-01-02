---
type: object
cluster: notes
universe: live
status: verified: 2027-01-02 da906386
title: Notion import
entity: src/main/notionImport/index.ts
description: "Copies a Notion Markdown & CSV export into a folder of the Notes folder, as Notes with working links, images and callouts, databases as tables, and updates them on the next import (#289)."
---

# Notion import

The DM picks the zip Notion exported; its pages become Notes in a folder of the Notes folder, named after the export's
top page (`Notion` when there are several). Importing again updates that folder, also when the DM renamed or moved it, and asks only about Notes changed on both
sides. Spec: #289.

## Why this shape

One step per file in `src/main/notionImport/`: read the export into entries, plan the Notes (page id to path) and files,
match them to what the DM has, convert each page's text, compare, write. A page's 32-hex id is the only thing that stays
the same between exports, so everything is keyed by it. The zip is read from disk a piece at a time, as an export can be
GBs, and every file in it is checked before the first Note is written.

Links are found by id and written from a map of id to the Note's path that the caller gives, not from the export's own
paths: a Note may since have been renamed or moved. A name any other file in the Notes folder has too gets its folder in
front. So a link's text can change without a change in Notion, when the DM adds or moves a file of that name. That is why
Notion's side is compared by `notion-source`, made with every link by its target's id, and never by the Note's text.

The DM's text comes first. Nothing is written while a Note changed on both sides waits for a choice, so Cancel is free.
Applying the choices looks at the folder afresh, and a choice counts only for the bytes the DM was asked about: a Note
edited since is asked about again. Writing is all or nothing: the old Notes wait in a hidden `.notion-import-…` folder,
each Note is checked once more right before it is written (the DM can go on editing meanwhile), and a failure puts them
all back and removes only what the import made. If a Note can't be put back, that folder stays and the error names it.
No image or attachment is ever overwritten. A folder of the same name without imported Notes is refused.

Quitting, and restarting to update, stops a running import, which puts everything back before the app closes. A crash, a
power cut or Windows shutting down can't be undone: the Notes written so far stay, the old ones are in the
`.notion-import-…` folder, and importing again brings in the missing Notes. It does not bring in an image missing from a
Note that is there, as it can't tell that from one the DM deleted.

A new page can have the title of an older one, and a link by name then opens whichever Note is nearer. So an import that
adds such a name puts the folder in front of the older links to it, in the imported Notes whose text stays the DM's; the
rest of the Note stays byte for byte. The DM's own Notes, without `notion-id`, are never written.

A database is a table (CSV) and a folder with a page per row, and the table's rows carry no ids. So a row finds its page by
name, and rows of one name by their other properties. A row page's `Key: value` lines count as properties only under its
heading, for a column of the database in which that row has a value: anything else is the page's own text.

## Shape

- `importNotionExport` runs the steps and reports progress. It answers a summary, or the conflicts with `resolve` and
  `cancel`; its temporary folder stays until one of those.
- `readExport`: every file of the export, all `Part-N` zips as one. Pages and database tables are in memory; any other
  file is only on disk (`ExportFile`), and is hashed and copied a piece at a time. A gap in the part numbers is refused,
  naming the part; a missing last part can't be noticed.
- `listZip`, `storedZip`, `unpack`: a zip on disk, Zip64 included. Why finding the files is not left to fflate's `Unzip`
  is written in `zipFile.ts`.
- `importFolder`: the folder with the Note of the export's top page, by `notion-id`; else the one with its name. As the DM
  may have moved that one Note, it is the folder that holds most of the export's pages. A sub-page exported on its own
  gets a folder of its own.
- `matchNotes`: each page's final path, by `notion-id` anywhere in the import's folder, and the Notes whose page is gone.
  A new page goes beside its parent. A page whose Note the DM deleted or moved out of the folder is new again.
- `matchFiles`: a file with the same content is used where it is; one the DM replaced stays while the page's files are
  the same in Notion; one replaced in Notion comes in as `name (2)`. Only files of a page that is written are copied.
- `linkTargets`: Notion id of a page or database, or a file's path in the export, to the name in `[[…]]`.
- `noteConverter`: what a planned Note says: a page through `convertPage`, a database as its heading (or its own page's
  text) with the table under it, a row with its properties for the front matter.
- `readDatabase`: the columns, the rows with their pages, and each row page split into properties and text. `readCsv`: the
  CSV's cells. `X_all.csv` has every property; `X.csv`, the current view, counts only when there is no other.
- `propertyLines`: a row's property named like one of the import's own keys becomes `notion-id (2)`, so those stay.
- `convertPage`: page links to `[[…]]`, images and attachments to `![[…]]`, a missing target to plain text, `<aside>` to
  `> [!note]`. Code, web links and other HTML stay as exported. `convertValue`: the same for a property's value, where a
  relation is `Title (address)`.
- `pageSource`: the `notion-source` stamp, a hash of the page and one of its files' contents.
- `noteHash`: the Note's text without its `notion-hash` and `notion-source` lines; equal to `notion-hash` while nobody
  changed the Note.
- `relinked`: the new `notion-hash` when the app (`NotesStore.move`) or an import (`keepLinks`) rewrites links in a Note
  nobody edited, so that doesn't count as the DM's change. Links another program rewrote after a rename can.
- `compareNotes`: which side changed. Keep mine and Keep
  both give the DM's Note Notion's stamps, so the same export does not ask again; Keep both's `Title (Notion).md` has no
  `notion-id`: it is the DM's own Note.
- Images and attachments go in the page's folder, beside its sub-pages.
- `splitId`, `pageId`, `databaseId`, `cleanName`: an export's names (`Title <id>.md`) and the names Notes get.
- Channel `notes:import-notion` answers a `NotionImportResult`; main shows the file dialog and keeps a waiting import,
  which `notes:resolve-notion-import` finishes or drops. Channel `notes:notion-progress` tells the import box how far it is.

Citations: `src/main/notionImport/index.ts:49`, `readExport.ts:37`, `zipFile.ts:56`, `planNotes.ts:51`,
`importFolder.ts:9`, `matchNotes.ts:43`, `matchFiles.ts:26`, `linkTargets.ts:17`, `convertNotes.ts:15`,
`convertPage.ts:11`, `readDatabase.ts:30`, `pageSource.ts:18`, `stamp.ts:13`, `:37`, `:46`, `:58`, `:73`, `:79`,
`compareNotes.ts:44`, `keepLinks.ts:13`, `writeNotes.ts:29`, `names.ts:4`, `:18`, `:21`, `:38`; `src/main/index.ts:674`,
`:751`, `:765`, `:1088`;
`src/shared/api.ts:383`, `:388`, `:497`, `:498`.

## Connected to

- **owns:** the front matter `notion-id`, `notion-hash` and `notion-source` of the Notes it writes.
- **owned-by:** [Note and Notes folder](note.md): it writes Notes and files through `NotesStore`; only the backup, and
  putting things back after a failure, go straight to disk (`writeNotes.ts`).
- **joins:** nothing.
- **looks-like-but-is-not:** a live link to Notion; the [Library import](../../processes/library-import.md).

## If you change this

- **Hits:** `src/main/notionImport/notionImport.test.ts`, `databases.test.ts`, `reimport.test.ts`, `readExport.test.ts`,
  `src/renderer/src/dm/NotionImportDialog.tsx`, `NotionConflicts.tsx` (the conflict list), `src/renderer/src/dm/App.tsx` (holds the box),
  `src/renderer/src/dm/NotesSection.tsx` (its menu), `src/renderer/src/dm/livePreview.ts` (shows `![[file.pdf]]` as a link),
  `e2e/notionImport.spec.ts`, `e2e/notionReimport.spec.ts`, `NotesStore.move` (`relinked`). A change to what `noteHash` covers makes every Note imported
  before look changed by the DM; one to what `noteConverter` makes of a page makes it look changed in Notion.
- **Does not hit:** the Project file; Notes the import did not write.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Import from Notion… in the Notes tree's menu, the import box, aside at the bottom while it imports |
| the Notes folder | the imported Notes |

## See

- Source: [`src/main/notionImport/index.ts`](../../../../src/main/notionImport/index.ts)
- Word: `GLOSSARY.md`, Notion import. Export format: `docs/research/notion-export.md` on branch `research/notion-export`.
