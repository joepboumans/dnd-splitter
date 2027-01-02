---
type: object
cluster: library
universe: live
status: verified: 2027-01-01 cd6294ca
title: Library
entity: src/main/libraryStore.ts
description: "The DM's app-wide store of Stat Blocks, Spells, Lair Actions and more (ADR-0011)."
---

# Library

The DM's app-wide store, outside any Project: a folder holding `library.json`, `images/`, `condition-icons/` and
`marker-textures/`.
Read and written by `LibraryStore` in main; the file's rules live in `src/core/library.ts` and its siblings.

## Why this shape

Its own versioned JSON format (ADR-0011), so outside formats come and go through converters without touching it.
Parsing is lenient per entry: one bad Stat Block is reported and skipped, never hiding the others; a newer
`schemaVersion` refuses the whole file. Every edit takes the file text and returns new text, keeping unknown fields,
so a hand-edited file survives. Opening a Project adds what the Library lacks (ADR-0036); importing a Character Sheet asks about its spells (ADR-0041).

## Shape

- `library.json`: `schemaVersion` (1), `statBlocks`, `spells`, `lairActions`, `featureTemplates`, `customConditions`,
  `fiveEIcons`, `markerTextures` (full format: [`docs/library-schema.md`](../../../library-schema.md)).
- `parseLibrary` → statBlocks, spells and per-entry errors, or one whole-file error.
- `LibraryStore`: `load`, `apply(command)`, add / update / delete per kind, `importFiles`, `exportFile`,
  `takeInProject` and `resolveClashes` (Project intake), `sheetSpellQuestions` and `settleSheetSpells` (an imported sheet's spells, #488), images, Condition Icons and Marker Textures.
- Folder: `settings.libraryFolder`; the default is the app's own folder, seeded with `src/core/sampleLibrary.json`. The DM
  picks it in the Vault window's Import and export (`LibraryFolder`, `src/renderer/src/dm/LibraryTransfer.tsx`) or on the Folders page of Settings (`src/renderer/src/dm/settingsPages.tsx:8`),
  which also opens it (`dm:open-folder`, `src/main/index.ts:884`). Both go through `chooseLibraryFolder` (`src/renderer/src/dm/App.tsx:471`), which first
  asks about unsaved edits in the Item windows with a Library item, a new one too.
- In the DM View: `useLibrary` (`src/renderer/src/dm/useLibrary.ts`) holds it once for the Vault window and the Item windows, and
  `LibraryWindowBox` (`src/renderer/src/dm/LibraryWindow.tsx`) shows the card or the editor of an item of each kind (#398).
- Import cycle: `library.ts` ↔ `libraryLairActions.ts`.
- Filters and search: `searchStatBlocks`, `byNameMatch`, `filterStatBlocks`, `LibraryFilters` (ADR-0023), used
  through `vaultGroups` (`src/renderer/src/dm/vaultSections.ts`), by the Vault window (#397), which shows `LibraryFiltersPanel.tsx`; `App`
  holds the filters in memory.

Citations: `src/core/library.ts:16`, `:17`, `:120`, `:141`, `:555`, `:601`, `:861`; `src/main/libraryStore.ts:86`, `:93`,
`:107`, `:218`, `:392`, `:430`, `:595`; `src/main/index.ts:658`, `:670`, `:690`, `:1004`; `src/core/libraryMarkerTextures.ts:31`, `:41`.

## Connected to

- **owns:** [Stat Block](stat-block.md)s, [Spell](spell.md)s, [Feature Template](feature-template.md)s, Lair Actions lists,
  [Custom Condition](../combat/custom-condition.md)s, [Condition Icon](condition-icon.md)s, [Marker Texture](../effects/marker-texture.md)s: chosen built-in ones, uploads, kept uploads and defaults put back.
- **owned-by:** the DM's computer (settings), not a Project.
- **joins:** [Converter](converter.md) (imports, exports), [Project](../project/project.md) (intake on open, copies on place).
- **looks-like-but-is-not:** a [Project file](../project/project-file.md).

## If you change this

- **Hits:** `docs/library-schema.md` and `LIBRARY_SCHEMA_VERSION` for a shape change, `src/main/libraryStore.ts`, the
  `library:*` IPC channels (`src/shared/api.ts`), `src/renderer/src/dm/LibraryWindow.tsx`, `LibraryTransfer.tsx`, `settingsPages.tsx` (its folder),
  what the Vault window lists (`src/core/libraryRefs.ts`, `src/renderer/src/dm/vaultSections.ts`),
  `src/core/library.test.ts`,
  `src/main/libraryStore.test.ts`.
- **Does not hit:** placed Tokens, which keep their own Stat Block copies. It does reach open Projects through
  Condition Icons and Marker Textures: the Library's win over the Project's (`useLibraryArt`, `src/main/index.ts:709`).

## Surfaces

| Surface | Role |
|---|---|
| DM View | Vault window (lists, new items, imports, exports), Item windows (cards and editors), Settings (its folder) |
| the Library folder | read and written by main; the DM may edit it by hand |
| outside: hand edits | unknown fields are kept; a newer `schemaVersion` refuses the file |

## See

- Source: [`src/core/library.ts`](../../../../src/core/library.ts)
- As built: [`docs/library-schema.md`](../../../library-schema.md), [ADR-0011](../../../adr/0011-own-library-schema.md)
