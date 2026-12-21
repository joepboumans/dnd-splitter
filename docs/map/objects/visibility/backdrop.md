---
type: object
cluster: visibility
universe: live
status: verified: 2026-12-21 10b2a53
title: Backdrop
entity: src/core/backdrop.ts
description: "The flat colour past the Map edge where a revealed Inverse Area reaches."
---

# Backdrop

The flat colour shown beyond the Map edge (the Grid continues over it) where a revealed Inverse Area reaches, and in
gaps no Map Piece covers (`Backdrop`).

## Why this shape

Past the edge there is no image to draw. By default the colour is the average of the Map's outermost ring of
Squares (a sliver of a Square cut off by the edge is sampled with its neighbour); the DM can pick one (`custom`). Sampling needs the image
pixels, which only the DM Screen has decoded, so it hands them in with `provideMapPixels` and the Backdrop stays
unset until then. With several Map Pieces, their edge rings average into one colour.

## Shape

- `Backdrop`: `colour` (`#rrggbb`), `custom?: true`.
- `edgeColour`, `addEdgeSums` / `sumsColour` (several pieces), `isBackdropColour`.
- Commands: `setBackdropColour`, `resetBackdropColour` (throws while the image is still loading), `provideMapPixels`
  (in `UNSAVED_COMMANDS`: not saved, no undo).

Citations: `src/core/session/state.ts:84`, `:145`; `src/core/backdrop.ts:4`, `:13`, `:35`, `:65`; `src/core/types.ts:143`,
`:312`, `:321`; `src/core/session/index.ts:1047`, `:1051`, `:1057`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Map](../project/map.md) (`backdrop`).
- **joins:** [Area](area.md) (Inverse Areas), [Map Piece](../project/map-piece.md) (sampled images).
- **looks-like-but-is-not:** the `backdrop` [Theme](../screens/theme.md) role, which is a DM Screen control colour.

## If you change this

- **Hits:** `SentState.backdrop` and the `backdrop` flag in [Unsent Changes](../screens/unsent-changes.md), the DM Screen
  code that sends `provideMapPixels`, `src/core/backdrop.test.ts`, `e2e/backdrop.spec.ts`.
- **Does not hit:** the Fog Edge.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | picks or resets the colour; provides Map pixels |
| Player Screen | draws it past the Map edge |

## See

- Source: [`src/core/backdrop.ts`](../../../../src/core/backdrop.ts)
