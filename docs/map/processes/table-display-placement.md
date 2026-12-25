---
type: process
status: verified: 2026-12-21 adeeda0
title: Table Display placement
description: "Where the Table View window opens, and keeping Table Scale in step with the display."
consumes: [../objects/screens/table-display.md]
produces: [../objects/screens/table-view-window.md, ../objects/screens/table-view-rectangle-and-table-zoom.md]
---

# Table Display placement

Main decides which display the Table View window goes on, opens or moves it, and keeps Session's display resolution in
step so [Table Scale](../objects/screens/table-view-rectangle-and-table-zoom.md) stays true.

## Input → Movement → Output

The connected displays, the saved `playerDisplayId` and any typed resolution. `decideTableDisplay` picks one, asks,
or falls back to a window; `syncDisplayResolution` dispatches `setDisplay` when the resolution changed. Output: the
Table View window in place and a Session whose Table Scale matches the glass.

## Why this shape

Displays come and go mid-session. A Windowed Table View window stays where the DM put it; a Fullscreen one follows its
display, or the choice is asked again. The DM is asked to pick only once they want the Table View window up.

## Steps

1. `placeTableViewWindow` → `decideTableDisplay` (`src/main/index.ts:332`; `src/main/displays.ts:16`).
2. `syncDisplayResolution` → `tableScaleResolution` → `setDisplay`, autosave (`src/main/index.ts:321`; `src/main/displays.ts:35`).
3. Show / hide: `showTableViewWindow`, `hideTableViewWindow` (`src/main/index.ts:351`, `:359`).
4. `display-added` / `-removed` / `-metrics-changed` re-run placement or resync (`src/main/index.ts:1121`).

## If you change this

- **Hits:** `src/main/displays.ts`, `src/main/index.ts` window code, `src/main/displays.test.ts`, `e2e/tableView.spec.ts`.
- **Does not hit:** Session rules beyond `setDisplay`.

## Surfaces

| Surface | Role |
|---|---|
| DM | picks a display, shows and hides the Table View window |
| OS | display events |

## See

- Objects: [Table Display](../objects/screens/table-display.md), [Table View rectangle and Table Zoom](../objects/screens/table-view-rectangle-and-table-zoom.md)
- Source: [`src/main/index.ts`](../../../src/main/index.ts)
