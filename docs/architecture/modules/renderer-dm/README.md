# Renderer - DM Screen

`src/renderer/src/dm/**` is the DM-facing renderer: a React application shell plus a Pixi `MapView` controller, tool system, panels/dialogs, Library drawer, Combat Tracker and detail window. It edits and observes the core session through the preload bridge (`../api` → `window.dndSplitter`, contract in `src/shared/api.ts`) and composes shared Pixi primitives from `../render/*`.

See: `../../agents/W5-renderer.md`, `../../agents/BLUEPRINT.md`, ADRs `0006` (send vs live), `0008` (effect markers live), `0010` (tokens on send), `0013`/`0014`/`0015` (combat tracker evolution/layout), plus map/display-related ADRs where relevant.

## Entrypoint and orchestration

- `main.tsx` mounts `<App />`.
- `App.tsx` is the orchestration/state hub. React state: `DmScreenModel`, `AppStatus`, active `Tool`, `Selection`, calibration points, dialogs, area-inverse default, library open/filters/spells, tracker visibility, map-area width, resizable panel widths, token/effect placement state, and transient error toast. Refs mirror frequently read values for event handlers (`modelRef`, `statusRef`, `toolRef`, `selectionRef`, `placingEffectRef`, `openDialogRef`, follow-turn tracking).
- `MapView.ts` owns the Pixi `Application`/scene and DM view transforms. `App` creates it once (`useEffect`) with callbacks that update selection/dispatch commands/report errors, wires `api.onDmModel`/`api.onStatus`, then calls `view.init()` and `api.ready()`.
- `App` keeps `MapView` synchronized via `setModel`, `setTool`, `setSelection`, `setPlacing`, `setPlacingEffect`. Toolbar actions, global keyboard shortcuts, dialog flows and panel interactions live in React; canvas pointer/wheel/dblclick handling is delegated by `MapView` to the active tool.

## Model/status ingest and command/API flow

- **Inbound:** `api.onDmModel` delivers `DmScreenModel` snapshots used to redraw the map, prune stale selections, update tracker visibility (`trackerAfterModel`), follow a pending turn change (`followTurnAfter`), and drive all panels/windows. `api.onStatus` delivers `AppStatus` (save/path/dirty/error, displays/player-screen state, detected/override resolution, diagonal unit, persisted panel widths, needs-display-pick).
- **Session commands:** `dispatch(command)` wraps `api.dispatch` and surfaces failures. Commands include undo/redo/revert/send, area/token/marker/map-piece/viewport/calibration/backdrop/grid/display/zoom/combat edits, `centrePlayerViewport`, `provideMapPixels`, recent-spell recording, etc.
- **App/library/display/media APIs:** `importMap`, `addMapPiece`, `openProject`, `saveProjectAs`, `show/hidePlayerScreen`, `choosePlayerDisplay`, `identifyDisplays`, `setResolutionOverride`, `setDiagonalUnit`, `setPanelWidth`, library load/choose/CRUD/import/export/open5e/image prepare/store, and render-side image fetches (`api.mapImage`, `api.tokenImage`) via preload/shared contract.
- **Flow:** user input / UI action → active tool or React handler → `Command` or API call → main/session update → `DmScreenModel`/`AppStatus` broadcast → `App` state + `MapView.redraw()`/overlays.
- **Send-vs-live semantics:** most prep edits are unsent until `send` (ADR-0006/0010) and can be reverted; `canSend` requires a map, shown player screen and `unsent.count > 0`. Effect marker create/move/resize/rotate/style/hide/delete are live to players (ADR-0008). Combat tracker/turn/order/HP/conditions/grouping interactions are live/undoable per ADR-0013/0015. `recentSpellCommand` is recorded when a placed spell effect is dropped.

## `MapView` and Pixi scene

`MapView.ts` manages:
- **Scene/layers:** world container with backdrop/gaps (`fog.backdrop`), `MapPieceLayer`, grid, `TokenLayer`, fog (`FogLayer` in `dm` mode), inverse-area highlight container, outlines, markers, viewport rectangle/label, draft preview and drag label.
- **DM view:** pan (right-drag or unhandled press) and wheel zoom of the DM's own camera; resize handling via `ResizeObserver` + `keepViewInPlace` (`stableView.ts`) so content stays on screen when panels/docks resize; `fitMap`, `viewCentre`.
- **Redraw pipeline:** `setModel`/`redraw` syncs map pieces, fog mask/areas/soft-edge inputs, grid visibility, inverse highlight textures, tokens (with DM fading for non-player-visible tokens), markers (with dragged/in-progress override) and overlays. Extent is grown (`grownExtent`) to cover visible DM view and player viewport.
- **Overlays/previews:** selected area outlines (dashed for inverse), selected map piece/token rings, player viewport rect/top-edge and zoom warning state, tool preview lines/dots/crosses/labels from `tool.preview()`.
- **Asset/provisioning:** requests/provides map pixels when `model.mapPixelsNeeded` requires them (`fetchMapImage`/`readMapPixels` → `provideMapPixels` command).
- **Input routing:** press/move/release/click/dblclick/wheel are translated to map/screen/shift input; active `MapTool` can claim presses/drags/wheels, finish/take back/cancel/end drag; pointer loss ends drags safely.

## Tool system

