---
type: object
cluster: screens
universe: live
status: verified: 2027-01-01 4c21b298
title: Table Display
entity: src/main/displays.ts
description: "Which monitor shows the Table View window, Table View Mode and Identify."
---

# Table Display

The monitor the Table View window fills, and the Table View Mode: Hidden, Windowed or Fullscreen. Decided in main.

## Why this shape

The DM's saved choice wins if that display is still connected; else the only extra display; else ask; else a
normal window. Table Scale needs the panel's real pixels, so Electron's scaled size is multiplied back by
`scaleFactor`, and a DM-typed resolution overrides the detected one.

## Shape

- `decideTableDisplay` → `use` / `ask` / `window`; `physicalResolution`; `tableScaleResolution`.
- Mode is `shown` of main's `TableViewWindow` plus whether a display was picked (`displayId`: Fullscreen) or not (Windowed).
- The DM picks it on the Table View page of Settings (`TableViewSettings`, `src/renderer/src/dm/dialogs.tsx:225`), which opens by itself when the
  app has to `ask` (`needsDisplayPick`, `src/main/tableViewWindow.ts:106`), once nothing lies over it such as a question or the guided tour (`src/renderer/src/dm/App.tsx:1068`).
- Identify: `identifyDisplays` (`src/main/identify.ts`) numbers each screen.
- Choice saved in settings as `playerDisplayId` (a stored key, so it keeps its old name), never in a Project.

Citations: `src/main/displays.ts:16`, `:29`, `:35`; `src/main/identify.ts:30`; `src/main/index.ts:435`, `:1057`; `src/main/tableViewWindow.ts:44`, `:46`, `:102`.

## Connected to

- **owns:** the Table View window's place.
- **owned-by:** main.
- **joins:** [Table View rectangle and Table Zoom](table-view-rectangle-and-table-zoom.md) through the display's size; `DisplaySettings` in Session.
- **looks-like-but-is-not:** `DisplaySettings` (diagonal and resolution for Table Scale), which Session stores.

## If you change this

- **Hits:** `src/main/displays.test.ts`, the display picker in the DM View, `e2e/tableView.spec.ts`.
- **Does not hit:** core rules. It does reach the saved Project: a new resolution dispatches `setDisplay`, and
  `SavedState.display` is saved (`src/main/index.ts:256`).

## Surfaces

| Surface | Role |
|---|---|
| DM | picks a display, Identify |
| settings.json | keeps the choice |

## See

- Source: [`src/main/displays.ts`](../../../../src/main/displays.ts)
- As built: [ADR-0007](../../../adr/0007-native-linux-runs-on-xwayland.md) (Linux displays)
