---
type: object
cluster: screens
universe: live
status: verified: 2027-01-02 da906386
title: Table View rectangle and Table Zoom
entity: src/core/tableZoom.ts
description: "What part of the Map the players see, at Table Scale or zoomed (ADR-0003, 0009)."
---

# Table View rectangle and Table Zoom

The part of the Map the Table View window shows (`TableViewRectPosition`) and the Table Zoom over Table Scale.

## Why this shape

At Table Scale (zoom 1) one Square is one inch on the glass, so miniatures fit (ADR-0003); the corner then sits on
whole Squares. Table Zoom is an explicit override for showing off the Map (ADR-0009), snapping to notches from 2×
down to ⅛×, and the corner may sit anywhere.

## Shape

- `TableViewRectPosition`: `col`, `row`, `rotation`, `zoom`; kept per Map in `MapLive`, outside undo.
- Commands: `moveTableViewRect`, `rotateTableViewRect`, `centreTableViewRect`, `zoomTableViewRect`,
  `fitTableViewRectToMap`.
- `ZOOM_NOTCHES`, `isTableScale`, `fitMapZoom`, `snapZoom`, `wheelZoom`.
- Table Scale maths: `pixelsPerInch` in `src/core/tableScale.ts`; diagonal typed in inches or cm, stored as cm.
- Looks (#428), on the DM View: a frame with heavy corners, a thicker edge for the top of the glass and its text in a tab;
  in another Theme colour (`map-table-view-zoomed`) when not at Table Scale (`drawOverlays`).

Citations: `src/core/session/state.ts:91`, `:227`; `src/core/types.ts:323`–`:333`; `src/core/tableZoom.ts:5`, `:16`,
`:21`, `:48`, `:73`; `src/core/tableScale.ts:25`, `:31`; `src/renderer/src/dm/MapView.ts:809`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Map](../project/map.md), through `MapLive`.
- **joins:** [Grid](../project/grid-and-calibration.md), [Table Display](table-display.md) (resolution, diagonal).
- **looks-like-but-is-not:** the DM View's own pan and zoom, which never reaches players.

## If you change this

- **Hits:** `SentState.viewport` (a stored key, so it keeps its old name), [Unsent Changes](unsent-changes.md)
  (`tableViewRect`), the Table View tool, `src/core/tableZoom.test.ts`, `src/core/tableScale.test.ts`.
- **Does not hit:** Token or Area positions.

## Surfaces

| Surface | Role |
|---|---|
| DM View | the Table View tool, arrow-key nudges, the Table Zoom in the Send box |
| Table View window | draws through it |

## See

- Source: [`src/core/tableZoom.ts`](../../../../src/core/tableZoom.ts)
- As built: [ADR-0003](../../../adr/0003-player-display-at-table-scale.md), [ADR-0009](../../../adr/0009-player-zoom-overrides-table-scale.md)
