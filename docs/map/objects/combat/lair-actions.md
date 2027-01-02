---
type: object
cluster: combat
universe: live
status: verified: 2027-01-02 da906386
title: Lair Actions
entity: src/core/session/combat.ts
description: "What the Lair can do on its turn: from Stat Blocks, Library lists and the Project (ADR-0031)."
---

# Lair Actions

What the one Lair Combatant can do on its turn. Three sources: a Stat Block's `lairActions`, named lists in the Library
(`LairActions`, `src/core/libraryLairActions.ts`), and the Project's own (`LairAction`, typed or added from a list).

## Why this shape

One Lair per Combat at initiative 20, losing every tie (ADR-0013). It lists the lair actions of every monster in the
Combat that has them plus the Project's own, grouped by source (`lairGroups`). It joins by itself when there is
something to list, unless the DM left it out (`lairOut`), and leaves when nothing is left.

## Shape

- `LairCombatant` (`used?`); `LAIR_INITIATIVE = 20`.
- Project: `PrepState.lairActions`, `LairAction` (`name`, `text`, `heading?` naming the list or Stat Block it came from).
- Library: `LairActions` (`id`, `name`, `actions`); `readLairActions`, `add` / `update` / `deleteLairActions`, `searchLairActions`.
- Session: `lairGroups`, `joinLair`, `dropEmptyLair`; Commands `addLairAction`, `addLairActions`, `updateLairAction`,
  `removeLairAction`, `setLairUsed`.
- Import cycle: `library.ts` and `libraryLairActions.ts` import each other.

Citations: `src/core/combat.ts:78`, `:86`; `src/core/session/state.ts:140`, `:196`; `src/core/libraryLairActions.ts:7`, `:10`,
`:33`, `:98`; `src/core/library.ts:13`; `src/core/session/combat.ts:359`, `:366`, `:557`, `:576`, `:583`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Project](../project/project.md) (its own), [Library](../library/library.md) (lists),
  [Stat Block](../library/stat-block.md).
- **joins:** [Combat](combat-and-combatant.md) (the Lair Combatant).
- **looks-like-but-is-not:** a monster's legendary actions.

## If you change this

- **Hits:** `src/renderer/src/dm/LairActionsCard.tsx`, `Vault.tsx` (those on Stat Blocks too, Add to Lair), the Lair in the tracker, `src/main/libraryStore.ts`,
  `src/core/combatLair.test.ts`, `src/core/libraryLairActions.test.ts`; the import cycle when touching either file.
- **Does not hit:** what players read: they see the Lair's card on the Turn Order Strip, never its actions
  (`src/core/session/combatViews.ts:210`).

## Surfaces

| Surface | Role |
|---|---|
| DM View | Vault window, card and editor in an Item window, the Lair's turn |

## See

- Source: [`src/core/session/combat.ts`](../../../../src/core/session/combat.ts)
- As built: [ADR-0031](../../../adr/0031-spells-and-lair-actions-in-the-library-drawer.md)
