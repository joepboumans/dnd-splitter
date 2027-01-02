---
type: process
status: verified: 2026-12-27 19868fa
title: Dispatch
description: "A Command from the DM View through Session to both screens, then autosave."
consumes: [../objects/project/session.md]
produces: [../objects/project/project.md, ../objects/screens/dm-view.md, ../objects/screens/table-view-window.md]
---

# Dispatch

Every change to a Project: the DM View sends a Command, Session applies it, and main pushes fresh models to both
screens and schedules a save.

## Input → Movement → Output

A `Command` from the DM View over `dm:dispatch`. Main hands it to `Session.dispatch`, which records an undo step by
the Command's trait and applies it in Session or an area file. Main then sends `dmModel()` and `playerModel()` and,
unless the Command is unsaved, schedules an autosave 800 ms later.

## Why this shape

One way in keeps both screens and the file in step: no renderer changes state on its own. A throw rolls `prep` back
and comes back to the DM View as `{ ok: false, error }`, so a refused Command changes nothing. Pointer-rate
Commands (a marker drag, a Ruler drag) send only the player model: no DM model and no save.

## Steps

1. Renderer: `api.dispatch(command)` → `ipcRenderer.invoke('dm:dispatch')` (`src/preload/index.ts:11`, `src/shared/api.ts:438`).
2. Main refuses a Send while the Table View window is hidden, and `MAIN_ONLY_COMMANDS` always: main sends those itself
   (`src/main/index.ts:401`, `:400`, `src/core/types.ts:164`).
3. `Session.dispatch` → `run`: undo, redo and Revert first; `COMMAND_TRAITS` decides the undo step; `structuredClone`
   of `prep` before, restored on a throw (`src/core/session/index.ts:409`, `:422`, `:127`, `:434`, `:442`).
4. `apply` switches on the type, handing area Commands to `src/core/session/combat.ts`, `markers.ts`, `tokens.ts`, `areas.ts`,
   `handouts.ts` (`src/core/session/index.ts:860`).
5. After: `markShownCards`, `followLiveHealth`, drag end (`src/core/session/index.ts:412`–`:416`).
6. Main: `showInProgressEffectMarker`, and `setRuler` while `dragging` → `sendPlayerModel`; `UNSAVED_COMMANDS` → `broadcast`; else `changed()` =
   `autosaver.schedule()` + `broadcast()` (`src/main/index.ts:405`–`:407`, `:112`, `:167`).
   `arrangeWindows` comes over its own channel, `dm:arrange-windows`, with the number of the Project it is of; main drops one of an
   earlier Project, and saves the rest without a broadcast (#401; `src/main/index.ts:415`–`:421`, `src/preload/index.ts:60`, `src/shared/api.ts:506`).
7. Renderers redraw from `model:dm` / `model:player` (`src/renderer/src/dm/App.tsx:660`).

## If you change this

- **Hits:** a new Command: `Command` union, `COMMAND_TRAITS`, its `apply` case or area file, tests; a new IPC channel:
  `IPC`, preload, `docs/architecture/README.md`.
- **Does not hit:** the Library and Notes, which have their own IPC (`library:*`, notes channels).

## Surfaces

| Surface | Role |
|---|---|
| DM View | sends Commands |
| main | dispatches, broadcasts, autosaves |
| Table View window | redraws |

## See

- Objects: [Session](../objects/project/session.md), [Unsent Changes](../objects/screens/unsent-changes.md)
- Source: [`src/main/index.ts`](../../../src/main/index.ts)
- As built: [`docs/architecture/README.md`](../../architecture/README.md), IPC and model flow
