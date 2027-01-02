---
type: object
cluster: tokens
universe: live
status: verified: 2027-01-02 da906386
title: Ruler
entity: src/core/ruler.ts
description: "A distance in feet the DM measures between two points; live, over Fog, and never saved."
---

# Ruler

A straight line between two points of the open Map with its length in feet, live on both screens (`RulerView`).

## Why this shape

It answers "is that in range?" for the whole table, so it is live like a [Ping](ping.md) and shows over Fog, and it must
leave no trace: one field of Session outside `PrepState`, undo and the saved file. It measures places, not Tokens, so
it stays put when they move. Distance is the Path's rule (`pathDistance`, ADR-0026), not a second one; it gets whole
Squares, a started one rounded up, so `pathDistance` itself knows nothing of half Squares. An Off-Grid Ruler does not
use it: a Token's Off-Grid move is rounded to 5 ft, the Ruler shows 0.1 ft.

## Shape

- `rulerView` snaps each end to the nearest half-Square point (`snapToHalfSquare`) unless `offGrid`, and measures: along the Squares, or in a straight
  line to 0.1 ft when an end is Off-Grid; null when both ends are one point. Session and the DM View's drag both use it.
  `rulerBars`: where the bars go.
- The DM View's is measured with the open Map's Calibration, the players' with the Sent one, as for Effect Markers.
- Commands `setRuler` and `clearRuler`: `undo: 'none'` and in `UNSAVED_COMMANDS`. `setRuler` names its Map and is
  ignored once another is open, so a late update never brings a Ruler back. With `dragging`, main sends only the player
  model.
- Opening another Map, or a Calibration that snaps both ends to one point, drops it, by any Command, Undo included
  (`Session.dispatch`).
- `RulerDrag` sends one update at a time, the latest next; Esc mid-drag puts the Ruler before it back.
- Looks: white with a soft dark edge in every Theme, not a Theme role.
- The ✕ is HTML over the canvas, with a `z-index` above the Note Pins: under them it splits the HTML over the Map into other
  compositor layers (the suspected, unreproduced cause of a black box seen on Linux).
- `Selection.ruler`: selected alone. Under Tokens and over Effect Markers for a click. Esc removes it when selected, and
  otherwise only when Esc has nothing else to do and no Reading window, Vault window or panel under the Dock to close (`escapeCloses`).

Citations: `src/core/ruler.ts:15`, `:30`; `src/core/types.ts:157`, `:288`; `src/core/session/index.ts:331`, `:416`, `:1071`,
`:1365`; `src/main/index.ts:314`; `src/renderer/src/dm/tools/ruler.ts:20`; `src/renderer/src/dm/tools/select.ts:40`;
`src/renderer/src/dm/escape.ts:39`; `src/renderer/src/render/ruler.ts:12`.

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
| DM View | draws, changes and removes it |
| Table View window | sees it live, while the open Map is the Shown Map |

## See

- Source: [`src/core/ruler.ts`](../../../../src/core/ruler.ts)
