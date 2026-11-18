# W6 — Integration, verification, and handoff

**Role:** Agent F. **Depends on:** W2–W5 sign-offs. **Reviewer:** final gate below.

## Goal
Integrate all architecture docs/diagrams into a consistent, validated, navigable package.

## Inputs
- All outputs from W1–W5, `docs/architecture/README.md`, `agents/BLUEPRINT.md`, `agents/ORCHESTRATION.md`

## Steps
1. Finalize `docs/architecture/README.md`: index/navigation, high-level summary, module index, how to read/update diagrams, regen/validate/render commands and prereqs (Windows+Linux).
2. Ensure every in-scope `.mmd` and `.puml` is covered by `arch:check`; normalize filenames/locations/links; reconcile blueprint vs actual artifacts (document any justified deviations).
3. Run `arch:gen` and `arch:check` (and a sample `arch:render:svg`/`png` if feasible) and fix integration issues.
4. Confirm stale root files `areaEffects.*` and `auth.mmd` are untouched. Do not commit rendered binaries.
5. Record completion summary (files/artifacts/validation/prereqs notes) in PR/commit context or a short `docs/architecture/STATUS.md` if useful.

## Deliverables
- Consistent `docs/architecture/**` with validated sources and complete navigation.
- Passing validation run evidence.

## Completion criteria
- [ ] High-level + all 7 module docs/diagrams present and linked.
- [ ] dependency-cruiser, madge, tplant all represented with committed configs/scripts/sources.
- [ ] `arch:check` passes for all in-scope diagrams.
- [ ] README sufficient for future regen/update.

## Reviewer F checklist (final gate)
- [x] Scope complete: high-level, core, main, preload, shared, renderer-dm, renderer-player, renderer-render.
- [x] All three tools demonstrably used; no committed SVG/PNG; render path gitignored.
- [x] Every `.mmd`/`.puml` validates/compiles.
- [x] Cross-links and technical claims consistent with code/ADRs/GLOSSARY.
- [x] Windows+Linux prereqs/commands documented.
- [x] PASS / BLOCKED: PASS (README/status/navigation integrated; `arch:gen` clean and `arch:check` passes for 28 `.mmd` + 7 `.puml`; sources only committed by design).
