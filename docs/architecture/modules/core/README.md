# Core module (`src/core`)

`src/core` is the headless domain and orchestration layer of DnD Splitter. It holds the Project
state, applies DM commands, derives what each screen shows, and owns the pure rules for maps,
grids, areas, tokens, combat, the Library and outside formats. It has no Electron, DOM or
filesystem code: the main process drives it, renderers read its models, and bytes are passed in
and out.

## Public entrypoints

| Entry | Role |
| --- | --- |
| `index.ts` | Barrel for the main process: `Session`, `DEFAULT_CALIBRATION`/`DEFAULT_DISPLAY`/`DEFAULT_MARKER_COLOUR`, `grid`, `FORMAT_VERSION`, `types`, `tableScale`, `mapSize`, `backdrop`. |
| `session.ts` | The `Session` class: command dispatch, undo/redo, Send snapshots, `dmModel()`/`playerModel()`, `save()`/`load()`. |
| `types.ts` | The shared vocabulary: the `Command` union, `CommandResult`, screen models (`DmScreenModel`, `PlayerScreenModel`), views and geometry DTOs. |
| `projectFile.ts` | The `.dndsplit` zip format (`FORMAT_VERSION`, migrations, `writeProjectFile`, `readProjectFile`). |

`src/main` imports the barrel (`../core`) for `Session` and uses focused modules such as
`core/converters`, `core/library` and `core/open5eWeb`. `src/shared` and the renderers import
specific submodules or types directly, so those files are contracts in practice even when not
re-exported by `index.ts`.

## Session: the orchestration hub

`Session` is the only stateful object in the module. It owns:

- Project identity and assets: `projectName`, `mapId`, `mapImages`, `tokenImages`, `statBlocks`.
- The DM's editable state (`prep`): calibration, Map Pieces, Areas, Effect Markers, Tokens,
  combat tracker, PCs, lair actions, per-Token HP and the Backdrop.
- Screen/live state kept outside undo: `revealed` Areas, Player Viewport (square, rotation,
  zoom), grid overlay, `display`, `idCounter`, `recentSpells`.
- The last Send (`sent`): the DM state players currently see, or `null` (black screen).
- Transient drag state (`inProgress`, `reservedMarkerId`) and `undoStack`/`redoStack`.

The flow is:

```
Command (types.ts)
  -> Session.dispatch
     -> run: undo/redo/revert, or a prep edit (snapshot -> apply -> push undo)
        -> apply: validate and mutate Session state using pure domain modules
  -> dmModel() / playerModel()  -> renderer
  -> save()/load()              -> projectFile (bytes only)
```

`PREP_EDITS` (most map, area, token and combat commands) go through undo/redo; live viewport,
reveal, Send/blackout, display and recent-spell changes do not. A command that throws leaves
`prep` unchanged. `send` snapshots the player-visible parts of `prep` into `sent`; Effect Markers
and the combat tracker stay live (ADR-0006/0008/0013). `playerModel()` is `null` until the first
Send, so the Player Screen stays black.

`Session` deliberately performs no IO: images arrive as bytes on commands, Map Piece pixels
arrive through `provideMapPixels` for Backdrop sampling, and persistence is delegated to
`projectFile.ts`.

## Subclusters

### Session and persistence

- `session.ts` — orchestration hub described above.
- `projectFile.ts` — writes/reads the `.dndsplit` zip: `project.json` plus Map Piece images and
  Token Images by content id. Runs forward migrations to `FORMAT_VERSION`; rejects newer files.
- `contentId.ts` — content-hash ids for image bytes, so equal bytes share one asset.
- `imageInfo.ts` — reads MIME type and pixel size from PNG/JPEG/WebP headers.
- `dd2vtt.ts` — reads the Map image and Grid calibration from a Dungeondraft `.dd2vtt` export.

### Map, grid, calibration and pieces

- `grid.ts` — the single conversion point between Map pixels, Squares and feet; snapping and
  calibration normalisation.
- `geometry.ts` — plane geometry (point-in-polygon, circle/polygon overlap, circle outside
  polygons) shared with the renderers.
- `mapPieces.ts` — where each Map Piece image lies on the one Grid: scale, rotation, bounds,
  placement and front-piece hit testing (ADR-0017).
- `mapSize.ts` — fits a calibration from a Map size in Squares.
- `tableScale.ts` — Table Scale: pixels per inch and Squares that fit the Player Display.
- `playerZoom.ts` — Player Zoom notches, clamping, Fit Map, wheel/key stepping and labels
  (ADR-0009).
- `backdrop.ts` — samples the Backdrop colour from Map Piece edges.

### Areas, effects and tokens

- `areaEffects.ts` — finds areas in stat block/spell text, maps them to Effect Markers and gives
  damage colours (ADR-0013).
- `effectMarkers.ts` — marker outline geometry and the view used by the Session and DM previews.
- `tokens.ts` — Token size in Squares, snapping, labels and Fog visibility (ADR-0010/0016).
- `srdSpellAreas.json` — built-in SRD spell area data.

### Combat, groups, conditions and turns

- `combat.ts` — Combatants (monster, PC, Lair), initiative order, HP and health descriptions.
- `combatSetup.ts` — the Start combat screen's rows, groups, rolls and drag order.
- `groups.ts` — hand-made Groups: names, shared initiative, membership and tidy-up (ADR-0015).
- `conditions.ts` — the 15 5e conditions and free-text tags.
- `turnExpiry.ts` — turn boundaries and the shared Next/Previous-turn expiry rule for
  Conditions and Effect Markers.
