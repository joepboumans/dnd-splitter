# W3 — Core module

**Role:** Agent C. **Depends on:** W1 sign-off. **Parallel with:** W2/W4/W5. **Reviewer:** below.

## Goal
Document and diagram `src/core` architecture: entrypoints, domain clusters, Session orchestration, persistence/boundaries, and dependencies.

## Inputs
- W1 tooling/configs, `agents/BLUEPRINT.md`
- `src/core/**` (esp. `index.ts`, `types.ts`, `session.ts`, `projectFile.ts`, `grid.ts`, `geometry.ts`, `mapPieces.ts`, `areaEffects.ts`, `tokens.ts`, `combat*`, `library*`, `converters/**`, `spells.ts`, `open5eWeb.ts`, `dd2vtt.ts`, `imageInfo.ts`, `backdrop.ts`)

## Steps
1. Write `docs/architecture/modules/core/README.md`: purpose, public entrypoints, subclusters (session/persistence, map/grid/calibration/pieces, areas/effects/tokens, combat/groups/conditions/turns, library/spells/templates/drafts, converters/open5e web), pure domain vs IO-ish/stateful boundaries.
2. Generate dependency-cruiser and madge sources into `modules/core/generated/`: overview + focused views (session, combat, library+converters, others as needed for readability).
3. Generate tplant `.puml` (scoped) for key domain types/Session/command-model structures.
4. Run `arch:check`.

## Deliverables
- `modules/core/README.md` and generated `.mmd`/`.puml`/supporting sources per blueprint.

## Completion criteria
- [ ] Session shown as orchestration hub with correct major dependencies.
- [ ] Major subsystems and boundaries represented without unreadable graphs.
- [ ] All sources pass `arch:check`.

## Reviewer C checklist
- [x] Accuracy vs actual imports/responsibilities (incl. `projectFile`, `dd2vtt`, `imageInfo`, `contentId`, `open5eWeb`, `backdrop`).
- [x] Focused views aid understanding; names/relationships correct.
- [x] tplant output scoped and meaningful.
- [x] `arch:check` passes.
- [x] PASS / BLOCKED: PASS (Session/subclusters/boundaries documented; focused dep graphs and scoped tplant types/contracts consistent with `src/core`; validated).
