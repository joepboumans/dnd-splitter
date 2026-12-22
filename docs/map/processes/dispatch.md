---
type: process
status: verified: 2026-12-21 adeeda0
title: Dispatch
description: "A Command from the DM Screen through Session to both screens, then autosave."
consumes: [../objects/project/session.md]
produces: [../objects/project/project.md, ../objects/screens/dm-screen.md, ../objects/screens/player-screen.md]
---

# Dispatch

Every change to a Project: the DM Screen sends a Command, Session applies it, and main pushes fresh models to both
screens and schedules a save.

## Input → Movement → Output

A `Command` from the DM Screen over `dm:dispatch`. Main hands it to `Session.dispatch`, which records an undo step by
the Command's trait and applies it in Session or an area file. Main then sends `dmModel()` and `playerModel()` and,
unless the Command is unsaved, schedules an autosave 800 ms later.

## Why this shape

One way in keeps both screens and the file in step: no renderer changes state on its own. A throw rolls `prep` back
and comes back to the DM Screen as `{ ok: false, error }`, so a refused Command changes nothing. Pointer-rate
Commands (a marker drag) skip the DM model and the save.

## Steps

1. Renderer: `api.dispatch(command)` → `ipcRenderer.invoke('dm:dispatch')` (`src/preload/index.ts:11`, `src/shared/api.ts:330`).
2. Main refuses a Send while the Player Screen is hidden (`src/main/index.ts:375`).
3. `Session.dispatch` → `run`: undo, redo and Revert first; `COMMAND_TRAITS` decides the undo step; `structuredClone`
   of `prep` before, restored on a throw (`src/core/session/index.ts:376`, `:391`, `:114`).
4. `apply` switches on the type, handing area Commands to `src/core/session/combat.ts`, `markers.ts`, `tokens.ts`, `areas.ts`,
   `handouts.ts` (`src/core/session/index.ts:787`).
5. After: `markShownCards`, `followLiveHealth`, drag end (`src/core/session/index.ts:384`–`:386`).
6. Main: `showInProgressEffectMarker` → `sendPlayerModel`; `UNSAVED_COMMANDS` → `broadcast`; else `changed()` =
   `autosaver.schedule()` + `broadcast()` (`src/main/index.ts:379`–`:381`, `:112`, `:161`).
7. Renderers redraw from `dm:model` / `player:model` (`src/renderer/src/dm/App.tsx:546`).

## If you change this

- **Hits:** a new Command: `Command` union, `COMMAND_TRAITS`, its `apply` case or area file, tests; a new IPC channel:
  `IPC`, preload, `docs/architecture/README.md`.
- **Does not hit:** the Library and Notes, which have their own IPC (`library:*`, notes channels).

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | sends Commands |
| main | dispatches, broadcasts, autosaves |
| Player Screen | redraws |

## See

- Objects: [Session](../objects/project/session.md), [Unsent Changes](../objects/screens/unsent-changes.md)
- Source: [`src/main/index.ts`](../../../src/main/index.ts)
- As built: [`docs/architecture/README.md`](../../architecture/README.md), IPC and model flow
