---
type: object
cluster: screens
universe: live
status: verified: 2026-12-21 411320d
title: Player Display
entity: src/main/displays.ts
description: "Which monitor shows the Player Screen, Player Screen Mode and Identify."
---

# Player Display

The monitor the Player Screen fills, and the Player Screen Mode: Hidden, Windowed or Fullscreen. Decided in main.

## Why this shape

The DM's saved choice wins if that display is still connected; else the only extra display; else ask; else a
normal window. Table Scale needs the panel's real pixels, so Electron's scaled size is multiplied back by
`scaleFactor`, and a DM-typed resolution overrides the detected one.

## Shape

- `decidePlayerDisplay` → `use` / `ask` / `window`; `physicalResolution`; `tableScaleResolution`.
- Mode is main's `playerScreenShown` plus whether a display was picked (Fullscreen) or not (Windowed).
- Identify: `identifyDisplays` (`src/main/identify.ts`) numbers each screen.
- Choice saved in settings as `playerDisplayId`, never in a Project.

Citations: `src/main/displays.ts:16`, `:29`, `:35`; `src/main/identify.ts:30`; `src/main/index.ts:72`, `:242`, `:322`, `:984`.

## Connected to

- **owns:** the player window's place.
- **owned-by:** main.
- **joins:** [Player Viewport and Zoom](player-viewport-and-zoom.md) through the display's size; `DisplaySettings` in Session.
- **looks-like-but-is-not:** `DisplaySettings` (diagonal and resolution for Table Scale), which Session stores.

## If you change this

- **Hits:** `src/main/displays.test.ts`, the display picker in the DM Screen, `e2e/playerScreen.spec.ts`.
- **Does not hit:** core rules. It does reach the saved Project: a new resolution dispatches `setDisplay`, and
  `SavedState.display` is saved (`src/main/index.ts:310`).

## Surfaces

| Surface | Role |
|---|---|
| DM | picks a display, Identify |
| settings.json | keeps the choice |

## See

- Source: [`src/main/displays.ts`](../../../../src/main/displays.ts)
- As built: [ADR-0007](../../../adr/0007-native-linux-runs-on-xwayland.md) (Linux displays)
