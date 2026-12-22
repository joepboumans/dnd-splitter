---
type: object
cluster: screens
universe: live
status: verified: 2026-12-21 411320d
title: Player Screen
entity: src/renderer/src/player/main.ts
description: "The display-only window the players see."
---

# Player Screen

The display-only window the players see: the Shown Map as last Sent, under Fog, plus live Effect Markers, Pings, the Ruler,
Handouts and the Turn Order Strip (`src/renderer/src/player/main.ts`, loaded from `player.html`).

## Why this shape

Players must never see something the DM has not chosen to show. So it draws only `playerModel()`, built from the
last Send (`SentState`), not from the DM's working state; a null model keeps it black. Effect Markers, combat,
Pings and the Ruler are the exception: live by design (ADR-0008, ADR-0013).

## Shape

- `render()` draws the model; nothing Sent yet means `world.visible = false` (black).
- Drawing helpers come from `src/renderer/src/render/` (shared with the DM Screen); Strip and Handouts from
  `src/renderer/src/player/`.
- `PlayerScreenModel` is the whole contract.

Citations: `src/renderer/src/player/main.ts:153`; `src/core/types.ts:824`; `src/core/session/index.ts:1167`;
`src/core/session/state.ts:218`.

## Connected to

- **owns:** nothing stored.
- **owned-by:** main (the player window), placed by [Player Display](player-display.md).
- **joins:** `SentState` via `playerModel()`; [Player Viewport](player-viewport-and-zoom.md).
- **looks-like-but-is-not:** a second DM view; it has no controls.

## If you change this

- **Hits:** `PlayerScreenModel` and `playerModel()`, `src/renderer/src/render/` (shared drawing), e2e pixel checks
  (`e2e/pixels.ts`).
- **Does not hit:** [Unsent Changes](unsent-changes.md) counting, unless what players see changes.

## Surfaces

| Surface | Role |
|---|---|
| players | look at it |
| DM | shows, hides and places it |

## See

- Source: [`src/renderer/src/player/main.ts`](../../../../src/renderer/src/player/main.ts)
- As built: [ADR-0006](../../../adr/0006-player-screen-changes-only-on-send.md)