- `turnOrderStrip.ts` — the Player Display strip's edge and cards (ADR-0013/0014).
- `dragOrder.ts` — pure drag/drop row ordering shared by the combat setup and tracker UIs.

### Library, spells, templates and drafts

- `library.ts` — the Library Schema (ADR-0011): lenient Stat Block/Spell parsing, validation,
  search, filters, import outcomes and JSON edits. It is the domain hub for monsters and spells.
- `libraryFeatureTemplates.ts` — persisted Feature Templates (ADR-0019).
- `spells.ts` — spell keys, Recent Spells (ADR-0022) and spell search.
- `featureTemplates.ts` — template placeholders, scaling and feature parsing.
- `featurePicker.ts` — groups pickable template versions for a stat block.
- `templatePlaceholders.ts` — validates the `{atk}`, `{dmg}`, `{dc}` placeholders and renders damage text.
- `statBlockDraft.ts`, `spellDraft.ts`, `featureTemplateDraft.ts` — form-shaped drafts and
  conversion back to domain values.
- `sampleLibrary.json` — the sample Library shipped with the app.

### Converters and Open5e web

- `converters/converter.ts` — the pure `LibraryConverter` contract and import/export report types
  (ADR-0011).
- `converters/fivetools.ts`, `converters/open5e.ts`, `converters/improvedInitiative.ts` — pure
  text-to-StatBlock and StatBlock-to-text converters; every format quirk stays inside its
  converter.
- `converters/index.ts` — the converter registry (`CONVERTERS`, `converterById`).
- `converters/open5eV2Fixtures.ts` — recorded test fixtures (excluded from diagrams).
- `open5eWeb.ts` — lists Open5e documents and downloads creature pages through an injected
  `fetch`, reporting progress and cancellation. It writes nothing; the main process passes
  Electron's `net.fetch` and stores the result (ADR-0021).

## Pure domain vs IO-ish/stateful boundaries

| Kind | Modules | Notes |
| --- | --- | --- |
| Stateful orchestrator | `session.ts` | Only object with mutable Project state, undo history and Send state. |
| Pure rules / geometry | `grid`, `geometry`, `mapPieces`, `mapSize`, `tableScale`, `playerZoom`, `backdrop`, `areaEffects`, `effectMarkers`, `tokens`, `combat`, `combatSetup`, `groups`, `conditions`, `turnExpiry`, `turnOrderStrip`, `dragOrder`, `spells`, `featureTemplates`, `featurePicker`, `templatePlaceholders` | Deterministic functions over values; no IO. Randomness enters only through injected `rollD20`. |
| Pure data transforms | `library`, `libraryFeatureTemplates`, `statBlockDraft`, `spellDraft`, `featureTemplateDraft`, `converters/**` | JSON/text in, validated values or text out; no filesystem or network. |
| Byte parsers / in-memory IO | `projectFile`, `contentId`, `imageInfo`, `dd2vtt` | Work on `Uint8Array`/strings; `projectFile` zips in memory with `fflate`, no `fs`. |
| Network-ish, injected | `open5eWeb` | Performs HTTP through the caller's `fetch`; no writes and no direct Electron dependency. |
| Contracts | `types`, `index` | Types and re-exports only. |

## Dependency notes

- `types.ts` is the shared vocabulary; almost every subcluster imports it, and it in turn imports
  `combat`, `conditions`, `library` and `turnExpiry` types.
- `library.ts` is the domain hub for Stat Blocks and Spells. `areaEffects` and `spells` depend on
  it, and it depends on `areaEffects`, `spells` and `templatePlaceholders`; those are the known
  cycles in the madge view (madge reports 3, dependency-cruiser warns rather than fails).
- `session.ts` imports nearly every domain module and is the only place that wires them together.
- `converters/**` depend on `library`; `open5eWeb` depends on `converters/open5e` and `library`.
- `projectFile` depends only on `contentId` and `fflate`; `imageInfo` and `dd2vtt` are leaf
  parsers (`dd2vtt` also uses `grid`).

## Generated diagrams

Regenerate this scope with `node scripts/arch/gen.mjs core` (or all scopes with
`npm run arch:gen`), then validate with `npm run arch:check`.

- `generated/deps-core-overview.mmd` — every `src/core` file, with `converters/` grouped.
- `generated/deps-core-session.mmd` — `session.ts` and what it reaches, showing it as the hub.
- `generated/deps-core-combat.mmd` — combat, setup, groups, conditions, turns and strip.
- `generated/deps-core-library-converters.mmd` — Library, spells, templates, drafts, converters
  and the Open5e web client.
- `generated/madge-core.mmd` — madge file-level view, including the known cycles.
- `generated/domain-types.puml` — tplant interfaces declared in `types.ts` (screen models, views,
  geometry and input contracts). `Command` is a union type alias, so tplant omits it; see
  `types.ts` for the command catalogue.
- `generated/session-contracts.puml` — tplant `Session` plus its `PrepState`/`SentState`/
  `SavedState` internals and the `ProjectFile` persistence contract.

Rendered SVG/PNG outputs are not committed; use `npm run arch:render:svg` or
`npm run arch:render:png` and look under `docs/architecture/.rendered/`.

## Related ADRs

Send vs live and Effect Markers (0006/0008), Player Zoom (0009), Tokens and images
(0010/0012/0016), Library and converters (0011), combat tracker, conditions, lair and strip
(0013/0014/0015), Map Pieces (0017), Feature Templates (0019), import duplicates and sources
(0020), Open5e (0021), Recent Spells (0022).
