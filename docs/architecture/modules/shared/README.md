# Shared module (`src/shared`)

The contract boundary between the Electron processes and the two renderers. Everything here is imported by at least
two of `main`, `preload`, `renderer-dm` and `renderer-player`. It carries types, IPC channel constants and small
pure helpers — no Electron/Node runtime behavior (the one exception, `electronDisplay.mjs`, is plain JS so both the
Node launcher and the bundled main process can load it).

`shared` may import **types** from `core`; it does not own game rules and must not import renderer code.

## `api.ts` — API, channels and DTOs

- `DndSplitterApi` is what `preload/index.ts` exposes as `window.dndSplitter`. Methods fall into four groups:
  - **DM Screen / Project:** `dispatch`, `importMap`, `addMapPiece`, `openProject`, `saveProjectAs`.
  - **Screens/displays/settings:** `choosePlayerDisplay`, `showPlayerScreen`, `hidePlayerScreen`,
    `identifyDisplays`, `setResolutionOverride`, `setDiagonalUnit`, `setPanelWidth`.
  - **Library:** load/choose folder, image source/store/read, Stat Block/Spell CRUD, Feature Template save/delete,
    file import/export, Open5e listing/import/cancel, and the `onImportFilesPicked` / `onOpen5eProgress`
    subscriptions.
  - **Both screens:** `mapImage`, `tokenImage`, and the `onDmModel` / `onStatus` pushes. **Player Screen:**
    `onPlayerModel` and `ready`.
- Responses are tagged unions: `{ ok: true, … } | { ok: false, error }` (`DispatchResponse`,
  `LibraryResponse`, `LibraryEditResponse`, `LibraryImportResponse`, `LibraryFilesImportResponse`,
  `LibraryExportResponse`, `Open5eDocumentsResponse`, `BytesResponse`). Callers never catch IPC exceptions for
  expected failures.
- `IPC` is the single source of channel names. Prefixes show ownership: `dm:` DM Screen actions,
  `library:` Library/Open5e, `model:` model pushes, `app:` status/ready, `map:`/`token:` Project image bytes.
  `main` registers these channels and `preload` maps them one-to-one; see `../preload/README.md`.
- DTOs shared across processes:
  - `MapImage` (image id, MIME, bytes).
  - `DisplayChoice` — `id`, layout `number`/`name`, real panel `width`/`height`, `dmScreen` mark.
  - `AppStatus` — project file/dirty/error, displays, Player Display choice and visibility, detected/overridden
    resolution, diagonal unit, panel widths.
  - `LibraryImageState`, `LibraryStatBlockView`, `LibraryView` — the Library as the DM Screen shows it, including
    skipped-entry errors, Spells and Feature Templates.
  - `Open5eProgressEvent` — core progress plus the renderer's `downloadId`.

## `panelWidths.ts` — DM Screen panel widths

App settings, not Project data (ADR-0014/0015). `ResizablePanel` is `rightPanel`, `libraryDrawer`, `combatTracker` or
`detailWindow`; `PanelWidths` is a record of pixel widths. Defaults live here; `clampPanelWidth` rounds and holds
280–700 px. `draggedPanelWidth` flips the delta for panels on the right of the Map, whose inner edge is their left
one. `usablePanelWidths(saved)` defaults or clamps values read from `settings.json`.

## `displayNames.ts` — monitor names and labels

`nameDisplays` numbers monitors 1..n left-to-right/top-to-bottom and names them by position ("Left", "Top right",
"Bottom"), only using a column/row word when a neighbour shares that band; colliding names get the number appended.
`displayLabel` formats a picker row (`2 · Right · 1920×1080 · DM Screen`). Used by main for `AppStatus`/Identify and
by the DM Screen picker.

## `electronDisplay.mjs` / `electronDisplay.d.mts` — Linux backend (ADR-0007)

Plain JavaScript with a `.d.mts` declaration so the Node launcher (`scripts/run-electron-vite.mjs`, smoke test) and
the bundled main process share one implementation. `isWsl` detects WSL; `electronDisplaySetup` returns environment
additions and Electron switches: WSL stays on Wayland, native Linux on Wayland uses `--ozone-platform=x11` when
`DISPLAY` is available, other platforms need nothing. `currentElectronDisplaySetup()` applies it to the running
process; `withElectronArgs` inserts switches after electron-vite's `--`. Main uses the switch list to relaunch a
packaged AppImage through XWayland.

## Consumers and generated sources

| Consumer | Uses |
| --- | --- |
| `main` | `IPC`, all DTOs, `panelWidths`, `displayNames`, `electronDisplay.mjs` |
| `preload` | `IPC`, `DndSplitterApi` |
| `renderer-dm` / `renderer-player` | `DndSplitterApi`/DTOs, panel widths, display labels |

- `generated/deps-shared.mmd` — dependency-cruiser: shared ↔ the core modules whose types it re-exports.
- `generated/madge-shared.mmd` — madge edges; `panelWidths` and `displayNames` have no imports, so they appear
  only in the dependency-cruiser view.
- `generated/shared-api.puml` — tplant interfaces for the API, status/display and Library DTOs, panel/display helper
  types. tplant does not emit `type` aliases or the `IPC` constant object, and imported base types are elided (so
  `LibraryStatBlockView` shows only its own field), which is why `api.ts` and the preload mapping table remain the
  source of truth for channels and response aliases.

Regenerate with `node scripts/arch/gen.mjs shared`. ADRs: 0006 (Send-only Player Screen), 0007 (XWayland),
0011/0012 (Library schema/images), 0014/0015 (panel layout), 0020/0021/0022 (imports, Open5e, spells).
