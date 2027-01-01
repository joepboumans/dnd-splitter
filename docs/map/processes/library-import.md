---
type: process
status: verified: 2027-01-01 5222f491
title: Library import
description: "Stat Blocks and Spells into the Library: from files, from Open5e, from an opened Project, and from a Character Sheet."
consumes: [../objects/library/converter.md, ../objects/project/project.md, ../objects/combat/character-sheet.md]
produces: [../objects/library/library.md, ../objects/library/stat-block.md, ../objects/library/spell.md]
---

# Library import

Four ways into the Library: outside files through a Converter, Open5e from the web, intake when a Project opens, and the spells of a PC's Character
Sheet, which only come in when the DM says so.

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
   (`src/main/libraryStore.ts:574`, `:597`; `src/core/library.ts:773`, `:1114`; `src/core/spellFill.ts:21`).
2. Open5e: `listOpen5eDocuments`, `downloadOpen5eCreatures` / `Spells` with main's `net.fetch`, then as files
   (`src/core/open5eWeb.ts:150`, `:167`).
3. Project intake: `takeInLibrary(opened)` → `Session.libraryItems()` → `LibraryStore.takeInProject` → `projectIntake`;
   clashes wait for `resolveClashes` (`src/main/index.ts:672`; `src/main/libraryStore.ts:390`, `:428`; `src/core/library.ts:849`).
4. The DM View gets `library:intake` and shows Resolve duplicates (`src/main/index.ts:684`).
5. A Character Sheet's spells: `importSheet` → `SheetSpellAsking.imported` → `LibraryStore.sheetSpellQuestions` → `sheet:spells`; the DM's choices come back by
   `sheet:answer-spells` → `SheetSpellAsking.answer` → `LibraryStore.settleSheetSpells`, one write, and `rememberSpellAnswers` keeps them with the PC
   (`src/main/index.ts:1036`, `:1068`; `src/main/sheetSpellAsking.ts:36`, `:58`; `src/main/libraryStore.ts:450`, `:460`; `src/core/sheetSpellIntake.ts:68`, `:204`).

## If you change this

- **Hits:** `src/main/libraryStore.ts`, the duplicate rule (`sameStatBlock`, `fillsIn`, `sameWhereBothSay`), `ImportReport`,
  `src/renderer/src/dm/LibraryTransfer.tsx`, `importReport.ts`, `ResolveDuplicates.tsx`, `src/core/libraryIntake.test.ts`, `src/core/librarySpells.test.ts`; for a sheet's
  spells see [Character Sheet](../objects/combat/character-sheet.md).
- **Does not hit:** the opened Project's state; only its Condition Icons and Marker Textures give way to the Library's afterwards.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Import, Open5e dialog, Resolve duplicates, Add spells to the Library |
| the web | Open5e API |

## See

- Objects: [Converter](../objects/library/converter.md), [Library](../objects/library/library.md), [Custom Condition](../objects/combat/custom-condition.md)
- Source: [`src/main/libraryStore.ts`](../../../src/main/libraryStore.ts)
- As built: [ADR-0036](../../adr/0036-opening-a-project-adds-its-stat-blocks-to-the-library.md), [ADR-0041](../../adr/0041-one-source-of-truth-for-spells.md)
