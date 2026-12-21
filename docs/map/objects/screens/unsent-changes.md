---
type: object
cluster: screens
universe: live
status: verified: 2026-12-21 411320d
title: Unsent Changes
entity: src/core/session/index.ts
description: "What the DM changed but has not sent; Send and Revert (ADR-0006)."
---

# Unsent Changes

What differs between the Open Map now and its last Send (`UnsentChanges`); the Send button shows its count.

## Why this shape

The Player Screen changes only on Send (ADR-0006), so the DM can prepare in view of the table. Each Map keeps its
own last Send (`MapLive.sent`) and counts against it. Area names and Note Pins never reach players and do not count;
Effect Markers and combat are live and never unsent.

## Shape

- `UnsentChanges`: `count`, `nothingSent`, `otherMapShown`, `areaIds`, `removed`, `tokenIds`, `removedTokens`, and
  flags for Clearings, Fog Edge, Calibration, Map Pieces, Player Viewport, grid overlay, Backdrop and Handouts.
- **Send** (`case 'send'`): snapshots `SentState`, makes the Open Map the Shown Map, and clears each Token's Path
  after players see it once (ADR-0026).
- **Revert**: brings the Open Map back to its last Send as one undo step, keeping Effect Markers, Area names and
  combat.
- main refuses a Send while the Player Screen is not shown.

Citations: `src/core/types.ts:948`; `src/core/session/index.ts:451`, `:1063`, `:1131`, `:1282`;
`src/core/session/state.ts:205`, `:218`; `src/main/index.ts:375`.

## Connected to

- **owns:** nothing; it is computed.
- **owned-by:** [Session](../project/session.md).
- **joins:** `SentState`, [Player Screen](player-screen.md).
- **looks-like-but-is-not:** unsaved changes (autosave), which is about the file.

## If you change this

- **Hits:** `unsentChanges()`, `snapshotForSend()`, Revert, `SentState` and [Project file](../project/project-file.md)
  when something new reaches players, the Send box (`src/renderer/src/dm/SendBox.tsx`).
- **Does not hit:** live state (Effect Markers, Combat, Pings).

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | Send box and button, Revert |
| Player Screen | changes only on Send |

## See

- Source: `src/core/session/index.ts`
- As built: [ADR-0006](../../../adr/0006-player-screen-changes-only-on-send.md), [ADR-0026](../../../adr/0026-tokens-travel-their-path-on-send.md)
