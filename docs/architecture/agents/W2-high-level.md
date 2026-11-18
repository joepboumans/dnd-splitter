# W2 — High-level system overview

**Role:** Agent B. **Depends on:** W1 sign-off. **Parallel with:** W3–W5. **Reviewer:** below.

## Goal
Produce high-level architecture docs/diagrams showing system context, Electron components/processes, IPC & model flow, and key runtime behaviors.

## Inputs
- `docs/architecture/README.md`, `agents/BLUEPRINT.md`, W1 scripts/configs
- `src/main/index.ts`, `src/preload/index.ts`, `src/shared/api.ts`, `src/core/session.ts`, `src/renderer/src/{dm/App.tsx,dm/MapView.ts,player/main.ts,api.ts}`
- `GLOSSARY.md`, `docs/adr/0001,0002,0003,0004,0005,0006,0007,0008,0009,0010,0013` (and others as relevant)

## Steps
1. Author curated sources in `docs/architecture/high-level/`: system context, process/components, IPC+model/asset flow, runtime sequence(s) covering **send vs live** (ADR-0006/0008, markers/tracker live), open/import/autosave/display basics as warranted.
2. Generate high-level dependency views via dependency-cruiser and madge (collapsed/layered) into `high-level/generated/`.
3. Update `docs/architecture/high-level/README.md` and link from `docs/architecture/README.md`.
4. Run `arch:check` (and renders if useful locally; do not commit binaries).

## Deliverables
- Curated `.mmd`/`.puml` sources and generated dependency sources under `high-level/`.
- Accurate, readable diagrams linked from architecture README.

## Completion criteria
- [ ] Shows main/preload/DM renderer/player renderer/core/shared boundaries and IPC contract flow.
- [ ] Correctly represents `Session`/commands → DM model, sent player model, live markers/strip behavior, asset/image channels.
- [ ] All new/updated diagram sources pass `arch:check`.
- [ ] Claims consistent with code and ADRs.

## Reviewer B checklist
- [x] Flow accuracy (dispatch, `onDmModel/onPlayerModel/onStatus`, `ready`, map/token images, stores/windows/displays).
- [x] Send-vs-live semantics correct (ADR-0006, ADR-0008).
- [x] Readable scope (no hairball); generated views complement curated ones.
- [x] `arch:check` passes.
- [x] PASS / BLOCKED: PASS (curated flows/sequences and generated views align with `main`/`preload`/`shared`/`core/session`/renderer contracts; validated).
