---
type: object
cluster: library
universe: live
status: verified: 2027-01-01 5222f491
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
An export loses no detail of a Spell: what the format has no field for goes in words that the same converter's import reads back (ADR-0041).

## Shape

- `LibraryConverter`: `id`, `name`, `extensions`, `importFile(text)`, `exportFile(statBlocks, spells)`.
- `ConvertedEntry` (statBlock, spell or skipped, with notes), `ImportReport`, `FileImportReport`. The report has a list of what was added, of the Spells
  that were filled in (`filledIn`, with which details), and of what was skipped, where `duplicate` tells one already there from one that gave its source.
- `CONVERTERS`, `converterById`; a new format is added there.
- Web: `listOpen5eDocuments`, `downloadOpen5eCreatures`, `downloadOpen5eSpells` (`src/core/open5eWeb.ts`).
- In main: `LibraryStore.importFiles`, `importConverted`, `exportFile`.

- Shared by the three for Spells: `src/core/spellImport.ts` (`spellFromFacts` in; `spellAreaWords`, `areaFromWords`, `takenOn`, `misread`, `lineWidthNote` out).

Citations: `src/core/converters/converter.ts:11`, `:26`, `:31`, `:38`, `:51`, `:65`; `src/core/converters/index.ts:9`, `:11`;
`src/core/open5eWeb.ts:150`, `:167`; `src/main/libraryStore.ts:596`, `:619`, `:659`;
`src/core/spellImport.ts:65`, `:86`, `:92`, `:105`, `:112`, `:118`.

## Connected to

- **owns:** nothing.
- **owned-by:** `CONVERTERS`.
- **joins:** [Stat Block](stat-block.md), [Spell](spell.md), [Library](library.md).
- **looks-like-but-is-not:** Project intake (`projectIntake`), which copies from a Project, not a file format.

## If you change this

- **Hits:** the converter's own `*.test.ts` and `spellRoundTrip.test.ts` (`src/core/converters/`), `src/renderer/src/dm/LibraryTransfer.tsx`,
  `Open5eImportDialog.tsx`, `importReport.ts`, `src/core/open5eWeb.test.ts`, `e2e/spellImport.spec.ts`.
- **Does not hit:** the other converters or `library.json`'s shape.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Import and Export, Open5e dialog |
| the web | Open5e API, read only |

## See

- Source: [`src/core/converters/converter.ts`](../../../../src/core/converters/converter.ts)
- As built: [ADR-0020](../../../adr/0020-import-several-files-and-skip-identical.md), [ADR-0021](../../../adr/0021-import-from-open5e-on-the-web.md),
  [ADR-0028](../../../adr/0028-importing-and-exporting-spells.md), [ADR-0041](../../../adr/0041-one-source-of-truth-for-spells.md)
