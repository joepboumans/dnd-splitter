---
type: process
status: verified: 2027-01-02 da906386
title: Send and Revert
description: "The DM pushes the Open Map to players, or throws away what was not sent."
consumes: [../objects/screens/unsent-changes.md, ../objects/project/map.md]
produces: [../objects/screens/table-view-window.md]
---

# Send and Revert

Send makes players see the Open Map as it is now; Revert makes the Open Map what players last saw.

## Input → Movement → Output

The Open Map's prep state and `MapLive`. Send snapshots it into `SentState` and makes it the Shown Map; Revert
rebuilds the Map from that snapshot as one undo step. Output: a new `playerModel()`, or a DM View that matches it.

## Why this shape

Players see only what the DM chose (ADR-0006). Live state (Effect Markers, Combat, Pings, the Ruler, Note Pins, Area names) is
outside the snapshot, so Revert keeps it. Each Map keeps its own last Send, so switching Maps never loses one.

## Steps

1. Send (`case 'send'`): `snapshotForSend()`, prune Handout images, Shown Map = Open Map, clear every Token's Path,
   in undo and redo too (`dropSentPaths`). The snapshot keeps a Path only as players may see it travelled (`sentPath`,
   ADR-0026) (`src/core/session/index.ts:1163`, `:1230`, `:1255`, `:1858`).
2. Players: `playerModel()` reads `SentState` plus live markers and combat; Tokens that only pass through on their Path are
   apart, in `passingTokens` (`src/core/session/index.ts:1281`).
3. On the table: a Send on the Map players see shows at once. Another Map, or a new Map Piece on the same one, waits for its images, which mostly are
   there as the Open Map is loaded ahead (#517), and then everything Sent changes in one frame (#516, `take()` in `src/renderer/src/player/incoming.ts:80`). Until then players keep the old picture,
   Fog and Tokens included; `whileMapLoads` (`src/renderer/src/player/transition.ts:210`) says what still goes on live in it. A later Send
   takes the place of the one that waits. An image that can't be loaded is not waited for, and after 5 seconds (`IMAGES_LIMIT_MS`) none is:
   then the Backdrop is where it would be.
4. Revert: does nothing before a first Send or with nothing unsent; else rebuilds Areas, Tokens, pieces, Clearings,
   Fog Edge, Backdrop and pins from `SentState`, and records the discarded live state in the undo step
   (`src/core/session/index.ts:483`).
5. Black out: `blackOutTableViewWindow` clears every Map's Send (on opening another Project) (`:1170`).
6. Which button the Send box has: `sendBoxState` (`src/renderer/src/dm/sendBoxRules.ts:17`). With the Table View window Hidden nothing can be Sent
   (`dm:dispatch` refuses it, `src/main/index.ts:310`, and Enter does nothing), so Show Table View is in Send's place. While no Map of the Project was Sent
   (`shownMapId` is null, not `nothingSent`, which is about the Open Map) it is **Show and Send** (#518).
7. Show and Send: one call, `dm:show-and-send` (`src/main/index.ts:539`). It Sends in the Session and then shows the window, where Show Table View would,
   so its first picture is that Map. A Send that fails opens no window. Show Table View in Settings never Sends.

## If you change this

- **Hits:** `SentState`, `unsentChanges()`, `snapshotForSend()`, Revert's rebuild, `src/core/session.test.ts`,
  `src/renderer/src/dm/SendBox.tsx`, `src/renderer/src/dm/sendBoxRules.ts`, `e2e/sendBox.spec.ts`, and for Show and Send `e2e/tableViewAppears.spec.ts`.
  Something new that is Sent: see that it is not in `whileMapLoads`, or it shows before its Map (`e2e/sentMapReplaces.spec.ts`).
- **Does not hit:** live state or the Library.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Send button and box, Show and Send, Revert |
| Table View window | changes on Send, in one go once the images of the Sent Map are there; Show and Send opens it |

## See

- Objects: [Unsent Changes](../objects/screens/unsent-changes.md), [Token](../objects/tokens/token.md), [Handout](../objects/notes/handout.md)
- Source: [`src/core/session/index.ts`](../../../src/core/session/index.ts), [`src/renderer/src/player/main.ts`](../../../src/renderer/src/player/main.ts)
- As built: [ADR-0006](../../adr/0006-player-screen-changes-only-on-send.md)
