# W4 — Main, Preload, Shared modules

**Role:** Agent D. **Depends on:** W1 sign-off. **Parallel with:** W2/W3/W5. **Reviewer:** below.

## Goal
Document and diagram Electron shell boundaries: `src/main`, `src/preload`, `src/shared`.

## Inputs
- W1 tooling/configs, `agents/BLUEPRINT.md`
- `src/main/**` (`index.ts`, `displays.ts`, `identify.ts`, `libraryStore.ts`, `projectStore.ts`)
- `src/preload/index.ts`
- `src/shared/**` (`api.ts`, `panelWidths.ts`, `displayNames.ts`, `electronDisplay.*`)

## Steps
1. Write READMEs:
   - `modules/main/README.md`: lifecycle/startup, windows (DM/player), display picking/identify/resolution, IPC registration/handlers, autosave & `projectStore`, `libraryStore`/image/Open5e flows, status/model broadcast.
   - `modules/preload/README.md`: `contextBridge` exposure, invoke/send/subscribe mapping to `IPC`/`DndSplitterApi`.
   - `modules/shared/README.md`: contract/types boundary, IPC channel constants, display/panel/electron-display helpers.
2. Generate dependency-cruiser/madge sources per module and for key cross-deps (main↔shared, preload↔shared) into respective `generated/`.
3. Generate tplant `.puml` for shared API/contracts (and main structures if informative).
4. Run `arch:check`.

## Deliverables
- Three module READMEs and generated sources per blueprint.

## Completion criteria
- [ ] IPC contract mapping and ownership boundaries clear and correct.
- [ ] Store/window/display responsibilities reflected accurately.
- [ ] All sources pass `arch:check`.

## Reviewer D checklist
- [x] Fidelity to `main/index.ts`, `shared/api.ts`, `preload/index.ts`.
- [x] Correct separation of concerns (no misattribution to renderer/core).
- [x] Diagrams readable and scoped.
- [x] `arch:check` passes.
- [x] PASS / BLOCKED: PASS (IPC/channel mapping, window/display/autosave/library/Open5e ownership and shared contract boundaries align with implementation; preload tplant omitted by design and documented; validated).
