---
type: object
cluster: effects
universe: live
status: verified: 2026-12-22 603bc7b
title: Marker Texture
entity: src/renderer/src/render/markerTextures.ts
description: "The animated outline of an Effect Marker, picked by its Spell or damage type; off with the Animations switch."
---

# Marker Texture

The texture drawn along an Effect Marker's outline on both screens, in place of the plain line, while Animations are
on. Uploading them is planned (#286); until then there are built-in stand-ins only.

## Why this shape

The outline is a band `Mesh` in the `markers` container, so it takes the marker fades and the Token mask with it. Its
frames change in place and never scroll. The marker carries what picks the texture (`spellId`, `damageType`), not the
texture, so changing one changes every marker that uses it.

## Shape

- `textureOf`: the Spell's own, else its damage type's, else null (plain line). No Spell has its own yet: `spells` is
  the empty map #286 fills.
- A texture is its frames, `Texture[]`, each tiling along the outline. Stand-ins (`STAND_INS`): fire, cold, lightning,
  acid, necrotic, radiant; 8 frames, one per `FRAME_MS`.
- `markerBand`: the strip's geometry, `BAND_SQUARES` wide, a whole number of tiles around.
- Growing in is separate and every marker does it: the Session gives a marker `placedAt` when it is placed, never saved
  or undone, and `drawMarkers` draws it at `growthOf` of its size (`grownMarker`).
- The Animations switch: `animations` in `settings.json`, `dm:set-animations`; to the DM Screen in `app:status`, to the
  Player Screen as the second value of `model:player`. Off makes no meshes.

Citations: `src/renderer/src/render/markerBand.ts:13`, `:31`; `src/renderer/src/render/markerTextures.ts:7`, `:9`,
`:17`, `:71`; `src/renderer/src/render/markers.ts:11`; `src/core/effectMarkers.ts:33`, `:43`;
`src/core/session/index.ts:301`; `src/main/index.ts:535`.

## Connected to

- **owned-by:** [Effect Marker](effect-marker.md) (its `spellId` and `damageType`).
- **joins:** [Spell](../library/spell.md) and [Spell area](spell-area.md), which give the marker those.
- **looks-like-but-is-not:** the marker's `colour`, which still fills it; the
  [Fog Edge](../visibility/fog-and-fog-edge.md), which is per Map and waits for Send.

## If you change this

- **Hits:** both screens through `drawMarkers`, `src/renderer/src/render/markerBand.test.ts`,
  `src/core/effectMarkers.test.ts`, `src/core/markerTextureSession.test.ts`, `e2e/markerTextures.spec.ts`.
- **Does not hit:** Send, [Unsent Changes](../screens/unsent-changes.md) or the saved Project's format.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | sees them; turns Animations on or off in the Player Screen settings |
| Player Screen | sees them live |

## See

- Specs: #285 (as built), #286 (upload per damage type and per Spell); follow-ups #287, #288.
- Decided in: wayfinder map #253, prototype #266 (branches `prototype/spell-animations`, `research/spell-animations`).
- Word: `GLOSSARY.md`, Marker Texture.
