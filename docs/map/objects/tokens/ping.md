---
type: object
cluster: tokens
universe: live
status: verified: 2027-01-02 da906386
title: Ping
entity: src/core/ping.ts
description: "A short animation the DM sets off on a Token or point; live and never saved."
---

# Ping

A 2.5 s animation the DM sets off on a Token or a Map point, live on both screens (`PingList`).

## Why this shape

A Ping must reach players now, not at the next Send, and must never change the Project. So it lives outside
`PrepState` and the saved file, takes ids from its own counter rather than Session's, and expires by clock: old
Pings are dropped whenever the list is read, so no timer runs. Players see one only where they could see its target.

## Shape

- `PING_MS = 2500`; `PingList.add` (a new Ping on a Token replaces the running one), `PingList.on(mapId)`.
- Command `ping`: `undo: 'none'` and in `UNSAVED_COMMANDS`, so main broadcasts without saving.
- Players see it on the Shown Map only, and only when its Token is visible or its point is clear of Fog as last Sent
  (`pingsPlayersSee`, `pointClearOfFog`). One on a Token travelling its Path goes with it, and waits while the Token is
  under Fog, since Pings go over the Fog (`drawPings`, #245); a Token only passing through has none.
- Looks: rings in the Theme's `map-ping` with a dark edge; one players cannot see is grey and dashed, with a caption (DM View).
- Session takes a `now` clock so tests can drive time.

Citations: `src/core/ping.ts:8`, `:11`, `:23`; `src/core/types.ts:157`; `src/core/session/index.ts:170`, `:249`, `:1066`,
`:1355`; `src/main/index.ts:315`; `src/renderer/src/player/main.ts:224`; `src/renderer/src/render/ping.ts:45`.

## Connected to

- **owns:** nothing stored.
- **owned-by:** [Session](../project/session.md) (`pings`).
- **joins:** [Token](token.md), [Area](../visibility/area.md) and [Clearing](../visibility/clearing.md) visibility.
- **looks-like-but-is-not:** an [Effect Marker](../effects/effect-marker.md), which stays until removed; the [Ruler](ruler.md), which shows over Fog.

## If you change this

- **Hits:** `src/renderer/src/render/ping.ts` and `src/renderer/src/render/pingRings.ts`, both screens' draw loops, `src/core/pingSession.test.ts`,
  `e2e/ping.spec.ts`.
- **Does not hit:** the saved file, undo, Unsent Changes.

## Surfaces

| Surface | Role |
|---|---|
| DM View | sets off Pings |
| Table View window | draws those it may see |

## See

- Source: [`src/core/ping.ts`](../../../../src/core/ping.ts)
