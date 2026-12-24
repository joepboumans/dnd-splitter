---
type: object
cluster: screens
universe: live
status: verified: 2026-12-21 411320d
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
- `Appearance`: `themeName` plus the DM's `custom` Themes; `READY_MADE_THEMES`.
- `themeFile` / `readThemeFile` for import and export; `usableAppearance` checks what settings hold.

Citations: `src/shared/theme.ts:1`, `:7`, `:24`, `:31`, `:48`, `:93`, `:113`, `:139`; `src/main/index.ts:37`, `:560`;
`src/renderer/src/dm/App.tsx:301`.

## Connected to

- **owns:** nothing.
- **owned-by:** main's settings.
- **joins:** [DM View](dm-view.md) (`applyTheme` in `src/renderer/src/dm/Appearance.tsx`).
- **looks-like-but-is-not:** Token or PC colours; the [Backdrop](../visibility/backdrop.md).

## If you change this

- **Hits:** `src/renderer/src/dm/styles.css` (the variables), `src/shared/theme.test.ts`, `e2e/appearance.spec.ts`,
  e2e colour assertions (`docs/agents/e2e.md`).
- **Does not hit:** the Table View window or the saved Project.

## Surfaces

| Surface | Role |
|---|---|
| DM | picks, edits, imports, exports Themes |
| settings.json | keeps `appearance` |

## See

- Source: [`src/shared/theme.ts`](../../../../src/shared/theme.ts)
