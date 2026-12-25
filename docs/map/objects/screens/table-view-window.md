---
type: object
cluster: screens
universe: live
status: verified: 2026-12-25 f857069
title: Table View window
entity: src/renderer/src/player/main.ts
description: "The display-only window the players see."
---

# Table View window

The display-only window the players see: the Shown Map as last Sent, under Fog, plus live Effect Markers, Pings, the Ruler,
Handouts and the Turn Order Strip (`src/renderer/src/player/main.ts`, loaded from `player.html`).

## Why this shape

Players must never see something the DM has not chosen to show. So it draws only `playerModel()`, built from the
last Send (`SentState`), not from the DM's working state; a null model keeps it black. Effect Markers, combat,
Pings and the Ruler are the exception: live by design (ADR-0008, ADR-0013).

## Shape

- `render()` draws the model; nothing Sent yet means `world.visible = false` (black).
- `tokens` are the Tokens players see at rest. `passingTokens` end under Fog and are drawn only while `TokenGlides` has them on
  their Path (ADR-0026, #245); `tokens.concealed` leaves out a Token past the Map edge where no Fog covers it.
- The Strip and the Tokens are drawn only when their key (`drawnStrip`, `drawnTokens`) changes (#461): anything new they depend on goes in that key.
- Drawing helpers come from `src/renderer/src/render/` (shared with the DM View); Strip and Handouts from
  `src/renderer/src/player/`.
- `TableViewWindowModel` is the whole contract, but for the [Theme](theme.md), which comes by itself (`onTheme`).

Citations: `src/renderer/src/player/main.ts:171`, `:193`, `:200`, `:219`; `src/renderer/src/player/transition.ts:125`; `src/core/types.ts:904`;
`src/core/session/index.ts:1259`; `src/core/session/state.ts:239`.

## Connected to

- **owns:** nothing stored.
- **owned-by:** main, placed by [Table Display](table-display.md).
- **joins:** `SentState` via `playerModel()`; [Table View rectangle](table-view-rectangle-and-table-zoom.md).
- **looks-like-but-is-not:** a second DM view; it has no controls.

## If you change this

- **Hits:** `TableViewWindowModel` and `playerModel()`, `src/renderer/src/render/` (shared drawing), e2e pixel checks
  (`e2e/pixels.ts`).
- **Does not hit:** [Unsent Changes](unsent-changes.md) counting, unless what players see changes.

## Surfaces

| Surface | Role |
|---|---|
| players | look at it |
| DM | shows, hides and places it |

## See

- Source: [`src/renderer/src/player/main.ts`](../../../../src/renderer/src/player/main.ts)
- As built: [ADR-0006](../../../adr/0006-player-screen-changes-only-on-send.md)
