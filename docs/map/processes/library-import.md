---
type: process
status: verified: 2027-01-01 5222f491
title: Library import
description: "Stat Blocks and Spells into the Library: from files, from Open5e, and from an opened Project."
consumes: [../objects/library/converter.md, ../objects/project/project.md]
produces: [../objects/library/library.md, ../objects/library/stat-block.md, ../objects/library/spell.md]
---

# Library import

Three ways into the Library: outside files through a Converter, Open5e from the web, and intake when a Project opens.

## Input → Movement → Output

Files, a downloaded Open5e document, or an opened Project's items. Each is turned into Stat Blocks, Spells, Lair
Actions and Custom Conditions and added under the duplicate rule. Output: one write of `library.json` (plus images)
and a report for the DM.

## Why this shape

Everything converts first and `library.json` is written once, so a bad file never leaves a half import (ADR-0020).
Identical entries are skipped, filling in a missing `source` (ADR-0023). A Spell that says the same as the Library's fills in the details and text
that one lacks, and is skipped only when it tells nothing new (ADR-0041). Project intake adds what the Library lacks
without asking and holds clashes for the DM to resolve (ADR-0036); an unusable Library never stops a Project opening.

## Steps

1. Files: `LibraryStore.importFiles(converter, files)` → `importConverted` → `importStatBlocks` / `importSpells`
   (`src/main/libraryStore.ts:574`, `:597`; `src/core/library.ts:772`, `:1113`; `src/core/spellFill.ts:21`).
2. Open5e: `listOpen5eDocuments`, `downloadOpen5eCreatures` / `Spells` with main's `net.fetch`, then as files
   (`src/core/open5eWeb.ts:150`, `:167`).
3. Project intake: `takeInLibrary(opened)` → `Session.libraryItems()` → `LibraryStore.takeInProject` → `projectIntake`;
   clashes wait for `resolveClashes` (`src/main/index.ts:688`; `src/main/libraryStore.ts:390`, `:428`; `src/core/library.ts:848`).
4. The DM View gets `library:intake` and shows Resolve duplicates (`src/main/index.ts:700`).

## If you change this

- **Hits:** `src/main/libraryStore.ts`, the duplicate rule (`sameStatBlock`, `fillsIn`, `sameWhereBothSay`), `ImportReport`,
  `src/renderer/src/dm/LibraryTransfer.tsx`, `importReport.ts`, `ResolveDuplicates.tsx`, `src/core/libraryIntake.test.ts`, `src/core/librarySpells.test.ts`.
- **Does not hit:** the opened Project's state; only its Condition Icons and Marker Textures give way to the Library's afterwards.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Import, Open5e dialog, Resolve duplicates |
| the web | Open5e API |

## See

- Objects: [Converter](../objects/library/converter.md), [Library](../objects/library/library.md), [Custom Condition](../objects/combat/custom-condition.md)
- Source: [`src/main/libraryStore.ts`](../../../src/main/libraryStore.ts)
- As built: [ADR-0036](../../adr/0036-opening-a-project-adds-its-stat-blocks-to-the-library.md)
