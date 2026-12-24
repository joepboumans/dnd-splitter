---
type: object
cluster: effects
universe: live
status: verified: 2026-12-24 b0d92d8
title: Marker Texture
entity: src/renderer/src/render/markerTextures.ts
description: "The animated outline of an Effect Marker, picked by its Spell or damage type; built in or uploaded."
---

# Marker Texture

The texture drawn along an Effect Marker's outline on both screens, in place of the plain line, while Animations are
on: a built-in one, drawn live (#449), in its own colours or repainted in the DM's (#451), or a PNG sprite sheet the DM
uploads for a damage type or a Spell (#286).

## Why this shape

The outline is a band `Mesh` in the `markers` container, so it takes the marker fades and the Token mask with it. Its
texture changes in place and never scrolls. The marker carries what picks the texture (`spellId`, `damageType`), not the
texture, so changing one changes every marker that uses it. Choices are kept as [Condition Icons](../library/condition-icon.md)
are (ADR-0032): in the Library, copied into a Project that uses them, the Library's winning on this computer.

## Shape

- `drawnTexture` is the one place that says which a marker is drawn with: the one chosen for its Spell, else the Spell's
  default (`defaultSpellTexture`: only `srd:darkness` and `srd:fog cloud`), else the one chosen for its damage type, else that
  one's default (`defaultTexture`, the built-in one with its name), else null for a plain line. `textureOf` gives only
  the chosen one, which is what a Project carries; defaults are never stored.
- `SRD_SPELLS` carry their default as `texture`, so the Library copy an edit makes starts with it.
- A `MarkerTexture` is a choice as stored: a `BuiltInMarkerTexture` (`builtIn`, one of `BUILT_IN_TEXTURES`, and an optional
  `colour`) or an `UploadedMarkerTexture`. `readMarkerTexture` reads both; `storedMarkerTexture` checks a new one.
- `shownColour` (#453): a marker in exactly its default colour (`damageColour`) shows in the picked `colour` of its `drawnTexture`, else in
  its own; the stored `colour` never changes. `markerColour` gives it to `drawMarkers` for the fill, plain line and Origin dot,
  Animations on or off. #424 is to store that nobody coloured a marker, in place of the comparison.
- An upload has `image` (a content id), `frames`, `layout` (`row` or `column`). `checkMarkerTexture`
  is the one check, in main and in Session: a PNG, not too large, dividing evenly (`frameRects`).
- Library: `setMarkerTexture` (the Textures tab), `markerTextures()`, a Spell's `texture` (the Spell editor); both choose with `BuiltInTextureFields`; files in `marker-textures/`. Session:
  `SessionMarkerTextures`; both screens' models carry `markerTextures`, the Project file those its markers use.
- The open Project follows a Library edit through `editLibrary`. Its own copy of a texture goes only when the DM switches
  a Spell to From damage type, or presses Back to default.
- Built in: all ten are drawn live. A damage type without a default has a plain line until the DM chooses one.
- Live: a shader per look in `LIVE_LOOKS`, repeating every `PERIOD` along and every 6 s. `liveStrip` draws one tile, at
  most 30 times a second and as high as it shows on screen, shared by every marker and preview in its colour at about that
  size. `repaint` gives it the DM's colour by lightness: dark stays dark, the brightest goes to white (`white`, 0 for darkness).
  Its `start` puts the look's solid inner edge on the true boundary. Shaders compile in the background the first time a
  look shows; until then its strip is empty.
- Cold has a `still` (#450): its crystals and rime are drawn once per strip size, under the dimmest and the brightest
  light; its `look` moves the light between the two and adds glints, mist and snow. The still is in the original colours
  and shared by all: `repaint` comes after it. Each crystal is fitted between the boundary and the outer edge, so neither
  cuts one off.
- Frames (uploads): `Texture[]`, one per `FRAME_MS`. An upload is a plain line until it is read.
- Geometry, a whole number of tiles around: `outwardBand` for live ones, from the boundary outward and round at corners,
  `liveBandSquares` wide (0.8 Square; less on a marker under 10 ft across, 0.4 on a 5 ft line); `markerBand` for
  uploads, over the outline, `BAND_SQUARES` wide.
- Both kinds advance in the mesh's `onRender`, so they pause with the window.
- Growing in is separate and every marker does it: the Session gives a marker `placedAt` when it is placed, never saved
  or undone, and `drawMarkers` draws it at `growthOf` of its size (`grownMarker`).
- The Animations switch: `animations` in `settings.json`, `dm:set-animations`; to the DM View in `app:status`, to the
  Table View window as the second value of `model:player`. Off makes no meshes.

Citations: `src/core/markerTexture.ts:14`, `:20`, `:26`, `:29`, `:67`, `:72`, `:81`, `:103`, `:135`, `:143`, `:171`; `src/core/areaEffects.ts:192`; `src/core/session/markerTextures.ts:24`;
`src/core/session/index.ts:316`, `:320`, `:766`; `src/main/libraryStore.ts:76`, `:488`, `:496`, `:643`;
`src/main/index.ts:541`, `:678`; `src/renderer/src/render/markerBand.ts:20`, `:70`, `:83`;
`src/renderer/src/render/markerTextures.ts:12`, `:14`, `:64`, `:91`; `src/renderer/src/dm/BuiltInTextureFields.tsx:24`;
`src/renderer/src/render/liveTextures.ts:37`; `src/renderer/src/render/liveLooks.ts:447`, `:459`; `src/renderer/src/render/markers.ts:13`;
`src/core/effectMarkers.ts:33`, `:43`.

## Connected to

- **owned-by:** [Effect Marker](effect-marker.md) (its `spellId` and `damageType`); uploads by the [Library](../library/library.md),
  copied into the [Project file](../project/project-file.md).
- **joins:** [Spell](../library/spell.md) and [Spell area](spell-area.md), which give the marker those.
- **looks-like-but-is-not:** the marker's `colour`, which fills it unless `shownColour` gives the texture's; the
  [Fog Edge](../visibility/fog-and-fog-edge.md), which is per Map and waits for Send.

## If you change this

- **Hits:** both screens through `drawMarkers`, the previews (`MarkerTexturePreview`),
  `src/renderer/src/render/markerBand.test.ts`,
  `src/core/effectMarkers.test.ts`, `src/core/markerTexture.test.ts`, `src/core/markerTextureSession.test.ts`,
  `src/main/libraryStore.test.ts`, `LibraryTexturesTab.tsx`, `BuiltInTextureFields.tsx`, `SpellEditor.tsx`, `TextureSheet.tsx`,
  `docs/library-schema.md`, `e2e/markerTextures.spec.ts`; the Project file format for a change to `MarkerTexture`.
- **Does not hit:** Send, [Unsent Changes](../screens/unsent-changes.md), Undo, or Library exports, which leave textures out.

## Surfaces

| Surface | Role |
|---|---|
| DM View | sees them; chooses and uploads them in the Library's Textures tab and the Spell editor; turns Animations on or off in the Table View settings |
| Table View window | sees them live |

## See

- Specs: #285 and #286 (as built), #447 (live, wider built-in ones; #449, #450, #451, #452 and #453 as built); follow-ups #287, #288.
- Decided in: wayfinder map #253, prototype #266 (branches `prototype/spell-animations`, `research/spell-animations`).
- Word: `GLOSSARY.md`, Marker Texture.
