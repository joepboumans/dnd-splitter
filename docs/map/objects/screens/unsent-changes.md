---
type: object
cluster: screens
universe: live
status: verified: 2026-12-22 3b2d4e4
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
- What Send and Revert do step by step: [Send and Revert](../../processes/send-and-revert.md).

Citations: `src/core/types.ts:993`; `src/core/session/index.ts:469`, `:1120`, `:1188`, `:1349`;
`src/core/session/state.ts:210`, `:223`; `src/main/index.ts:376`.

## Connected to

- **owns:** nothing; it is computed.
- **owned-by:** [Session](../project/session.md).
- **joins:** `SentState`, [Player Screen](player-screen.md).
- **looks-like-but-is-not:** unsaved changes (autosave), which is about the file.

## If you change this

- **Hits:** `unsentChanges()`, `snapshotForSend()`, Revert, `SentState` and [Project file](../project/project-file.md)
  when something new reaches players, the Send box (`src/renderer/src/dm/SendBox.tsx`).
- **Does not hit:** live state (Effect Markers, Combat, Pings, the Ruler).

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | Send box and button, Revert |
| Player Screen | changes only on Send |

## See

- Source: [`src/core/session/index.ts`](../../../../src/core/session/index.ts)
- As built: [ADR-0006](../../../adr/0006-player-screen-changes-only-on-send.md), [ADR-0026](../../../adr/0026-tokens-travel-their-path-on-send.md)
