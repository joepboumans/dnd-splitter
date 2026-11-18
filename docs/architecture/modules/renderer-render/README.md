# Renderer - Shared render primitives

`src/renderer/src/render/**` provides shared Pixi/render primitives used by both renderers: the DM map controller (`../dm/MapView.ts`) and the Player Screen (`../player/main.ts`). It encapsulates scene-layer drawing, texture/image loading, and render/geometry utilities. It does not own React/UI state, preload/session orchestration, tool/selection rules, or command dispatch.

See: `../../agents/W5-renderer.md` and relevant ADRs for behavior reflected in rendering, especially `0006`/`0008`/`0010` (send vs live updates, tokens/markers), `0013`+ (combat marks/strip context in models), and map/fog/viewport-related decisions.

## Responsibilities and boundaries

- **Shared responsibilities:** draw map pieces/backdrop, fog/reveal (including inverse/outside-map regions), grid, tokens, and effect markers from model-derived view data; load/decode/cache textures/images; provide geometry/extent helpers used by scene composition.
- **DM consumers (`renderer-dm`):** interactive composition in `MapView` with dm-mode fog, selection/inverse highlights, tool previews/drafts, dragged/in-progress marker rendering, and DM-specific token visibility/mark presentation as supplied by DM views.
- **Player consumers (`renderer-player`):** display-only composition with player-mode fog/mist and clip/mask behavior, viewport/marker transition application, and player-visible token/marker presentation (including upright label rotation).
- **External boundaries:** depends on core types/math/helpers and, for asset bytes, on preload API (`../api` / `src/shared/api.ts`) via loader helpers; renderers pass in models/calibration/poses and decide when/how to redraw/animate.

## Pipeline and key modules

- **Map/pieces/images**
  - `mapImage.ts`: `loadMapTexture`, `readMapPixels`, blob/decode helpers for map image bytes.
  - `mapPieces.ts`: `fetchMapImage(imageId, mime)` via `api.mapImage`, `MapPieceLayer` to draw map-edge gap/backdrop fill and ordered, scaled/rotated piece sprites; texture caching/freeing and redraw-on-load behavior.
- **Fog, grid and outside-map coverage**
  - `fog.ts`: `FogLayer` (`'dm' | 'player'`) renders revealed/fogged areas, inverse-area behavior, soft edges, outside-map reach/backdrop/grid, and animated mist/reveal differences by mode.
  - `extent.ts`: `grownExtent`, `sameRect`, `anyRotation` for stable/expanded extents covering map, DM view and rotating player viewport.
  - `inverseRegion.ts`: renders inverse-area region textures/masks used by fog/highlighting flows.
  - `softEdge.ts`, `mistFilter.ts`: soft-edge blur/blend and player mist shader/filter support.
  - `grid.ts`: `drawGrid` for calibration-aligned grid rendering.
- **Markers and geometry**
  - `markers.ts`: `drawMarkers` for effect marker fills/outlines/origins/labels with options (e.g. selected id, DM styling/hidden cues) based on marker views.
  - `geometry.ts`: shared geometry/hit/shape helpers consumed by rendering and tool/selection-adjacent logic.
- **Tokens and token images**
  - `tokenImage.ts`: token image blob/texture loading helpers.
  - `tokens.ts`: `TokenLayer` draws token discs or clipped images with rings/labels and marks (turn/active, health/dead/condition indicators, DM HP ring when present in drawn data), manages async texture caching/freeing, and supports label rotation for readable orientation.

## Drawing order and data/render flow

Typical layered order (owned/composed by each renderer): map/pieces and backdrop/gaps, grid (as configured), tokens, fog, effect markers; DM adds interactive overlays/previews/selection/viewport guides, while player adds clipped display viewport and separate HTML turn-order strip.
- **DM flow:** `DmScreenModel` + tool/selection state → `MapView` updates shared layers, inverse highlights and overlays, requests/provides assets/pixels as needed.
- **Player flow:** `PlayerScreenModel` snapshots (sent/live marker semantics per ADRs) → `player/main.ts` updates shared layers, applies eased viewport pose and marker fades, and renders strip separately.

## Asset/texture handling

- Map and token image bytes are fetched through preload/main APIs and decoded into Pixi textures/bitmaps by render helpers/layers.
- Layers cache textures by image id, redraw when async loads complete, and free/destroy textures no longer referenced by the current rendered set to avoid leaks when models/projects change.

## Generated artifacts (`generated/`)

- `deps-renderer-render.mmd` — dependency-cruiser view of `src/renderer/src/render` and its dependencies on `core`.
- `madge-renderer-render.mmd` — madge scope view (generated; mermaid emitter may summarize minimally for this scope/layout even when cycle analysis reports cycles).
- `render-structures.puml` — tplant structure view of key stateful render classes/types (`FogLayer`, `InverseRegion`, `MapPieceLayer`, `TokenLayer`, `MistFilter`, and related interfaces/data types).

Regenerate: `node scripts/arch/gen.mjs renderer-render`. Committed artifacts are sources only (`.mmd`, `.puml`); renders belong in `docs/architecture/.rendered/` (gitignored).
