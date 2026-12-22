---
type: object
cluster: tokens
universe: live
status: verified: 2026-12-22 3b2d4e4
title: Ruler
entity: src/core/ruler.ts
description: "A distance in feet the DM measures between two Squares; live, over Fog, and never saved."
---

# Ruler

A straight line between two points of the open Map with its length in feet, live on both screens (`RulerView`).

## Why this shape

It answers "is that in range?" for the whole table, so it is live like a [Ping](ping.md) and shows over Fog, and it must
leave no trace: one field of Session outside `PrepState`, undo and the saved file. It measures places, not Tokens, so
it stays put when they move. Distance is the Path's rule (`pathDistance`, ADR-0026), not a second one.

## Shape

- `rulerView` snaps each end to its Square's centre unless `offGrid`, and measures: along the Squares, or in a straight
  line when an end is Off-Grid; null when both ends are one point. Session and the DM Screen's drag both use it.
  `rulerBars`: where the bars go.
- The DM Screen's is measured with the open Map's Calibration, the players' with the Sent one, as for Effect Markers.
- Commands `setRuler` and `clearRuler`: `undo: 'none'` and in `UNSAVED_COMMANDS`. `setRuler` names its Map and is
  ignored once another is open, so a late update never brings a Ruler back. With `dragging`, main sends only the player
  model.
- Opening another Map, or a Calibration that puts both ends in one Square, drops it, by any Command, Undo included
  (`Session.dispatch`).
- `RulerDrag` sends one update at a time, the latest next; Esc mid-drag puts the Ruler before it back.
- `Selection.ruler`: selected alone. Under Tokens and over Effect Markers for a click. Esc removes it only when Esc has
  nothing else to do (`escapeClearsRuler`).

Citations: `src/core/ruler.ts:14`, `:23`; `src/core/types.ts:148`, `:272`; `src/core/session/index.ts:317`, `:402`, `:1029`,
`:1305`; `src/main/index.ts:380`; `src/renderer/src/dm/tools/ruler.ts:20`; `src/renderer/src/dm/tools/select.ts:40`;
`src/renderer/src/dm/escape.ts:23`; `src/renderer/src/render/ruler.ts:12`.

## Connected to

- **owns:** nothing stored.
- **owned-by:** [Session](../project/session.md) (`ruler`).
- **joins:** [Grid and Calibration](../project/grid-and-calibration.md) (snapping, feet).
- **looks-like-but-is-not:** a [Token](token.md)'s Path; a line [Effect Marker](../effects/effect-marker.md).

## If you change this

- **Hits:** `src/renderer/src/render/ruler.ts` and both screens' drawing order, the Ruler and Select tools, the ✕ in
  `src/renderer/src/dm/MapView.ts`, Esc and Delete in `src/renderer/src/dm/App.tsx` and `src/renderer/src/dm/escape.ts`, `src/core/rulerSession.test.ts`,
  `src/renderer/src/dm/tools/tools.test.ts`, `e2e/ruler.spec.ts`.
- **Does not hit:** the saved file, undo, Unsent Changes, movement this turn.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | draws, changes and removes it |
| Player Screen | sees it live, while the open Map is the Shown Map |

## See

- Source: [`src/core/ruler.ts`](../../../../src/core/ruler.ts)
