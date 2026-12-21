---
type: object
cluster: project
universe: live
status: verified: 2026-12-21 c37dbe8
title: Grid and Calibration
entity: src/core/grid.ts
description: "Squares, Off-Grid and how a Map is calibrated to them."
---

# Grid and Calibration

The Grid of 5 ft Squares and the `Calibration` that fits it to a Map: pixels per Square and the offset of one
intersection.

## Why this shape

Every position is stored in Map pixels, and every conversion to Squares or feet goes through `grid.ts`. Session and
the DM Screen's drag previews both use it, so what the DM sees mid-drag is what Session stores.

## Shape

- `Calibration`: `pixelsPerSquare`, `offsetX`, `offsetY`.
- `FEET_PER_SQUARE = 5`; `snapToGrid`, `snapToHalfSquare` (Effect Marker Origins), `toSquares`, `fromSquares`,
  `normaliseCalibration` (throws on a non-positive size).
- Off-Grid: anything placed while holding Shift keeps its exact point (`src/renderer/src/dm/tools/context.ts:215`).
- Calibrating: `setCalibration`, `calibrateFromCorners`, `calibrateFromMapSize` (`src/core/mapSize.ts`).
- Default: 70 px per Square.

Citations: `src/core/types.ts:25`; `src/core/grid.ts:8`, `:11`, `:19`, `:26`, `:31`, `:41`; `src/core/mapSize.ts:12`;
`src/core/session/index.ts:91`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Map](map.md) (the Grid) and each [Map Piece](map-piece.md) (its own fit).
- **joins:** [Player Viewport](../screens/player-viewport-and-zoom.md) (Table Scale: one Square is one inch on the Player Display's glass,
  `src/core/tableScale.ts:30`; the DM types the display's diagonal in inches or cm, stored as cm, `:24`).
- **looks-like-but-is-not:** the grid overlay, which is only whether the lines are drawn.

## If you change this

- **Hits:** about 20 files import `src/core/grid.ts`: Area snapping, Token placement, Effect Marker sizes, Map Pieces, the DM
  tools and both renderers. Run the full unit suite.
- **Does not hit:** saved files, unless `Calibration`'s fields change.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | calibrates, toggles the grid overlay |
| Player Screen | draws the overlay if Sent with it |

## See

- Source: `src/core/grid.ts`
