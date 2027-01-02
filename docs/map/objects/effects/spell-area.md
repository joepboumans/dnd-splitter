---
type: object
cluster: effects
universe: live
status: verified: 2027-01-02 da906386
title: Spell area
entity: src/core/areaEffects.ts
description: "The area a Spell or Stat Block feature covers, read from its text, ready to place."
---

# Spell area

An area found on a Stat Block action, trait, lair action or Spell that the DM can place straight as an Effect Marker
(`AreaEffect` in `src/core/areaEffects.ts`). Not a visibility [Area](../visibility/area.md).

## Why this shape

Pure and text-driven: Stat Blocks from any source name areas in prose ("60-foot cone", "20-foot-radius sphere"), so
`areaFromText` reads the first one found, and a Feature may also give it explicitly (`FeatureEffect`). A cylinder is
placed as a sphere, since the Map is flat. Duration and concentration come with it, so the marker ends on time and
marks its caster, a Token or a PC, [Concentrating](../combat/concentration.md).

## Shape

- `AREA_SHAPES` (adds `cylinder`), `DAMAGE_TYPES`, `damageColour` (null without a damage type: the Theme's, ADR-0037).
- `AreaEffect`: `label`, `kind`, `sizeFt`, `widthFt`, `colour`, `damageType`, `spellId` (only for a Spell's),
  `durationRounds` (null: instantaneous; unset: until deleted), `durationAt`, `concentration`.
- `areaFromText`, `durationRounds`, `areaEffectOfSpell`, `areaEffectsOf`, `placeAreaEffect`, `markerFromAreaEffect`,
  which copies `spellId` and `damageType` onto the marker for its [Marker Texture](marker-texture.md).
- Built-in SRD 5.1 spells: `SRD_SPELLS` from `src/core/srdSpellAreas.json`, made by `scripts/update-srd-spells.mjs`;
  `spellCatalogue` merges them with the Library's, and `placeableSpells` leaves only those with an area (`SpellArea`, `WithArea`,
  `hasArea`): a [Spell](../library/spell.md) may have none (ADR-0041), and then `areaEffectOfSpell` does not take it.
- `PlacingEffect` in `src/renderer/src/dm/placeEffect.ts`: what the Place Area tool places, from which Token or, from a
  [Character Sheet](../combat/character-sheet.md), by which PC (`casterPcId`, no Token); `returnTo` is the tool Esc goes back to and
  `recentSpell` is set only by the Spell search, the Vault window and Search all.
- Recent Spells (at most `MAX_RECENT_SPELLS` = 10, per Project) live on Session and are saved.

Citations: `src/core/areaEffects.ts:13`, `:37`, `:48`, `:58`, `:103`, `:130`, `:145`, `:209`, `:231`, `:240`, `:245`, `:270`, `:309`,
`:358`; `src/core/session/index.ts:323`, `:548`, `:1140`; `src/core/spells.ts:13`; `src/renderer/src/dm/placeEffect.ts:43`.

## Connected to

- **owns:** nothing.
- **owned-by:** nobody; computed from text.
- **joins:** [Stat Block](../library/stat-block.md), [Spell](../library/spell.md), [Feature Template](../library/feature-template.md);
  produces [Effect Marker](effect-marker.md) input.
- **looks-like-but-is-not:** an [Area](../visibility/area.md) (`src/core/session/areas.ts`).

## If you change this

- **Hits:** `src/renderer/src/dm/StatBlockView.tsx` (place buttons), `CombatSpells.tsx`, `QuickSearch.tsx`, `ItemWindows.tsx`, `Vault.tsx`,
  `src/renderer/src/dm/tools/area.ts`, `src/core/spells.ts`, `src/core/libraryRefs.ts`, `src/core/areaEffects.test.ts`,
  `e2e/areaEffects.spec.ts` (known flaky under load).
- **Does not hit:** saved Effect Markers, which keep the numbers, `spellId` and `damageType` they were placed with. Their
  [Marker Texture](marker-texture.md) does follow the Library.

## Surfaces

| Surface | Role |
|---|---|
| DM View | "place" buttons on Stat Blocks and a PC's Combat options, Spell search, Search all, the Vault window |

## See

- Source: [`src/core/areaEffects.ts`](../../../../src/core/areaEffects.ts)
