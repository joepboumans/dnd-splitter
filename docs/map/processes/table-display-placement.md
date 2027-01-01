---
type: process
status: verified: 2027-01-01 84600299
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

1. `TableViewWindow.place` → `decideTableDisplay` (`src/main/tableViewWindow.ts:113`; `src/main/displays.ts:16`).
2. `syncDisplayResolution` → `tableScaleResolution` → `setDisplay`, autosave (`src/main/index.ts:259`; `src/main/displays.ts:35`). The module calls it through
   its `changed`, after everything that may have moved the window (`tableDisplayChanged`, `src/main/index.ts:276`).
3. Show (also by Show and Send, #518) / hide / pick a display: `show`, `hide`, `moveTo` (`src/main/tableViewWindow.ts:89`, `:97`, `:104`). Each opens a new window (`open`, `:139`), invisible until
   its Map is drawn (`appear`, `:183`); after a switch the old one stays until the new one, under it, has drawn on the screen (see [Table View window](../objects/screens/table-view-window.md)).
4. `display-added` / `-removed` / `-metrics-changed` → `displaysChanged` places it again or resyncs (`src/main/index.ts:1060`; `src/main/tableViewWindow.ts:129`).

## If you change this

- **Hits:** `src/main/displays.ts`, `src/main/tableViewWindow.ts`, `src/main/displays.test.ts`, `e2e/tableView.spec.ts`, `e2e/tableViewAppears.spec.ts`,
  `e2e/escapeWindowed.spec.ts`.
- **Does not hit:** Session rules beyond `setDisplay`.

## Surfaces

| Surface | Role |
|---|---|
| DM | picks a display, shows and hides the Table View window |
| OS | display events |

## See

- Objects: [Table Display](../objects/screens/table-display.md), [Table View rectangle and Table Zoom](../objects/screens/table-view-rectangle-and-table-zoom.md)
- Source: [`src/main/tableViewWindow.ts`](../../../src/main/tableViewWindow.ts)
