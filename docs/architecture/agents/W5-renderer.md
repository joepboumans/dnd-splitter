# W5 — Renderer modules (DM, Player, Render)

**Role:** Agent E. **Depends on:** W1 sign-off. **Parallel with:** W2–W4. **Reviewer:** below.

## Goal
Document and diagram `src/renderer/src/dm`, `src/renderer/src/player`, and `src/renderer/src/render` with clear boundaries and data/render flow.

## Inputs
- W1 tooling/configs, `agents/BLUEPRINT.md`
- `src/renderer/src/dm/**` (App, MapView, tools, panels/dialogs, library/combat UI, selection/rule helpers)
- `src/renderer/src/player/**` (main, layout, strip, stripLayout, transition)
- `src/renderer/src/render/**` (fog, grid, markers, tokens, mapPieces, mapImage, tokenImage, geometry, extent, inverseRegion, softEdge, mistFilter)
- `src/renderer/src/api.ts`, `src/shared/api.ts`

## Steps
1. Write READMEs:
   - `modules/renderer-dm/README.md`: React/Pixi orchestration, model/status subscriptions, tool system (`rail/context/index` + concrete tools), selection/state rules, panels/dialogs/library/combat flows, command/API usage.
   - `modules/renderer-player/README.md`: `onPlayerModel` ingest, Pixi scene/layers, viewport/marker transitions, HTML strip/layout, render util usage.
   - `modules/renderer-render/README.md`: shared primitives, pipeline/layer responsibilities, texture/image loading, DM vs player consumers.
2. Generate dependency-cruiser/madge sources per module (and focused/cross views, e.g. DM tools, render consumers) into `generated/`.
3. Generate tplant `.puml` for key controllers/classes/interfaces where TS structure is informative (scoped).
4. Run `arch:check`.

## Deliverables
- Three module READMEs and generated sources per blueprint.

## Completion criteria
- [ ] Separation of DM, Player, and shared render responsibilities is explicit.
- [ ] Tool/state/command and render/asset flows represented accurately.
- [ ] All sources pass `arch:check`.

## Reviewer E checklist
- [x] Accuracy vs `App.tsx`, `MapView.ts`, `tools/*`, `player/main.ts`, `render/*`, `../api`.
- [x] Diagrams readable (focused subgraphs where needed).
- [x] tplant scoped/useful.
- [x] `arch:check` passes.
- [x] PASS / BLOCKED: PASS (DM/Player/Render responsibilities, tool/model/render flows and send-vs-live usage reflected in READMEs and focused generated views; validated).
