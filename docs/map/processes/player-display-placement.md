---
type: process
status: verified: 2026-12-21 adeeda0
title: Player Display placement
description: "Where the Player Screen opens, and keeping Table Scale in step with the display."
consumes: [../objects/screens/player-display.md]
produces: [../objects/screens/player-screen.md, ../objects/screens/player-viewport-and-zoom.md]
---

# Player Display placement

Main decides which display the Player Screen goes on, opens or moves it, and keeps Session's display resolution in
step so [Table Scale](../objects/screens/player-viewport-and-zoom.md) stays true.

## Input → Movement → Output

The connected displays, the saved `playerDisplayId` and any typed resolution. `decidePlayerDisplay` picks one, asks,
or falls back to a window; `syncDisplayResolution` dispatches `setDisplay` when the resolution changed. Output: the
player window in place and a Session whose Table Scale matches the glass.

## Why this shape

Displays come and go mid-session. A Windowed Player Screen stays where the DM put it; a Fullscreen one follows its
display, or the choice is asked again. The DM is asked to pick only once they want the Player Screen up.

## Steps

1. `placePlayerScreen` → `decidePlayerDisplay` (`src/main/index.ts:321`; `src/main/displays.ts:16`).
2. `syncDisplayResolution` → `tableScaleResolution` → `setDisplay`, autosave (`src/main/index.ts:310`; `src/main/displays.ts:35`).
3. Show / hide: `showPlayerScreen`, `hidePlayerScreen` (`src/main/index.ts:340`, `:348`).
4. `display-added` / `-removed` / `-metrics-changed` re-run placement or resync (`src/main/index.ts:980`).

## If you change this

- **Hits:** `src/main/displays.ts`, `src/main/index.ts` window code, `src/main/displays.test.ts`, `e2e/playerScreen.spec.ts`.
- **Does not hit:** Session rules beyond `setDisplay`.

## Surfaces

| Surface | Role |
|---|---|
| DM | picks a display, shows and hides the Player Screen |
| OS | display events |

## See

- Objects: [Player Display](../objects/screens/player-display.md), [Player Viewport and Zoom](../objects/screens/player-viewport-and-zoom.md)
- Source: [`src/main/index.ts`](../../../src/main/index.ts)
