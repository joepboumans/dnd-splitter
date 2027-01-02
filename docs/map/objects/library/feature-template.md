---
type: object
cluster: library
universe: live
status: verified: 2027-01-02 da906386
title: Feature Template
entity: src/core/featureTemplates.ts
description: "A reusable Feature whose numbers scale to the Stat Block (ADR-0019)."
---

# Feature Template

A Feature's wording with placeholders for numbers that depend on the monster (`FeatureTemplate`), filled from a
Stat Block's ability scores, challenge and name.

## Why this shape

The same Feature (a bite, a breath weapon) recurs across monsters with different numbers (ADR-0019). Placeholders let
one template fill in each Stat Block's attack bonus, save DC and damage from its scores and proficiency bonus. A
Stat Block without scores or a readable challenge cannot scale (`canScale`).

## Shape

- `FeatureTemplate`: `name`, `section`, `template`, `effect?`; stored in `library.json` without an id. An edit or delete
  names it by what it said (`featureTemplateId`), and is refused once the file no longer has it so. Its Item window comes back with the
  Project by that id, else by its name (#401), so an edit elsewhere keeps it and a new name there leaves it out.
- `ScalingSource` (`name`, `abilities`, `challenge`); `fillTemplate`, `proficiencyBonus`, `parseFeature`, `templateOf`.
- Library: `validate`, `read`, `add`, `update`, `deleteFeatureTemplate` (`src/core/libraryFeatureTemplates.ts`).
- Placeholders: `src/core/templatePlaceholders.ts`; picker: `src/core/featurePicker.ts`.

Citations: `src/core/featureTemplates.ts:11`, `:27`, `:35`, `:163`, `:214`, `:220`; `src/core/libraryFeatureTemplates.ts:11`,
`:27`, `:35`, `:53`, `:100`; `src/main/libraryStore.ts:354`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Library](library.md).
- **joins:** [Stat Block](stat-block.md) (fills a Feature into it), [Spell area](../effects/spell-area.md) (`effect`).
- **looks-like-but-is-not:** a `StatBlockFeature`, which is filled text.

## If you change this

- **Hits:** `src/renderer/src/dm/FeatureTemplateCard.tsx`, `FeaturePicker.tsx`, `src/core/featureTemplates.test.ts`,
  `src/core/libraryFeatureTemplates.test.ts`.
- **Does not hit:** Stat Blocks a template was already filled into.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Feature Templates in the Vault window, its card and editor in an Item window, Feature picker in the Stat Block editor |

## See

- Source: [`src/core/featureTemplates.ts`](../../../../src/core/featureTemplates.ts)
- As built: [ADR-0019](../../../adr/0019-feature-templates-scale-to-the-stat-block.md)
