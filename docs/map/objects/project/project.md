---
type: object
cluster: project
universe: live
status: verified: 2027-01-02 da906386
title: Project
entity: src/core/session/state.ts
description: "What the DM opens and saves: one or more Maps plus combat and notes state."
---

# Project

What the DM opens, edits and saves as one `.dndsplit` file. In code it has no single type: it is the state a
[Session](session.md) holds, saved as `SavedState`.

## Why this shape

Two halves. `PrepState` (Maps, Combat, PCs, the Project's Lair Actions) is everything undo covers. `MapLive` per Map
(Reveal State, Table View rectangle, grid overlay, last Send) sits outside undo, so undo never re-hides an Area or
changes what players already saw. Combat belongs to the Project, not a Map, because its Combatants' Tokens may be on
any Map (ADR-0029).

## Shape

- `PrepState`: `maps`, `combat`, `pcs`, `lairActions`.
- `SavedState`: `projectName`, `notesFolder`, `prep`, `mapLive` by Map id, `openMapId`, `shownMapId` (null: the
  Table View window is black), `display`, `statBlocks` (the copies Tokens were placed with), `recentSpells`,
  `customConditions`, `fiveEIcons`, `markerTextures`, `windowArrangement`.
- `windowArrangement` (`src/core/windowArrangement.ts`, #401): the DM View's Vault window and Item windows. Outside undo, Unsent Changes and
  the players' model (`src/core/session/index.ts:189`, `:325`, `:552`); `usableArrangement` (`src/core/windowArrangement.ts:89`) keeps what a damaged file still has.
  The DM View brings them back ([DM View](../screens/dm-view.md)). The first Map import makes a new Project and gives it the windows of the empty one
  (`src/main/index.ts:366`); New Project and the sample start with none.
- A Project not yet imported holds one blank Map with id `''`, which no view lists.

Citations: `src/core/session/state.ts:183`, `:227`, `:289`; `src/core/session/index.ts:257`.

## Connected to

- **owns:** [Map](map.md)s, [Combat](../combat/combat-and-combatant.md), PCs, Project [Lair Actions](../combat/lair-actions.md).
- **owned-by:** [Session](session.md).
- **joins:** [Project file](project-file.md) (its saved form); the Notes folder ([Note](../notes/note.md)) by path only.
- **looks-like-but-is-not:** the [Library](../library/library.md), which lives outside any Project.

## If you change this

- **Hits:** `SavedState` and so [Project file](project-file.md) (a format bump and migration), `Session.save` / `load`.
- **Does not hit:** the Library folder. A field added to `PrepState` is undone and saved with it (`SavedState.prep`);
  one kept on Session outside `PrepState` is neither, unless `SavedState` names it.

## Surfaces

| Surface | Role |
|---|---|
| DM | opens, saves, autosaves (`src/main/projectStore.ts`) |
| `src/main/index.ts` | reads and writes the file |

## See

- Source: [`src/core/session/state.ts`](../../../../src/core/session/state.ts)
- As built: [ADR-0005](../../../adr/0005-self-contained-project-file.md), [ADR-0029](../../../adr/0029-a-project-holds-one-or-more-maps.md)
