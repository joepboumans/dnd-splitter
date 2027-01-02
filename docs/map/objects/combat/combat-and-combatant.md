---
type: object
cluster: combat
universe: live
status: verified: 2027-01-02 da906386
title: Combat and Combatant
entity: src/core/combat.ts
description: "The fight, its Rounds and turn order of monsters, PCs and the Lair (ADR-0004, 0013)."
---

# Combat and Combatant

The fight in progress (`Combat`): its Round, whose turn it is, and the Combatants in turn order. A Combatant is a
monster (with a Token), a PC (without one) or the one Lair.

## Why this shape

Combat is live (ADR-0013): it never waits for Send and Revert leaves it, because a turn must move at the table at once.
It is still in `PrepState`, so undo covers it. It belongs to the Project, not a Map, since its monsters' Tokens may be
on any Map (ADR-0029). Rules are pure functions in `combat.ts`; Session holds the state and `src/core/session/combat.ts`
applies the Commands. PCs carry no HP: players track their own.

## Shape

- `Combat`: `round`, `activeId`, `combatants`, `lairOut`, `groups`, `conditions`, `concentration`, their `ended*` lists
  (for Previous turn), `concentrationNotices`, `endedNotice`, `shownIds` (monsters players have seen on the Strip).
- `MonsterCombatant` (`tokenId`, `initiative`, `dexMod`, `friendly`, reaction and legendary use, `groupId`, `isNew`,
  `moved`), `PcCombatant` (`pcId`, `initiative` null until typed), `LairCombatant`.
- Ties: PCs beat monsters, the Lair loses every tie (`TIE_RANK`); `nextTurn`, `previousTurn` skip the dead.
- Commands in `applyCombat`: `startCombat` (built by the Start combat screen, `src/core/combatSetup.ts`), `endCombat`,
  `addToCombat`, `removeCombatant`, initiative and order, turns, PCs, reactions, legendary and lair use.

Citations: `src/core/combat.ts:38`, `:64`, `:86`, `:95`, `:187`, `:245`, `:259`; `src/core/session/state.ts:128`, `:193`;
`src/core/session/combat.ts:100`, `:480`, `:501`; `src/core/combatSetup.ts:316`; `src/core/session/index.ts:194`, `:201`.

## Connected to

- **owns:** [Condition](condition.md)s, [Concentration](concentration.md) marks, [Group](group.md)s.
- **owned-by:** [Project](../project/project.md) (`PrepState.combat`).
- **joins:** [Token](../tokens/token.md) (a monster's), PCs (`PrepState.pcs`), [Lair Actions](lair-actions.md),
  [Effect Marker](../effects/effect-marker.md) expiry.
- **looks-like-but-is-not:** [Combat Tracker and Turn Order Strip](tracker-views.md), which are views of it.

## If you change this

- **Hits:** `src/core/session/combat.ts`, `src/core/session/combatViews.ts`, `src/renderer/src/dm/CombatTracker.tsx` and `TurnBox.tsx`,
  `src/renderer/src/player/strip.ts`, `src/core/combat.test.ts`, `src/core/combatSession.test.ts`, `e2e/combat.spec.ts`.
- **Does not hit:** [Unsent Changes](../screens/unsent-changes.md); a Token's place on the Map.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Start combat screen, Combat Tracker, Turn box, Turn bar |
| Table View window | Turn Order Strip |

## See

- Source: [`src/core/combat.ts`](../../../../src/core/combat.ts)
- As built: [ADR-0004](../../../adr/0004-native-combat-tracker.md), [ADR-0013](../../../adr/0013-combat-tracker-is-live.md)
