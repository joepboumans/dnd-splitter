---
type: object
cluster: library
universe: live
status: verified: 2026-12-21 fe485e2
title: Converter
entity: src/core/converters/converter.ts
description: "Reads and writes 5etools, Open5e and Improved Initiative files for the Library (ADR-0020, 0021)."
---

# Converter

A pure translator between an outside format and the Library's Stat Blocks and Spells (`LibraryConverter`). Three
exist: 5etools, Open5e and Improved Initiative.

## Why this shape

All of a format's quirks stay inside its converter; the Library, IPC and UI see only this interface (ADR-0011).
Text in, entries and a per-entry report out, so one bad entry is explained and the rest still import. Several files
import at once, are all converted first, and `library.json` is written once under the duplicate rule (ADR-0020).
Open5e can also be read straight from the web (ADR-0021).

## Shape

- `LibraryConverter`: `id`, `name`, `extensions`, `importFile(text)`, `exportFile(statBlocks, spells)`.
- `ConvertedEntry` (statBlock, spell or skipped, with notes), `ImportReport`, `FileImportReport`, `NO_AREA`.
- `CONVERTERS`, `converterById`; a new format is added there.
- Web: `listOpen5eDocuments`, `downloadOpen5eCreatures`, `downloadOpen5eSpells` (`src/core/open5eWeb.ts`).
- In main: `LibraryStore.importFiles`, `importConverted`, `exportFile`.

Citations: `src/core/converters/converter.ts:1`, `:9`, `:33`, `:42`, `:59`; `src/core/converters/index.ts:9`, `:11`;
`src/core/open5eWeb.ts:150`, `:167`; `src/main/libraryStore.ts:482`, `:505`, `:545`.

## Connected to

- **owns:** nothing.
- **owned-by:** `CONVERTERS`.
- **joins:** [Stat Block](stat-block.md), [Spell](spell.md), [Library](library.md).
- **looks-like-but-is-not:** Project intake (`projectIntake`), which copies from a Project, not a file format.

## If you change this

- **Hits:** the converter's own `*.test.ts` (`src/core/converters/`), `src/renderer/src/dm/LibraryTransfer.tsx`,
  `Open5eImportDialog.tsx`, `src/core/open5eWeb.test.ts`.
- **Does not hit:** the other converters or `library.json`'s shape.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | Import and Export, Open5e dialog |
| the web | Open5e API, read only |

## See

- Source: [`src/core/converters/converter.ts`](../../../../src/core/converters/converter.ts)
- As built: [ADR-0020](../../../adr/0020-import-several-files-and-skip-identical.md), [ADR-0021](../../../adr/0021-import-from-open5e-on-the-web.md)
