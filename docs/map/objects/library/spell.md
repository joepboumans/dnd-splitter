---
type: object
cluster: library
universe: live
status: verified: 2027-01-01 cd6294ca
title: Spell
entity: src/core/spells.ts
description: "A Spell in the Library: its details and optional area, search, custom, import and export (ADR-0022, 0028, 0041)."
---

# Spell

A named spell (`Spell`) with optional details, area and text: the built-in SRD spells plus the Library's own. One with an area is
placed as an Effect Marker.

## Why this shape

The fields of a Spell's [area](../effects/spell-area.md) are those of a Feature's `effect` (ADR-0022), all there or none (ADR-0041). A
Library Spell with an SRD spell's name replaces it, also one without an area, so the DM can fix one. What places a Spell takes
`WithArea<Spell>`, which `hasArea` and `placeableSpells` give, so the compiler refuses one without. Spells travel with Stat Blocks through
converters (ADR-0028) with their details, also one without an area; exported and imported again it is the same Spell.
An import never changes what a Library Spell says: it fills in what that one leaves blank, or is added as its own entry (ADR-0041).

The Library holds the base version of a spell; the PC's version is worked out from it and the [Character Sheet](../combat/character-sheet.md) (ADR-0041).

## Shape

- `Spell` (extends a partial `FeatureEffect`): `id`, `name`, `level`, `castingTime`, `range`, `save`, `text`, `source`, `concentration`, `texture` (its own [Marker Texture](../effects/marker-texture.md); the
  built-in Darkness and Fog Cloud have one too: `SPELL_DEFAULTS`, `src/core/areaEffects.ts:198`, through `defaultSpellTexture`, `:204`).
  In the file it may also be a default put back, which `Spell` leaves out; `updateSpell` writes that only when the edit says so. A level, casting time, range or
  save the app can't use is left out too and stays in the file, where an older app let any field of that name be.
- Library: `validateSpell`, `addSpell`, `updateSpell`, `importSpells`, `deleteSpell`.
- Filling in: `src/core/spellFill.ts`. `fillsIn(spell, from)` gives the details and text that `from` has and `spell` leaves blank (empty: nothing new), to put over
  the Spell as written; `FILLABLE_NAMES` names them for the DM.
- Import: `spellFromFacts` (`src/core/spellImport.ts`) makes a Spell of what a format's fields and text say; `importSpells` compares it with every Spell of its name.
- Many at once: `changeSpells(json, changes)` adds, fills in and replaces in one write, for the answers about a Character Sheet's spells. A built-in Spell named by
  its id gets a Library Spell with its area, texture and damage type; replacing keeps the id, name, area, texture and text.
- Wording: `src/core/spellWording.ts` reads a casting time, range, save and duration in anyone's words (a sheet's "1 a", 5etools', Open5e's):
  `inAppWords` puts them in the app's, `sameDetail` tells whether two say the same (null: one is blank), `differences` in which details both have they don't,
  `turnPartsOf` what of a turn it takes. `SPELL_DETAILS` lists the details, `TEXT_DETAILS` those the card, the editor and a PC's version show as lines, with what each is called.
- Search: `searchSpells` (fuzzy, Recent Spells first; of equal matches those with an area), `SpellFilters`, `spellTitle`; `spellKey`; Recent Spells
  (`withRecentSpell`, `MAX_RECENT_SPELLS`). The Vault window's Spells section uses them (`vaultGroups`,
  `topSpell` in `src/renderer/src/dm/vaultSections.ts`): Enter places the top one, or opens it when it has no area.
- Shown: `spellSummary` (level, area, damage type) and `spellLines` (the other details) in `src/renderer/src/dm/spellSearch.ts` (with `spellInShort`, for one a sheet offers) say it, for its row, Search all,
  the tooltip of both (`rowTip` in `vaultSections.ts`), a Handout (`spellSummaryForPlayers`: without "No area") and the card, `SpellCard` (`src/renderer/src/dm/SpellCard.tsx`). That only reads, so it stands anywhere: the Item window adds its buttons (`SpellDetails.tsx`), a Note's Embed
  and hover card have it as it is (`libraryCard.ts`). Its `SpellLines` takes any words, and draws a PC's version of a spell too (`PcSpellDetails.tsx`).
- Built-ins: `SRD_SPELLS`, `spellCatalogue` (all, to list) and `placeableSpells` (those with an area, to place) in `src/core/areaEffects.ts`.

Citations: `src/core/library.ts:92`, `:1032`, `:1077`, `:1093`, `:1135`, `:1180`, `:1186`, `:1224`; `src/core/spellFill.ts:10`, `:17`; `src/core/spellImport.ts:65`; `src/core/spells.ts:8`, `:13`, `:19`, `:79`, `:99`;
`src/core/areaEffects.ts:50`, `:53`, `:209`, `:231`, `:240`; `src/core/spellWording.ts:7`, `:11`, `:217`, `:226`, `:236`, `:242`; `src/core/sheetSpellMatch.ts:46`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Library](library.md) (`spells`) or built in.
- **joins:** [Spell area](../effects/spell-area.md), [Converter](converter.md), [Concentration](../combat/concentration.md).
- **looks-like-but-is-not:** a Stat Block's spellcasting text, or a spell on a [Character Sheet](../combat/character-sheet.md), which
  `spellMatcher` (`src/core/sheetSpellMatch.ts`) matches to one by key or name.

## If you change this

- **Hits:** `src/renderer/src/dm/SpellCard.tsx`, `SpellItem.tsx`, `libraryCard.ts`, `vaultSections.ts`, `LibraryFiltersPanel.tsx`, `SpellEditor.tsx`, `QuickSearch.tsx`, every converter's spell import and export,
  `noteMatch.ts`, `spellSearch.ts`, `CombatSpells.tsx`, `PcSpellDetails.tsx`, `src/core/spellDraft.ts`, `src/core/spellImport.ts`, `src/core/spellFill.ts`, `src/core/pcSpells.ts`, `src/core/sheetSpellIntake.ts`, `SheetSpellQuestions.tsx`, `src/core/spells.test.ts`,
  `src/core/librarySpells.test.ts`, `src/core/spellWording.test.ts`, `src/core/converters/spellRoundTrip.test.ts`, `e2e/spellsWithoutArea.spec.ts`, `e2e/spellDetails.spec.ts`,
  `e2e/spellImport.spec.ts`.
- **Does not hit:** Effect Markers already placed, except that they follow its `texture`; deleting it leaves them theirs.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Spell search (Vault window), card and Spell editor (Item window), Search all (finds, opens and places it), Embed and hover card (Note); added, filled in or replaced after a [Character Sheet](../combat/character-sheet.md) import |
| Table View window | In full in a Handout whose Note embeds it, when the DM shows that |

## See

- Source: [`src/core/spells.ts`](../../../../src/core/spells.ts)
- As built: [ADR-0022](../../../adr/0022-spell-search-and-custom-spells.md), [ADR-0028](../../../adr/0028-importing-and-exporting-spells.md),
  [ADR-0041](../../../adr/0041-one-source-of-truth-for-spells.md)
