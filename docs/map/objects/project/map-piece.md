---
type: object
cluster: project
universe: live
status: verified: 2027-01-02 da906386
title: Map Piece
entity: src/core/mapPieces.ts
description: "An image placed on a Map; a Map is built from pieces (ADR-0017)."
---

# Map Piece

One image of a [Map](map.md) (`MapPiece`), placed on the Map's one Grid.

## Why this shape

A Map is built from several images (ADR-0017). Each piece keeps its own Calibration in its own image's pixels and is
placed in whole Squares, turned in steps of 90°. So pieces drawn at different resolutions line up on one Grid,
and moving a piece never resamples it.

## Shape

- `MapPiece`: `id`, `name`, `imageId`, `calibration`, `col`, `row`, `rotation` (0/90/180/270).
- Image bytes live in Session's `mapImages` by content hash, outside undo; saving drops unused ones.
- Geometry: `pieceScale`, `pieceToMap` / `mapToPiece`, `pieceBounds`, `frontPieceAt`; `turnedInPlace` turns it about its
  middle (`pieceCentre`), for Session and the DM View's drag alike. `moveMapPiece` can move and turn it as one step.

Citations: `src/core/session/state.ts:111`; `src/core/mapPieces.ts:22`, `:46`, `:59`, `:67`, `:107`;
`src/core/session/index.ts:1528`.

## Connected to

- **owns:** its Calibration (see [Grid and Calibration](grid-and-calibration.md)).
- **owned-by:** [Map](map.md) (`pieces`, front one last).
- **joins:** `SentState.pieces`, so players see pieces as last Sent.
- **looks-like-but-is-not:** a [Map](map.md); a Token Image.

## If you change this

- **Hits:** `src/renderer/src/render/mapPieces.ts` (both screens draw pieces), `src/renderer/src/dm/tools/mapPieces.ts`,
  `src/renderer/src/dm/panels/MapPieceOptions.tsx`, [Project file](project-file.md) (`map-images/`).
- **Does not hit:** Token or Area positions, which are in Map pixels of the Grid, not of a piece.

## Surfaces

| Surface | Role |
|---|---|
| DM View | adds, moves, turns, reorders pieces, with Map Pieces… in the Map tab's menu |
| Table View window | draws them |

## See

- Source: [`src/core/mapPieces.ts`](../../../../src/core/mapPieces.ts)
- As built: [ADR-0017](../../../adr/0017-map-built-from-map-pieces.md)
