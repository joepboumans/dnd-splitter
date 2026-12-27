---
type: object
cluster: library
universe: live
status: verified: 2026-12-24 9305810
title: Spell
entity: src/core/spells.ts
description: "A Spell in the Library: search, custom, import and export (ADR-0022, 0028)."
---

# Spell

A named area with optional text (`Spell`): the built-in SRD spells plus the Library's own, placed as an Effect Marker.

## Why this shape

A Spell is a [Spell area](../effects/spell-area.md) with a name: same fields as a Feature's `effect` (ADR-0022). A
Library Spell with an SRD spell's name replaces it, so the DM can fix one. Spells travel with Stat Blocks through
converters (ADR-0028); one whose fields and text give no area is skipped (`NO_AREA`).

## Shape

- `Spell` (extends `FeatureEffect`): `id`, `name`, `text`, `source`, `concentration`, `texture` (its own [Marker Texture](../effects/marker-texture.md); the
  built-in Darkness and Fog Cloud have one too: `SPELL_DEFAULTS`, `src/core/areaEffects.ts:186`, through `defaultSpellTexture`, `:192`).
  In the file it may also be a default put back, which `Spell` leaves out; `updateSpell` writes that only when the edit says so.
- Library: `validateSpell`, `addSpell`, `updateSpell`, `importSpells`, `sameSpell`, `deleteSpell`.
- Search: `searchSpells` (fuzzy, Recent Spells first), `SpellFilters`, `spellTitle`; `spellKey`; Recent Spells
  (`withRecentSpell`, `MAX_RECENT_SPELLS`). The Library drawer's Spells tab and the Vault window's Spells section (`vaultGroups`,
  `topSpell` in `src/renderer/src/dm/vaultSections.ts`) use the same.
- Built-ins: `SRD_SPELLS` and `spellCatalogue` in `src/core/areaEffects.ts`.

Citations: `src/core/library.ts:89`, `:980`, `:1016`, `:1032`, `:1077`, `:1087`; `src/core/spells.ts:8`, `:13`, `:19`, `:74`, `:93`;
`src/core/areaEffects.ts:197`, `:219`; `src/core/converters/converter.ts:32`; `src/core/sheetSpellMatch.ts:11`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Library](library.md) (`spells`) or built in.
- **joins:** [Spell area](../effects/spell-area.md), [Converter](converter.md), [Concentration](../combat/concentration.md).
- **looks-like-but-is-not:** a Stat Block's spellcasting text, or a spell on a [Character Sheet](../combat/character-sheet.md), which
  `matchingSpell` (`src/core/sheetSpellMatch.ts`) matches to one by key or name.

## If you change this

- **Hits:** `src/renderer/src/dm/LibrarySpellsTab.tsx`, `vaultSections.ts`, `LibraryFiltersPanel.tsx`, `SpellEditor.tsx`, `QuickSearch.tsx`, every converter's spell import and export,
  `src/core/spells.test.ts`, `src/core/librarySpells.test.ts`.
- **Does not hit:** Effect Markers already placed, except that they follow its `texture`; deleting it leaves them theirs.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Spell search (Vault window and Spells tab), Spell editor, Search all (finds, opens and places it) |

## See

- Source: [`src/core/spells.ts`](../../../../src/core/spells.ts)
- As built: [ADR-0022](../../../adr/0022-spell-search-and-custom-spells.md), [ADR-0028](../../../adr/0028-importing-and-exporting-spells.md)
