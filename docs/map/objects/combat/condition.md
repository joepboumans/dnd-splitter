---
type: object
cluster: combat
universe: live
status: verified: 2027-01-02 da906386
title: Condition
entity: src/core/conditions.ts
description: "A 5e condition, Custom Condition or DM-only tag on a Combatant, with an optional duration."
---

# Condition

A chip on a Combatant (`Condition`): one of the 15 5e conditions, a [Custom Condition](custom-condition.md), or a
free-text tag, each ending at a turn if it has a duration.

## Why this shape

One list on `Combat` for every kind, so durations, Previous turn and the tracker treat them alike. What players may
see is decided in one place, `playerCondition`: 5e and Custom Conditions show on the Turn Order Strip, tags never do.

## Shape

- `Condition`: `id`, `combatantId`, `ends?` and `kind` `5e` (`condition`) | `custom` (name, description) | `tag` (`tag`).
- `FIVE_E_CONDITIONS` (15); `conditionLabel`, `conditionName`, `playerCondition`.
- Commands: `addCondition`, `removeCondition`, `setConditionDuration`; ended ones go to `endedConditions`.
- Icons: see [Condition Icon](../library/condition-icon.md).

Citations: `src/core/conditions.ts:7`, `:77`, `:83`, `:96`; `src/core/combat.ts:187`; `src/core/session/combat.ts:214`, `:628`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Combat](combat-and-combatant.md) (`conditions`).
- **joins:** [Custom Condition](custom-condition.md), [Condition Icon](../library/condition-icon.md), Token marks
  (`tokenConditions` in `src/core/session/combatViews.ts`).
- **looks-like-but-is-not:** [Concentration](concentration.md), a separate mark with its own rules.

## If you change this

- **Hits:** `src/core/session/combatViews.ts` (tracker, Strip, Token marks), `src/renderer/src/dm/ConditionsBox.tsx`,
  `src/renderer/src/render/conditionIcons.ts`, `src/core/conditionsSession.test.ts`, `e2e/conditionsBox.spec.ts`.
- **Does not hit:** the Library, unless the kind is `custom`.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Conditions box, tracker chips |
| Table View window | Strip and Token marks (not tags) |

## See

- Source: [`src/core/conditions.ts`](../../../../src/core/conditions.ts)
