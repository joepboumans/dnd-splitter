---
type: process
status: verified: 2027-01-02 da906386
title: Combat turn
description: "Next and Previous turn: refresh, movement, and durations ending or coming back."
consumes: [../objects/combat/combat-and-combatant.md]
produces: [../objects/combat/condition.md, ../objects/combat/concentration.md, ../objects/effects/effect-marker.md]
---

# Combat turn

Next turn and Previous turn: who is active, what refreshes, and which Conditions, Concentrating marks and Effect
Markers end or come back.

## Input → Movement → Output

The Combat and the step's direction. The active Combatant moves past the dead; a starting turn gets its reaction,
legendary and lair use back; every duration that reaches its turn boundary ends. Output: an updated Combat, markers on
every Map, and a notice of what ended.

## Why this shape

Previous turn must undo a turn exactly, so ended things are kept (`ended*` lists) and brought back, never rebuilt.
Effect Markers end on every Map because Combat spans Maps (ADR-0029). Instantaneous markers go without a notice. A
Concentrating mark brought back takes back the removal offer its ending raised.

## Steps

1. `case 'nextTurn' / 'previousTurn'`: `nextTurn` / `previousTurn` skip the dead (`src/core/session/combat.ts:201`;
   `src/core/combat.ts:245`, `:259`).
2. `stepMovement`; forward only: `refreshAtTurnStart` (`src/core/combat.ts:250`).
3. `stepDurations`: Conditions, every Map's markers and Concentrating marks via `stepTurnEnds`; `offerCastMarkers` for
   marks that ended; `endedNotice` (`src/core/session/combat.ts:782`).
4. One undo step for the Project (`undo: 'project'`, `src/core/session/index.ts:201`).

## If you change this

- **Hits:** `src/core/session/combat.ts`, `src/core/turnExpiry.test.ts`, `src/core/combatSession.test.ts`, the
  tracker's ended notice, `e2e/combat.spec.ts`.
- **Does not hit:** [Unsent Changes](../objects/screens/unsent-changes.md): Combat is live.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Next turn, Previous turn |
| Table View window | Turn Order Strip follows live |

## See

- Objects: [Combat and Combatant](../objects/combat/combat-and-combatant.md), [Concentration](../objects/combat/concentration.md),
  [Effect Marker](../objects/effects/effect-marker.md)
- Source: [`src/core/session/combat.ts`](../../../src/core/session/combat.ts)
- As built: [ADR-0013](../../adr/0013-combat-tracker-is-live.md)
