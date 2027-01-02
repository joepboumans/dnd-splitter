---
type: object
cluster: effects
universe: live
status: verified: 2027-01-02 da906386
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
are (ADR-0032): in the Library, copied into a Project that uses them, the Library's winning on this computer. Unlike an
icon, a default put back is remembered and wins too, and a damage type's upload is kept (#447).

## Shape

- `textureOf` is the one place that says which a marker is drawn with: the one chosen for its Spell, else the Spell's
  default (`defaultSpellTexture`: only `srd:darkness` and `srd:fog cloud`), else the one chosen for its damage type, else that
  one's default (`defaultTexture`, the built-in one with its name), else null for a plain line. `drawnTexture` gives
  just that texture. `textureOf` also says what it was `chosenFor`, null for a default: a Project carries only the chosen ones.
- A default is worked out, not stored, with one exception: `SRD_SPELLS` carry theirs as `texture`, so the Library copy an
  edit makes starts with it and stores it, as a choice like any other.
- `isBuiltIn` and `isUpload` tell the two kinds apart. A `MarkerTexture` is a choice as stored: a `BuiltInMarkerTexture` (`builtIn`, one of `BUILT_IN_TEXTURES`, and an optional
  `colour`) or an `UploadedMarkerTexture`. `readMarkerTexture` reads both; `storedMarkerTexture` checks a new one.
