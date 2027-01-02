---
type: object
cluster: tokens
universe: live
status: verified: 2027-01-02 da906386
title: Token
entity: src/core/session/tokens.ts
description: "A monster or NPC on the Map, with Label, Image and Path (ADR-0010, 0026)."
---

# Token

A monster or NPC on a Map (`Token`), placed from a Library Stat Block. PCs are not Tokens.

## Why this shape

A Token carries its own copy of the Stat Block it was placed with (`statBlockCopyId`), so later Library edits never
change a monster already on the Map. Stat Block copies and Token Images live on Session outside `PrepState`, so undo
never copies image bytes or loses a copy. Tokens change for players only on Send (ADR-0010). A Path is an Unsent
Change: on Send, players see the Token travel it once, then it is cleared, from undo and redo too (ADR-0026). Fog covers
the hidden part of the way (#245).

## Shape

- `Token`: `statBlockId`, `statBlockCopyId`, `number` (Goblin 1, 2), `name`, `label` (initials + number, `tokenLabel`),
  `colour` (only one the DM picked), `size`, `centre` (Map pixels), `imageId`, `hiddenFromPlayers`, `healthHidden`,
  `path` (`TokenPath`: its waypoints, and an id of its own, so the same ones drawn again are another Path).
- Commands in `applyTokens`: `addToken` (joins a running Combat at once, marked new, ADR-0015), `moveToken` (drops
  the Path), `moveTokenAlongPath`, `nudge`, `updateToken`, `removeToken` (drops its Combatant and HP).
- Its colour in both views is `tokenColour`: the picked one, else its Stat Block copy's, else null, the Theme's (ADR-0037).
  `TokenView.colourPicked` shows "Use the default colour", which is `updateToken` with `colour: null`.
- Size and snapping: `tokenSquares`, `snapTokenCentre`, `isOnGrid`; movement in feet with the 5-10-5 rule
  (`src/core/movement.ts`).
- Visible to players at rest when part of its circle is clear of Fog (`circleClearOfFog`, ADR-0016, ADR-0030); touching an
  edge is not.
- Its Sent Path (`sentPath`) starts where players saw it at rest after the Send before, else as the DM drew it. A later
  Send that leaves the Token there keeps it, so a glide can finish; `TokenGlides` tells by `pathId` that it is no new one.
  It is dropped for a Token new or hidden from players in either Send, or under Fog all the way (`pathClearOfFog`). One that ends under Fog is in `passingTokens`, not `tokens`: the Table
  View window draws it only while it glides (`TokenGlides`), and it has no Strip card or Ping.
- Past the Map edge where there is no Fog (`bareOfFogPastMapEdge`), a Token not clear of Fog is left out (`TokenLayer.concealed`).
- Token Image: at most 512 px WebP, one per Stat Block however many Tokens share it (ADR-0012).
- Looks (#426): `TokenLayer` draws a dark disc or the Token Image in a band of its colour; on its turn a ring with four points
  outward. The DM View puts corner brackets round the selected one, outside all its rings. The turn ring, the brackets and the Path have a
  dark edge (#428; the last two with `strokeEdged`). The Path, DM View only, is dashed with an arrowhead.
- Its disc, band, rings, Dead cross and the squares and badges of its Condition Icons are `SmoothShapes` (#502): a shader works out how much of
  each pixel they cover, so their edges go without steps, whatever the graphics card smooths. The band and all rings are one shape
  (`tokenRings`), as nothing may show between two that touch; only the letters on the Concentration ring turn.
- Effect Markers leave out all a Token covers, `tokenShape`: the `silhouette` of its rings, Condition Icons and turns left. A ring added to
  `tokenRings` is in it by itself; a mark added to `drawMarks` that reaches past the rings goes in there too.
- What is written on it (Token Label, letters on the Concentration ring, symbol or letters and turns left of Condition Icons) is a `Writing` of
  `TokenText`, drawn for its size on the screen (#502). `TokenLayer.sharpenAtRest` draws it and the Wounds for a new size once the view and the
  Tokens stood still for 0.1 s: not while the zoom moves, nor for a Token that moves. `turnRings` turns the letters round the Concentration ring.
- Token Images have mipmaps, so one drawn small shows no patterns (#502).

Citations: `src/core/session/state.ts:51`, `:79`, `:341`; `src/core/session/tokens.ts:29`, `:42`, `:60`, `:77`, `:122`,
`:196`, `:208`; `src/core/tokens.ts:11`, `:19`, `:33`, `:57`, `:70`, `:85`; `src/core/movement.ts:1`; `src/core/session/index.ts:302`,
`:1255`, `:1842`, `:1858`; `src/renderer/src/player/transition.ts:126`; `src/renderer/src/render/tokens.ts:43`, `:62`, `:148`, `:157`, `:411`, `:461`, `:481`, `:610`; `src/renderer/src/render/smoothShapes.ts:70`, `:370`; `src/renderer/src/render/tokenText.ts:39`, `:55`; `src/renderer/src/render/edgedLine.ts:25`; `src/renderer/src/dm/MapView.ts:89`, `:789`.

## Connected to

- **owns:** its Path, Label, Token Image reference.
- **owned-by:** [Map](../project/map.md) (`tokens`; HP in `tokenHp`).
- **joins:** a [Stat Block](../library/stat-block.md) copy; a monster [Combatant](../combat/combat-and-combatant.md);
  [Health and Wounds](../combat/health-and-wounds.md).
- **looks-like-but-is-not:** a PC (`Pc`: a name, a colour and a Character Sheet); an
  [Effect Marker](../effects/effect-marker.md).

## If you change this

- **Hits:** `playerTokenView` / `sentTokenView`, `SentState.tokens` and `tokenIds` in
  [Unsent Changes](../screens/unsent-changes.md), Revert's `revertedTokens`, Combat (`src/core/session/combat.ts`),
  `src/renderer/src/render/tokens.ts`, `smoothShapes.ts` and `tokenText.ts`, [Project file](../project/project-file.md) (`token-images/`, `statBlocks`),
  `e2e/tokens.spec.ts`, `e2e/tokenPaths.spec.ts`, `e2e/sharpTokens.spec.ts`.
- **Does not hit:** the Library: placing copies from it, nothing writes back.

## Surfaces

| Surface | Role |
|---|---|
| DM View | places, drags, nudges, plans Paths; Stack picker on overlaps |
| Table View window | sees Tokens as last Sent, travelling their Path, also into, out of and across Fog |

## See

- Source: [`src/core/session/tokens.ts`](../../../../src/core/session/tokens.ts)
- As built: [ADR-0010](../../../adr/0010-tokens-change-only-on-send.md), [ADR-0026](../../../adr/0026-tokens-travel-their-path-on-send.md)
