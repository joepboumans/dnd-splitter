---
type: object
cluster: screens
universe: live
status: verified: 2026-12-24 7f97b12
title: Theme
entity: src/shared/theme.ts
description: "The colours of the DM View's own controls; a device setting."
---

# Theme

The colours of the DM View's controls, one CSS variable per role (`Theme` in `src/shared/theme.ts`).

## Why this shape

A device setting in `settings.json`, never in a Project, so a Project looks the same on any machine. Meaning colours
(health, damage, PCs, Conditions, Tokens, Effect Markers), the Map, the Fog and the whole Table View window are not
Theme roles: they must not change with taste.

## Shape

- `THEME_ROLES` (27 roles), `MAIN_ROLES` shown first; `Theme`: `name`, `mode`, `colours`.
- `Appearance`: `themeName` plus the DM's `custom` Themes; `READY_MADE_THEMES`: Default, Dark, Light, Parchment, High contrast.
- `DEFAULT` is the Theme of a first start and the fallback when the chosen one is gone. `DARK` fills the roles a Theme
  file lacks.
- `themeFile` / `readThemeFile` for import and export; `usableAppearance` checks what settings hold,
  and keeps an own Theme named "Default" as "Default (2)".
- `movedFromDark`: `readSettings` moves Dark to Default once; `movedToDefaultTheme` in the settings remembers it.

Citations: `src/shared/theme.ts:1`, `:7`, `:24`, `:31`, `:37`, `:50`, `:62`, `:108`, `:128`, `:151`, `:157`, `:178`;
`src/main/projectStore.ts:73`, `:104`; `src/main/index.ts:37`, `:560`; `src/renderer/src/dm/App.tsx:295`.

## Connected to

- **owns:** nothing.
- **owned-by:** main's settings.
- **joins:** [DM View](dm-view.md) (`applyTheme` in `src/renderer/src/dm/Appearance.tsx`).
- **looks-like-but-is-not:** Token or PC colours; the [Backdrop](../visibility/backdrop.md).

## If you change this

- **Hits:** `src/renderer/src/dm/styles.css` (the variables; its `:root` repeats Default's colours for the first
  paint), `src/shared/theme.test.ts`, `e2e/appearance.spec.ts`,
  e2e colour assertions (`docs/agents/e2e.md`).
- **Does not hit:** the Table View window or the saved Project.

## Surfaces

| Surface | Role |
|---|---|
| DM | picks, edits, imports, exports Themes |
| settings.json | keeps `appearance` and `movedToDefaultTheme` |

## See

- Source: [`src/shared/theme.ts`](../../../../src/shared/theme.ts)