- `shownColour` (#453): a marker without a `colour` shows in the picked `colour` of its `drawnTexture`, else in its damage
  type's (`damageColour`), else null: the Theme's. `Session` puts that in the marker's view, for the Map, the marker list, the
  colour field and the Stack picker alike. `markerColour` gives it to `drawMarkers` for the fill, plain line and Origin dot,
  Animations on or off.
- An upload has `image` (a content id), `frames`, `layout` (`row` or `column`). `checkMarkerTexture`
  is the one check, in main and in Session: a PNG, not too large, dividing evenly (`frameRects`).
- `PutBackToDefault` (`{ default: true }`, `isPutBack`) is the Library's word that the DM put a default back; no entry means never
  chosen, and only then is the Project's texture drawn. For a Spell the editor says it (`editedSpell`) and `updateSpell` writes it; an edit
  that names no `texture` leaves the Spell's as it is. Screens' models and Project files never hold it.
- A kept upload is `upload` in a damage type's built-in or default entry (`libraryKeptUploads`, `LibraryView.keptUploads`).
  `setDamageTypeTexture` moves it there, `chooseKeptUpload` takes it back; `null` (Back to default) and a new upload drop it.
  One whose image is missing stays in the entry but is not offered; uploading the same image again mends a missing or damaged file.
- Library: `setMarkerTexture` (its Item window, from the Vault window's Marker Textures), `markerTextures()`, a Spell's `texture` (the Spell editor); both choose with `BuiltInTextureFields`; files in `marker-textures/`. Session:
  `SessionMarkerTextures`; both screens' models carry `markerTextures`, the Project file those its markers use.
- The open Project follows a Library edit through `editLibrary`, which also has the Library keep an upload only the Project had when the DM
  chooses a built-in one, unless the Library has one of its own. The Project's own copy goes only when the DM switches a Spell to From damage type, or puts a damage type's default back.
- The Spell editor starts from the Project's texture when the Library has no choice (`SpellTexturesContext`), and saves it only when the DM changes it.
- Built in: all ten are drawn live. A damage type without a default has a plain line until the DM chooses one.
- Live: a shader per look in `LIVE_LOOKS`, repeating every `PERIOD` along and every 6 s. `liveStrip` draws one tile, at
  most 30 times a second and as high as it shows on screen, shared by every marker and preview in its colour at about that
  size. `repaint` gives it the DM's colour by lightness: dark stays dark, the brightest goes to white (`white`, 0 for darkness),
  and what a look marks `black` (Darkness's core) stays so. Its `start` puts the look's solid inner edge on the true boundary.
- Shaders compile in the background the first time a look shows. `liveState` says how far that is; a marker has its plain
  line until 'ready', and for good when they fail or there is no WebGL 2.
- Cold has a `still` (#450): its crystals and rime are drawn once per strip size, under the dimmest and the brightest
  light; its `look` moves the light between the two and adds glints, mist and snow. The still is in the original colours
  and shared by all: `repaint` comes after it. Each crystal is fitted between the boundary and the outer edge, so neither
  cuts one off.
- Frames (uploads): `Texture[]`, one per `FRAME_MS`. An upload is a plain line until it is read.
- Geometry, a whole number of tiles around: `outwardBand` for live ones, from the boundary outward and round at corners,
  `liveBandSquares` wide (0.8 Square; less on a marker under 10 ft across, 0.4 on a 5 ft line); `markerBand` for
  uploads, over the outline, `BAND_SQUARES` wide.
- Both kinds advance in the mesh's `onRender`, so they pause with the window. That is also how `animates` (`src/renderer/src/render/stillLayer.ts`) knows
  the Map has to be drawn 30 times a second while nothing else changes (ADR-0040): a texture that changes another way has to be reported, or it stands still.
- Growing in is separate and every marker does it: the Session gives a marker `placedAt` when it is placed, never saved
  or undone, and `drawMarkers` draws it at `growthOf` of its size (`grownMarker`).
- The Animations switch: `animations` in `settings.json`, `dm:set-animations`; to the DM View in `app:status`, to the
  Table View window as the second value of `model:player`. Off makes no meshes, and the previews show one still picture (`AnimationsContext`).

Citations: `src/core/markerTexture.ts:15`, `:21`, `:27`, `:30`, `:53`, `:60`, `:62`, `:64`, `:88`, `:98`, `:104`, `:125`, `:157`, `:165`, `:193`; `src/core/areaEffects.ts:204`; `src/core/session/markerTextures.ts:26`;
`src/core/session/index.ts:320`, `:326`, `:774`; `src/main/libraryStore.ts:79`, `:518`, `:529`, `:536`, `:577`, `:676`;
`src/main/index.ts:461`, `:616`; `src/renderer/src/render/markerBand.ts:33`, `:78`, `:91`;
`src/renderer/src/render/markerTextures.ts:13`, `:15`, `:64`, `:92`, `:113`; `src/renderer/src/render/stillLayer.ts:22`; `src/renderer/src/dm/BuiltInTextureFields.tsx:25`;
`src/renderer/src/render/liveTextures.ts:50`, `:59`; `src/renderer/src/render/liveLooks.ts:474`, `:490`; `src/renderer/src/render/markers.ts:18`; `src/renderer/src/dm/animations.ts:4`;
`src/renderer/src/dm/TextureSheet.tsx:21`; `src/renderer/src/dm/SpellEditor.tsx:33`; `src/core/libraryMarkerTextures.ts:31`, `:41`;
`src/core/library.ts:1093`; `src/core/spellDraft.ts:86`;
`src/core/effectMarkers.ts:33`, `:43`.

## Connected to

- **owned-by:** the [Library](../library/library.md), which keeps every choice, built-in or uploaded; those its markers use are
  copied into the [Project file](../project/project-file.md). [Effect Marker](effect-marker.md) picks one by its `spellId` and `damageType`.
- **joins:** [Spell](../library/spell.md) and [Spell area](spell-area.md), which give the marker those.
- **looks-like-but-is-not:** the marker's `colour`, which fills it unless `shownColour` gives the texture's; the
  [Fog Edge](../visibility/fog-and-fog-edge.md), which is per Map and waits for Send.

## If you change this

- **Hits:** both screens through `drawMarkers`, the previews (`MarkerTexturePreview`, uploads smaller than built-in ones),
  `src/renderer/src/render/markerBand.test.ts`,
  `src/core/effectMarkers.test.ts`, `src/core/markerTexture.test.ts`, `src/core/markerTextureSession.test.ts`,
  `src/main/libraryStore.test.ts`, `MarkerTextureCard.tsx`, `BuiltInTextureFields.tsx`, `SpellEditor.tsx`, `TextureSheet.tsx`,
  `docs/library-schema.md`, `e2e/markerTextures.spec.ts`; the Project file format for a change to `MarkerTexture`.
- **Does not hit:** Send, [Unsent Changes](../screens/unsent-changes.md), Undo, or Library exports, which leave textures out.

## Surfaces

| Surface | Role |
|---|---|
| DM View | sees them; chooses and uploads them in an Item window from the Vault window, and in the Spell editor; turns Animations on or off in Settings, Table View |
| Table View window | sees them live |

## See

- Specs: #285 and #286 (as built), #447 (live, wider built-in ones; #449, #450, #451, #452 and #453 as built); follow-ups #287, #288.
- Decided in: wayfinder map #253, prototype #266 (branches `prototype/spell-animations`, `research/spell-animations`).
- Word: `GLOSSARY.md`, Marker Texture.
