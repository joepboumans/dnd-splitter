---
type: object
cluster: screens
universe: live
status: verified: 2026-12-24 7f97b12
title: Theme
entity: src/shared/theme.ts
description: "The colours of the DM View's own controls and of what both screens draw on the Map; a device setting."
---

# Theme

The colours of the DM View's controls, one CSS variable per role, and of what both screens draw on the Map (`Theme` in
`src/shared/theme.ts`).

## Why this shape

A device setting in `settings.json`, never in a Project: it is the DM's taste and eyesight. It reaches the Table View
window at once, apart from Send, because a colour change reveals nothing (ADR-0037). Meaning colours (health, damage,
PCs and sides, Concentration), the Grid, the Ruler, the Fog and the Backdrop are not Theme roles.

## Shape

- `THEME_ROLES` (40 roles), `MAIN_ROLES` shown first, the 13 `MAP_ROLES` not in the Theme editor yet (#423); `Theme`: `name`, `mode`, `colours`.
- Drawing code asks `mapColour(role)` (`src/renderer/src/render/mapColours.ts`) as it draws; `mapColours(theme)` makes the
  13 `#rrggbb`. The DM View sets them through `MapView.setMapColours`, the Table View window from `onTheme` (`app:theme`).
- A Token or Effect Marker with colour null in a view is drawn in `map-token` or `map-marker`.
- `Appearance`: `themeName` plus the DM's `custom` Themes; `READY_MADE_THEMES`: Default, Dark, Light, Parchment, High contrast.
- `DEFAULT` is the Theme of a first start and the fallback when the chosen one is gone. `DARK` fills the roles a Theme
  file lacks.
- `themeFile` / `readThemeFile` for import and export; `usableAppearance` checks what settings hold,
  and keeps an own Theme named "Default" as "Default (2)".
- `movedFromDark`: `readSettings` moves Dark to Default once; `movedToDefaultTheme` in the settings remembers it.

Citations: `src/shared/theme.ts:1`, `:9`, `:15`, `:33`, `:40`, `:53`, `:69`, `:82`, `:139`, `:142`, `:162`, `:185`, `:191`, `:212`;
`src/renderer/src/render/mapColours.ts:8`, `:15`; `src/main/projectStore.ts:73`, `:104`; `src/main/index.ts:37`, `:132`, `:565`; `src/renderer/src/dm/App.tsx:296`, `:628`;
`src/renderer/src/player/main.ts:206`.

## Connected to

- **owns:** nothing.
- **owned-by:** main's settings.
- **joins:** [DM View](dm-view.md) (`applyTheme` in `src/renderer/src/dm/Appearance.tsx`).
- **joins:** [Table View window](table-view-window.md) (`sendTheme` in `src/main/index.ts`).
- **looks-like-but-is-not:** picked Token or PC colours; the [Backdrop](../visibility/backdrop.md).

## If you change this

- **Hits:** `src/renderer/src/dm/styles.css` (the variables; its `:root` repeats Default's colours for the first
  paint), `src/shared/theme.test.ts`, `e2e/appearance.spec.ts`, `e2e/themeMap.spec.ts`,
  e2e colour assertions (`docs/agents/e2e.md`).
- **Does not hit:** the saved Project, Unsent Changes or Undo.

## Surfaces

| Surface | Role |
|---|---|
| DM | picks, edits, imports, exports Themes |
| players | see the Map drawn in it |
| settings.json | keeps `appearance` and `movedToDefaultTheme` |

## See

- Source: [`src/shared/theme.ts`](../../../../src/shared/theme.ts)
