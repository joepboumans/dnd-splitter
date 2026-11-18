# Diagram blueprint

Target artifacts (sources) to produce across W1–W6. W1 finalizes exact filenames/scripts/configs; keep names stable where possible.

## High-level (`docs/architecture/high-level/`)
**Curated:**
- `system-context.mmd` — actors/screens (DM, Player Display), Electron app, filesystem/library, Open5e/external formats as boundaries.
- `process-components.mmd` — main, preload, renderer (DM/Player), core, shared modules and ownership.
- `ipc-model-flow.mmd` — dispatch/IPC channels, `DmScreenModel`/`PlayerScreenModel`/status/assets flow, ready/broadcast.
- `runtime-sequences.mmd` or `runtime-sequences.puml` — key flows: send vs live (ADR-0006/0008), map/token image provision, autosave/open/import, display/window lifecycle (as clarity warrants).
**Generated (dependency-cruiser/madge):**
- `generated/deps-high-level.*` — layered/collapsed cross-package view (`src/core`, `src/main`, `src/preload`, `src/shared`, `src/renderer/*`).
- `generated/madge-high-level.*` (or summary) — health/overview complement.

## Modules

### `modules/core/` (W3)
- `README.md` — purpose, entrypoints (`index.ts`,`session.ts`,`types.ts`,`projectFile.ts`), subclusters, pure vs IO-ish/boundary notes.
- `generated/deps-core-overview.*` (depcruise, collapsed).
- `generated/deps-core-session.*`, `generated/deps-core-combat.*`, `generated/deps-core-library-converters.*` (focused views; adjust set if better).
- `generated/madge-core.*`
- `generated/domain-types.puml` and/or `generated/session-contracts.puml` (tplant, scoped) — key types/Session/command-model relationships.

### `modules/main/` (W4)
- `README.md` — app lifecycle, windows/displays, IPC handlers, autosave/project store, library store, Open5e/image handling.
- `generated/deps-main.*`, `generated/madge-main.*`
- `generated/main-structures.puml` (tplant, where informative).

### `modules/preload/` (W4)
- `README.md` — bridge, `contextBridge` exposure, channel mapping to `shared/api`.
- `generated/deps-preload.*`, `generated/madge-preload.*`
- (tplant optional/tiny if useful; may be covered by shared contract view).

### `modules/shared/` (W4)
- `README.md` — API contract/types, panel widths, display names, electron display, role as boundary.
- `generated/deps-shared.*`, `generated/madge-shared.*`
- `generated/shared-api.puml` (tplant) — `DndSplitterApi`, IPC/constants, key DTOs.

### `modules/renderer-dm/` (W5)
- `README.md` — App/MapView orchestration, tool system, panels/dialogs/library/combat UI, selection/state, render/API usage.
- `generated/deps-renderer-dm.*`, `generated/deps-renderer-dm-tools.*` (and/or focused views).
- `generated/madge-renderer-dm.*`
- `generated/dm-controllers.puml` (tplant, scoped: MapView/tool contracts/key classes as applicable).

### `modules/renderer-player/` (W5)
- `README.md` — model receive, Pixi scene, viewport/marker transitions, strip/layout.
- `generated/deps-renderer-player.*`, `generated/madge-renderer-player.*`
- `generated/player-structures.puml` (tplant, if informative).

### `modules/renderer-render/` (W5)
- `README.md` — shared primitives, layer/pipeline responsibilities, consumers.
- `generated/deps-renderer-render.*`, `generated/madge-renderer-render.*`
- `generated/render-structures.puml` (tplant, if informative).

## Cross-cutting
- Every `.mmd`/`.puml` in `docs/architecture/**` (excluding `.rendered/`) is covered by `arch:check`.
- Prefer multiple focused graphs over one unreadable graph; include legends/notes in READMEs or diagram titles as needed.
