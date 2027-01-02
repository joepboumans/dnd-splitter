---
type: object
cluster: combat
universe: live
status: verified: 2027-01-02 da906386
title: Custom Condition
entity: src/core/conditions.ts
description: "A condition the DM names once, reused in every Project and seen by players (ADR-0025)."
---

# Custom Condition

A condition the DM names once and reuses across Projects (`CustomCondition`); players see it like a 5e condition.
Used in combat, stored in the Library: its list lives in `library.json`, edited by `src/core/libraryCustomConditions.ts`.

## Why this shape

Players see Custom Conditions (ADR-0025), so a name typed once must mean the same everywhere. The Library keeps the
app-wide list; each Project keeps a copy of those its Combatants use (`SavedState.customConditions`), so a Project
opens on another machine with its descriptions. On opening, the Project's copies merge into the Library; names are
unique ignoring case.

## Shape

- `CustomCondition`: `name`, `description?`, `icon?` (a [Condition Icon](../library/condition-icon.md) id).
- `customConditionKey`: trimmed, lower case. `takenConditionName` says why a new one cannot have a name: a 5e condition or
  a saved one has it.
- Library: `readCustomConditions`, `add` / `update` / `deleteCustomCondition`, `mergeCustomConditions`; edits take
  and return the file text, keeping unknown fields.
- Session: `customConditions()` builds the Project's copy from the chips; `forgetCustomCondition`.

Citations: `src/core/conditions.ts:48`, `:59`, `:64`; `src/core/libraryCustomConditions.ts:23`, `:51`, `:85`;
`src/core/session/index.ts:667`, `:725`; `src/core/session/state.ts:314`.

## Connected to

- **owns:** its icon reference.
- **owned-by:** the [Library](../library/library.md) list; copied into each [Project](../project/project.md).
- **joins:** [Condition](condition.md) (`kind: 'custom'`), [Condition Icon](../library/condition-icon.md).
- **looks-like-but-is-not:** a tag, which is free text and DM-only.

## If you change this

- **Hits:** `library.json` readers and `src/main/libraryStore.ts`, the Project file (`customConditions`),
  `src/renderer/src/dm/ConditionCard.tsx` and `ConditionsEditor.tsx`, `src/core/libraryCustomConditions.test.ts`,
  `e2e/customConditions.spec.ts`.
- **Does not hit:** 5e condition rules; but their uploaded icons (`fiveEIcons`) are edited in the same file,
  `src/core/libraryCustomConditions.ts`.

## Surfaces

| Surface | Role |
|---|---|
| DM View | names, edits, applies them |
| Table View window | sees them on the Strip |

## See

- Source: [`src/core/libraryCustomConditions.ts`](../../../../src/core/libraryCustomConditions.ts)
- As built: [ADR-0025](../../../adr/0025-players-see-custom-conditions.md)
