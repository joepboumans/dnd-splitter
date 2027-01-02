---
type: object
cluster: project
universe: live
status: verified: 2027-01-02 da906386
title: Session
entity: src/core/session/index.ts
description: "The one stateful object: dispatch, undo/redo, Send, Revert, screen models (ADR-0034)."
---

# Session

The core state object of an open Project (`Session` in `src/core/session/index.ts`), not a night of play. Every
change to a Project is a `Command` dispatched to it.

## Why this shape

One seam: the renderers only send Commands and receive two models, so the DM View and Table View window can never
disagree about state. Inside, Session splits by area (combat, markers, tokens, areas, handouts) into files under
`src/core/session/` that nothing else imports (ADR-0034). Undo snapshots `PrepState` with `structuredClone`, so anything
kept out of `PrepState` (image bytes, Reveal State, the last Send) is never undone or copied.

## Shape

- `dispatch(command)` is the only way in; `run()` routes undo, redo and Revert, snapshots `prep`, and rolls back on a throw.
- `COMMAND_TRAITS` gives each Command its undo scope (`none`, `openMap`, `itsMap`, `project`); a new Command
  type must be added there or typecheck fails.
- Undo history: up to `MAX_UNDO_STEPS` (500) `HistoryStep`s.
- Out: `dmModel()` and `playerModel()` (null while the Table View window is black); `save()` and `Session.load()`.
- `SessionContext` is what the area files may use of Session.

Citations: `src/core/session/index.ts:108`, `:129`, `:257`, `:406`, `:423`, `:483`, `:526`, `:594`, `:867`, `:1281`,
`:1369`; `src/core/session/state.ts:203`, `:334`; `src/core/types.ts:185` (`Command`), `:921`, `:1001` (the models).

## Connected to

- **owns:** [Project](project.md) state, every [Map](map.md), [Unsent Changes](../screens/unsent-changes.md).
- **owned-by:** `src/main/index.ts`, the only place that constructs one (`:72`) and dispatches to it (`:311`).
- **joins:** [Project file](project-file.md) through `save()` / `load()`.
- **looks-like-but-is-not:** a game session; `docs/map` sessions of agents.

## If you change this

- **Hits:** `src/core/types.ts` (`Command`, both models), `COMMAND_TRAITS`, the IPC handler in `src/main/index.ts:307`,
  `src/core/session.test.ts` and the `*Session.test.ts` files, [Project file](project-file.md) when state that is
  saved changes shape.
- **Does not hit:** the renderers' drawing code, unless a model changes shape; `src/main/projectStore.ts` (it saves
  bytes, not state).

## Surfaces

| Surface | Role |
|---|---|
| main process | constructs, dispatches, broadcasts models |
| DM View | sends Commands over IPC, draws `dmModel()` |
| Table View window | draws `playerModel()` |

## See

- Source: [`src/core/session/index.ts`](../../../../src/core/session/index.ts)
- As built: [ADR-0034](../../../adr/0034-session-is-one-seam-split-by-area-inside.md)
