---
type: object
cluster: library
universe: live
status: verified: 2026-12-23 bcde957
title: Stat Block
entity: src/core/library.ts
description: "A creature's numbers and Features; Tokens are placed from one."
---

# Stat Block

A creature's numbers and Features (`StatBlock`), kept in the Library; a [Token](../tokens/token.md) is placed from one.

## Why this shape

Close to a printed stat block, so converters map onto it and the DM reads it as written: `speed` and detail lines stay
text. Features are grouped by section (traits, actions, bonus actions, reactions, legendary, lair). A Project keeps
its own copy per placed Token (`ProjectStatBlock`, without the Library image path), so Library edits never change a
monster on the Map. Two Stat Blocks that are the same are an Identical Stat Block: an import skips one, filling in a
missing `source` (ADR-0020, ADR-0023).

## Shape

- `StatBlock`: `id`, `name`, `size`, `type`, `ac`, `hp`, `speed`, `abilities`, saves, skills, `legendaryActionsPerRound`,
  `initiativeBonus`, `colour`, `image` (Library path or URL to download), `text`, `source`, plus `FEATURE_SECTIONS`
  and `DETAIL_LINES`.
- `StatBlockFeature` may carry an `effect` (see [Spell area](../effects/spell-area.md)).
- `validateStatBlock`, `addStatBlocks`, `importStatBlocks` (`ImportOutcome`), `sameStatBlock`, `update` / `duplicate` /
  `deleteStatBlock`; `idFromName`, `freeId`.
- Image: downloaded, shrunk to 512 px WebP into `images/` (ADR-0012).
- Editor draft: `src/core/statBlockDraft.ts`.

Citations: `src/core/library.ts:26`, `:36`, `:52`, `:383`, `:582`, `:634`, `:709`, `:714`, `:733`, `:942`;
`src/core/session/state.ts:78`; `src/main/libraryStore.ts:155`, `:173`.

## Connected to

- **owns:** its Features and image.
- **owned-by:** [Library](library.md).
- **joins:** [Token](../tokens/token.md) (copy on place), [Converter](converter.md), [Feature Template](feature-template.md),
  [Lair Actions](../combat/lair-actions.md), [Health and Wounds](../combat/health-and-wounds.md) (max HP).
- **looks-like-but-is-not:** `ProjectStatBlock`, the frozen copy in a Project; a PC's [Character Sheet](../combat/character-sheet.md).

## If you change this

- **Hits:** [`docs/library-schema.md`](../../../library-schema.md), every [Converter](converter.md), `StatBlockView.tsx`, `QuickSearch.tsx`, `Vault.tsx` and the Stat Block
  editor, `sameStatBlock` (duplicate rule), saved Projects' `statBlocks`, `src/core/library.test.ts`.
- **Does not hit:** Tokens already placed.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Vault window (lists, opens and places it, also by dragging), Library drawer, Item windows, Details, editor, Search all (finds, opens and places it) |

## See

- Source: [`src/core/library.ts`](../../../../src/core/library.ts)
- As built: [ADR-0020](../../../adr/0020-import-several-files-and-skip-identical.md)
