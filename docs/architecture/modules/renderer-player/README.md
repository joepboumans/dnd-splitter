# Renderer - Player Screen

`src/renderer/src/player/**` is the display-only Player Screen renderer. It receives `PlayerScreenModel` snapshots from the preload bridge (`../api` → `src/shared/api.ts`), renders the sent/live-updated scene with Pixi and shared render primitives (`../render/*`), animates viewport and marker changes, and draws the turn-order strip as an HTML overlay. It has no gameplay/control input handlers and does not dispatch session commands.

See: `../../agents/W5-renderer.md`, ADRs `0006` (changes on send; black until first send), `0008` (effect markers live), `0009` (player zoom), `0010` (tokens on send, labels/drawing order), `0013`/`0014`/`0015` (turn-order strip behavior/edge/cards/groups).

## Entrypoint and model ingest

- `main.ts` `start()` initializes the Pixi `Application` in `#stage`, constructs the scene graph, transition controllers, and `TurnOrderStrip`, subscribes to `api.onPlayerModel`, advances animations on `app.ticker`, relayouts on `resize`, and calls `api.ready()`.
- `window.__playerModel` exposes the latest model (or `null`) for tests/smoke checks.
- `receive(next)` stores the incoming model and drives transitions:
  - `null` means nothing sent/black screen state (ADR-0006), so the world is hidden and strip cleared.
  - `snapsOnReceive(previous, next)` (`transition.ts`) snaps when coming from/to black or when the map or physical/display settings change; otherwise the viewport eases to the new pose and markers fade/update.
- `render()` applies the current model to layers, strip and layout. On each model update it calls `receive` then `render`; during animation ticks it updates pose/fades and reapplies layout/alphas or rebuilds marker children when fades complete.

## Pixi scene and render flow

- **World and clip:** a masked world contains `fog.backdrop`, `MapPieceLayer`, grid `Graphics`, `TokenLayer`, fog view (`FogLayer` in `player` mode), and a markers `Container`; `clip` masks the world to the display viewport/letterboxed display area.
- **Drawing order:** map/pieces, tokens, fog, effect markers (ADR-0010 intent). The turn-order strip is DOM above the canvas so it does not rotate/zoom with the map.
- **Map/fog/grid:** `pieces.draw(...)` renders ordered map pieces and gap/backdrop fill for the map bounds; `FogLayer` handles revealed areas, outside/extent coverage (`grownExtent`, `anyRotation` for viewport rotation), backdrop/grid, and player-mode animated mist/fade behavior.
- **Tokens:** `TokenLayer` draws player-visible tokens and rotates labels via `turnLabels(-world.rotation)` so players can read them upright as the viewport turns/animates.
- **Markers:** rebuilt per marker entry into child containers so `MarkerFades` can animate per-marker alpha; `drawMarkers` renders each marker with current calibration.

## Viewport and marker transitions

- `transition.ts`:
  - `ViewportPose = { centre, rotation, zoom }` (map-space centre, degrees, player zoom).
  - `ViewportTransition` eases from current pose to sent pose over ~600ms (`easeInOutCubic`), unwraps rotation via shortest turn, and interpolates zoom on a log scale for perceptual consistency. `send(..., { snap })` jumps immediately when required.
  - `MarkerFades` tracks entries `{ marker, alpha, target }` to fade markers in/out over ~200ms while preserving in-place updates for moved/resized/restyled markers (ADR-0008 live marker behavior).
  - `snapsOnReceive(previous, next)` centralizes snap conditions (null boundary, map id change, display/scale/diagonal/resolution/square-px changes).
- Ticker behavior in `main.ts`: `fog.tick`, `viewport.tick` + `layout` while running, `fades.tick` with marker rebuild or alpha-only updates as needed.

## HTML turn-order strip and layout

- `layout.ts`: `playerFit(screen, display)` returns the scale factor fitting display pixels into the available screen/CSS area (letterboxing when windowed; accounts for physical/display pixel mapping).
- `strip.ts`: `TurnOrderStrip` manages injected styles and DOM (`.turn-order-strip`, round card, ordered card list). `draw(strip, box, scale, inchPx)` positions/transforms the strip to the configured edge of the player display box, sizes content at table scale, and renders combatant/group cards in hand-of-cards layout.
  - Supports edge transforms, flipped reading orientation, round label, active/dead states, names/health/condition icons, and grouped member lines as provided by the player model/core strip view.
  - Preserves card elements by id where possible to allow positional transitions when order/active state changes.
- `stripLayout.ts` (and core `turnOrderStrip` data) compute card placement/overlap/active raise behavior; layout is recalculated on model and window resize.

## Boundaries and shared integrations

- **Consumes:** `../api`/`src/shared/api.ts` (`onPlayerModel`, `ready`), core types/utilities (e.g. `turnOrderStrip`, `tableScale`, transition/view types), and shared render primitives (`FogLayer`, `MapPieceLayer`, `TokenLayer`, `drawMarkers`, `drawGrid`, extent/transition helpers).
- **Does not own:** session mutation, command dispatch, DM UI state, send/revert policy, or tracker editing logic. The player renderer is a projection/animation of received models according to ADR-defined live/sent semantics.

## Generated artifacts (`generated/`)

- `deps-renderer-player.mmd` — dependency-cruiser view of `src/renderer/src/player` dependencies on `renderer/src/{api,render}`, `shared`, and `core`.
- `madge-renderer-player.mmd` — madge scope view (generated; mermaid emitter may summarize minimally for this scope/layout even when cycle analysis reports cycles).
- `player-structures.puml` — tplant structure view of key player-side types/classes (`TurnOrderStrip`, `ViewportTransition`, `MarkerFades`, layout/pose-related interfaces).

Regenerate: `node scripts/arch/gen.mjs renderer-player`. Committed artifacts are sources only (`.mmd`, `.puml`); renders belong in `docs/architecture/.rendered/` (gitignored).
