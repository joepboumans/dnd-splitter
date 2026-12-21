---
type: object
cluster: screens
universe: live
status: verified: 2026-12-21 411320d
title: Player Viewport and Zoom
entity: src/core/playerZoom.ts
description: "What part of the Map the players see, at Table Scale or zoomed (ADR-0003, 0009)."
---

# Player Viewport and Zoom

The part of the Map the Player Screen shows (`ViewportPosition`) and the Player Zoom over Table Scale.

## Why this shape

At Table Scale (zoom 1) one Square is one inch on the glass, so miniatures fit (ADR-0003); the corner then sits on
whole Squares. Player Zoom is an explicit override for showing off the Map (ADR-0009), snapping to notches from 2×
down to ⅛×, and the corner may sit anywhere.

## Shape

- `ViewportPosition`: `col`, `row`, `rotation`, `zoom`; kept per Map in `MapLive`, outside undo.
- Commands: `movePlayerViewport`, `rotatePlayerViewport`, `centrePlayerViewport`, `zoomPlayerViewport`,
  `fitPlayerViewportToMap`.
- `ZOOM_NOTCHES`, `isTableScale`, `fitMapZoom`, `snapZoom`, `wheelZoom`.
- Table Scale maths: `pixelsPerInch` in `src/core/tableScale.ts`; diagonal typed in inches or cm, stored as cm.

Citations: `src/core/session/state.ts:73`, `:205`; `src/core/types.ts:291`–`:301`; `src/core/playerZoom.ts:5`, `:16`,
`:21`, `:48`, `:73`; `src/core/tableScale.ts:24`, `:31`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Map](../project/map.md), through `MapLive`.
- **joins:** [Grid](../project/grid-and-calibration.md), [Player Display](player-display.md) (resolution, diagonal).
- **looks-like-but-is-not:** the DM Screen's own pan and zoom, which never reaches players.

## If you change this

- **Hits:** `SentState.viewport`, [Unsent Changes](unsent-changes.md) (`playerViewport`), the Player Viewport tool,
  `src/core/playerZoom.test.ts`, `src/core/tableScale.test.ts`.
- **Does not hit:** Token or Area positions.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | the Player Viewport tool, arrow-key nudges |
| Player Screen | draws through it |

## See

- Source: [`src/core/playerZoom.ts`](../../../../src/core/playerZoom.ts)
- As built: [ADR-0003](../../../adr/0003-player-display-at-table-scale.md), [ADR-0009](../../../adr/0009-player-zoom-overrides-table-scale.md)
