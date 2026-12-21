---
type: object
cluster: combat
universe: live
status: verified: 2026-12-21 5c58031
title: Group
entity: src/core/groups.ts
description: "Monster Combatants joined by hand to share one initiative roll (ADR-0015)."
---

# Group

Monster Combatants the DM joined by hand to share one initiative roll and move together in the turn order
(`CombatGroup`).

## Why this shape

Five goblins acting on one turn is how DMs run fights (ADR-0015). A Group rolls d20 plus the rounded-up average of its
members' modifiers; its members stay together in the order, and are all Friendly or none. Unnamed, it takes its
members' Stat Block names (`defaultGroupName`).

## Shape

- `CombatGroup`: `id`, `name?`; members carry `groupId`.
- `groupInitiativeModifier`, `rollGroupInitiative`, `keepGroupsTogether`, `placeGroupByInitiative`, `tidyGroups`.
- Commands: `groupCombatants`, `joinGroup`, `leaveGroup`, `ungroup`, `renameGroup`, `moveGroup`, `setGroupFriendly`.

Citations: `src/core/combat.ts:180`; `src/core/groups.ts:9`, `:17`, `:65`, `:105`, `:147`; `src/core/session/combat.ts:143`, `:372`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Combat](combat-and-combatant.md) (`groups`).
- **joins:** monster Combatants; the Start combat screen (`groupSetupRows` in `src/core/combatSetup.ts`).
- **looks-like-but-is-not:** several Tokens of one Stat Block, which are not grouped by themselves.

## If you change this

- **Hits:** turn order and `nextTurn`, `combatView` groups, `src/renderer/src/dm/combatTrackerRules.ts`,
  `src/core/groupsSession.test.ts`, `e2e/groups.spec.ts`.
- **Does not hit:** PCs or the Lair.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | groups in the Start combat screen and tracker |

## See

- Source: [`src/core/groups.ts`](../../../../src/core/groups.ts)
- As built: [ADR-0015](../../../adr/0015-combat-tracker-on-the-left.md)