- **Rail and metadata:** `ToolRail.tsx` renders grouped tools from `tools/rail.ts` (`RAIL_GROUPS`, `MARKER_TOOLS`, names/hints/shortcuts). Helpers: `isMarkerTool`, `drawsShape`, `keepsOwnPanel`, `railToolInfo`, `toolForKey` (including `M` cycling marker tools).
- **Factory and seam:** `tools/index.ts` `createTool`; `tools/context.ts` defines `MapTool`, `ToolContext`, `MapViewCallbacks`, `Placing`, `Preview`, `PointerInput`, `PointDrag`, `run`, `offGridFlag`, drag-threshold helpers. Tools are Pixi-agnostic and operate on model/selection/callback/dispatch getters.
- **Concrete tools (`tools/*`):** `select` (area/token/marker hit, selection callbacks, token/marker move and marker handle resize/rotate), `viewport` (drag/nudge/zoom player viewport interactions), `polygon`, `rectangle`, `corners` (shape drawing/editing targets), `mapPieces` (select/move/turn/reorder context), `calibrate`, `token` (place from picked library stat block), `area` (place area/effect marker from stat block/spell pick), and `effectMarker` for marker-kind placement/edit flows.
- **Live marker interactions:** `markerDrag.ts` / `liveMarkerDrag.ts` / `tools/liveMarkerDrag` support showing/committing in-progress marker changes so players see them live (ADR-0008); `MapView` can render `draggedMarker()` state in the marker layer/preview.
- **Placement helpers:** `placeEffect.ts` (`PlaceEffectContext`, `LibrarySpellsContext`, placing state/types), `spellSearch.ts` (caster resolution, spell pick/summary, recent-spell command, escape behavior), and `App` orchestration for switching to/from place tools and selecting newly placed markers.

## Selection/state rules and panel routing

- `selectTool.ts`: `Selection` model (areas, marker, token/multi-token ids + anchor, pc, combatant, map piece), constructors, `pruneSelection`, `clickArea`/`doubleClickArea` (reveal toggle), combatant selection mapping, and turn-follow logic (`followTurn`, `followTurnAfter`, `turnOf`).
- `multiSelect.ts`, `combatTrackerRules.ts`: click modifiers/range selection, tracker row derivation and visibility rules (`trackerRows`, open/close/toggle/after-model), groupable combatants, drag/drop command mapping for turn order/groups, detail view resolution (`detailView`), and dock-vs-float decision for the detail window.
- `contextPanel.ts` / `panelView`: routes the right panel to selected area(s), selected marker, tool options, or lists; token/pc/lair detail is shown in `DetailWindow` beside the tracker rather than the right context panel (per ADR-0015). Shape draw targets/new-area/inverse behavior are derived here.

## Panels, dialogs, Library and Combat UI

- **Context/panels:** `panels.tsx` (`ContextPanel`, areas/markers/map pieces/calibration/viewport/player-zoom/spell-search/backdrop controls), `Panel.tsx`, `PanelResizer.tsx`, field/editor helpers.
- **Dialogs:** `dialogs.tsx` (File, Player Screen settings/display/scale/grid/strip options, Help overlay sourced from `App` shortcut/control sections), `StartCombatDialog.tsx`, `Open5eImportDialog.tsx`.
- **Library:** `LibraryDrawer.tsx` plus `LibraryFiltersPanel`, `LibraryTransfer`, editors/views (`StatBlockEditor`/`StatBlockView`, `SpellEditor`, `FeaturePicker`/`FeatureTemplates`, etc.), token image prepare/store/display flow and import/export/open5e interactions via preload API.
- **Combat:** `CombatTracker.tsx`, `DetailWindow.tsx`, `combatControls`, `ConditionsEditor`, `MarkerDuration`, row drag/grouping UI and turn controls; selection/open/follow behavior coordinated by `App` + `combatTrackerRules` + `selectTool`.
- **Other DM helpers:** `areaHit`, `contextPanel`, `help`, `stableView`, `unsentText`, `zoomWarning`, `tokenImage`/`useTokenImageUrl`, drag/row utilities, and focused tests colocated under `dm/**`.

## Render and asset integration

- Shared render consumers from `../render`: `FogLayer` (`dm`), `MapPieceLayer`, `TokenLayer`, `drawMarkers`, `drawGrid`, `InverseRegion`, `extent`/`geometry`/image helpers.
- DM-specific rendering concerns: inverse/selection highlights, tool previews and handle affordances, faded non-player-visible tokens, player-viewport outline/zoom labeling, and in-progress marker visualization during live drags/placement.
- Assets: map/token image bytes are fetched through preload/main (`api.mapImage`/`api.tokenImage`) and decoded/cached by render loaders/layers; map pixels may be provided back to the session for domain needs.

## Generated artifacts (`generated/`)

- `deps-renderer-dm.mmd` — dependency-cruiser overview for `src/renderer/src/dm` with edges to `renderer/src/{api,render}`, `shared`, and `core`.
- `deps-renderer-dm-tools.mmd` — focused dependency-cruiser view of the tool system (`dm/tools`, `MapView`) and closely related DM/core helpers to keep interaction boundaries readable.
- `madge-renderer-dm.mmd` — madge scope view (generated; the mermaid emitter may summarize as no internal edges for this scope/layout even when cycle analysis reports cycles).
- `dm-controllers.puml` — tplant structure view of key controllers/interfaces/types (`MapView`, `MapTool`/`ToolContext`/`Preview`/`PointerInput`, `PointDrag`, `LiveMarkerDrag`, `MarkerDrag`, `TrackerVisibility`/`TrackerRow`, `MapViewCallbacks`).

Regenerate: `node scripts/arch/gen.mjs renderer-dm`. Committed artifacts are sources only (`.mmd`, `.puml`); renders belong in `docs/architecture/.rendered/` (gitignored).
