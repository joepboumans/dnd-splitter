# Architecture docs

Architecture documentation for DnD Splitter: high-level system overview and per-module diagrams.

## Scope
- **High-level:** `high-level/` (Electron processes/components, IPC & model/data flow, send-vs-live behavior, persistence/library/external boundaries).
  - Start at [`high-level/README.md`](high-level/README.md).
  - Curated: [`system-context.mmd`](high-level/system-context.mmd), [`process-components.mmd`](high-level/process-components.mmd), [`ipc-model-flow.mmd`](high-level/ipc-model-flow.mmd).
  - Runtime: [`runtime-send-vs-live.mmd`](high-level/runtime-send-vs-live.mmd), [`runtime-lifecycle.mmd`](high-level/runtime-lifecycle.mmd), [`runtime-display.mmd`](high-level/runtime-display.mmd), [`runtime-assets.mmd`](high-level/runtime-assets.mmd).
  - Generated: [`high-level/generated/deps-high-level.mmd`](high-level/generated/deps-high-level.mmd), [`high-level/generated/madge-high-level.mmd`](high-level/generated/madge-high-level.mmd).
- **Modules:** `modules/core`, `modules/main`, `modules/preload`, `modules/shared`, `modules/renderer-dm`, `modules/renderer-player`, `modules/renderer-render`.

## Artifacts
- **Committed (sources only):** `.mmd`, `.puml` (and other tool-emitted source text where used) under `docs/architecture/**` (e.g. `high-level/generated/`, `modules/*/generated/`). **No committed `.svg`/`.png`.**
- **Rendered on demand (gitignored):** `docs/architecture/.rendered/` (SVG/PNG and check intermediates such as `.rendered/.check/`).
- **Tool cache (gitignored):** `docs/architecture/.tools/` (e.g. auto-downloaded `plantuml.jar`).

## Prerequisites (Windows + Linux)
- **Node.js + npm**; install deps: `npm install`.
- **Java (JRE/JDK)** on `PATH` (`java -version`) for PlantUML checks/renders.
- **Graphviz `dot`** on `PATH` (`dot -V`) recommended/required for portable PlantUML rendering (and any DOT-based flows).
- **Diagram tools** (`@mermaid-js/mermaid-cli`, `dependency-cruiser`, `madge`, `tplant`) are devDependencies used by repo scripts.
- **PlantUML jar:** auto-downloaded on first PlantUML check/render to `docs/architecture/.tools/plantuml.jar` (network once unless pre-provisioned). Override with `PLANTUML_JAR=/path/to/plantuml.jar`.
- **Mermaid headless render:** `scripts/arch/puppeteer-config.json` is used when present; on minimal Linux, Chromium sandbox/system libs may be required.

## Commands
Cross-platform Node scripts (run from repo root):

- `npm run arch:gen` — regenerate diagram sources for all scopes (dependency-cruiser `.mmd`, madge `.mmd`, tplant `.puml` per `scripts/arch/scopes.mjs`).
  - Optional: `node scripts/arch/gen.mjs <scope-id> [<scope-id>...]` (e.g. `core`, `high-level`).
- `npm run arch:check` — validate/compile every in-scope `.mmd` and `.puml` under `docs/architecture/**` (excludes `.rendered/`, `.tools/`). Exit 0 when all pass.
- `npm run arch:render:svg` — render sources to SVG under `docs/architecture/.rendered/`.
- `npm run arch:render:png` — render sources to PNG under `docs/architecture/.rendered/`.

**Config/scripts:** `.dependency-cruiser.cjs`, `madge.config.cjs`, `scripts/arch/{common,scopes,gen,check,render,diagram-tools}.mjs`. Dependency graphs exclude `node_modules`, `out`, `release`, caches, and tests/e2e by default.

## Workflow
1. Read `agents/ORCHESTRATION.md` and `agents/BLUEPRINT.md` (and the relevant `W*.md` brief).
2. Execute W1–W6 in order (W2–W5 parallel after W1 sign-off), each followed by its reviewer checklist.
3. Keep diagrams aligned with code and ADRs/GLOSSARY (`GLOSSARY.md`, `docs/adr/`), especially send-vs-live (ADR-0006/0008), live markers/tracker, `.dndsplit`, XWayland/display behavior (ADR-0007), tokens-on-send, table scale/zoom.
4. Prefer readable, scoped/focused views over hairballs; update module/high-level READMEs alongside generated/curated sources.

## Status
- **W1:** tooling/scaffold complete (dependency-cruiser, madge, tplant, Mermaid/PlantUML scripts/configs, `arch:*` commands), baseline generated sources committed.
- **W2:** curated high-level diagrams + `high-level/README.md` and generated high-level views complete. Reviewer B: PASS.
- **W3:** `modules/core` README and generated/focused dependency + tplant sources complete. Reviewer C: PASS.
- **W4:** `modules/{main,preload,shared}` READMEs and generated sources complete (preload has no tplant diagram; contract/mapping documented in preload/shared READMEs). Reviewer D: PASS.
- **W5:** `modules/renderer-{dm,player,render}` READMEs and generated/focused sources complete. Reviewer E: PASS.
- **W6:** integrated and validated (`npm run arch:gen` clean, `npm run arch:check` passes: 28 `.mmd`, 7 `.puml`). Reviewer F: PASS.
- **Out of scope:** stale root files `areaEffects.*`, `auth.mmd` left untouched. No committed rendered binaries (`.rendered/`, `.tools/` gitignored).
