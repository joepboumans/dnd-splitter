# W1 — Baseline, tooling, and diagram blueprint

**Role:** Agent A (Tooling/Scaffold). **Blocks:** W2–W6. **Reviewer:** see checklist below.

## Goal
Install and wire **dependency-cruiser**, **madge**, and **tplant**; scaffold `docs/architecture/`; prove `arch:gen`, `arch:check`, and render-to-svg/png work on Windows + Linux. Finalize concrete artifact names/configs consistent with `BLUEPRINT.md`.

## Inputs
- `docs/architecture/README.md`, `agents/ORCHESTRATION.md`, `agents/BLUEPRINT.md`
- Repo config: `package.json`, `tsconfig.json`, `electron.vite.config.ts`, source layout under `src/`

## Steps
1. Add devDependencies and npm scripts: `arch:gen`, `arch:check`, `arch:render:svg`, `arch:render:png` (cross-platform Node wrappers/scripts; no bash-only). Include Mermaid CLI and a PlantUML check/render path using **Java + PlantUML + Graphviz**.
2. Add configs/presets for dependency-cruiser and madge (scoped to `src/**` as appropriate, exclude `node_modules`, `out`, `release`, and noisy artifacts; collapse/group externals; tsconfig-aware). Define per-scope entrypoints for high-level and each module.
3. Add tplant invocation strategy (scoped file sets per target in blueprint) producing `.puml` sources.
4. Create/update doc skeleton: `docs/architecture/**` READMEs and `generated/` dirs as needed; ensure `docs/architecture/.gitignore` ignores `.rendered/` (and any other render output path you choose—document it).
5. Spike: generate at least one sample source per tool and validate/compile it; run render command(s) to prove SVG/PNG generation into the gitignored render path.
6. Document prerequisites and exact commands in `docs/architecture/README.md`; update `BLUEPRINT.md` only if filenames/paths must change (keep stable otherwise).

## Deliverables
- Updated `package.json` (+ lockfile as appropriate), tool configs, arch scripts/helpers.
- Working `arch:gen`, `arch:check`, `arch:render:svg`, `arch:render:png`.
- Sample compiled/validated diagram sources committed (all three tools represented).
- Scaffolded module/high-level READMEs and `generated/` locations per blueprint.

## Completion criteria
- [ ] All three tools installed, configured, and used in scripts/artifacts.
- [ ] `arch:check` validates every in-scope `.mmd` and `.puml` (exit 0).
- [ ] Render commands produce SVG/PNG in gitignored path on the current platform; commands documented for Windows+Linux.
- [ ] No committed rendered binaries; no changes to stale root `areaEffects.*`/`auth.mmd`.
- [ ] No app/runtime behavior changes outside tooling/docs.

## Reviewer A checklist
- [ ] dependency-cruiser, madge, tplant all present and exercised.
- [ ] Scopes exclude `node_modules/out/release` and avoid unreadable full-repo graphs by default.
- [ ] Scripts are reproducible and cross-platform; prereqs clearly documented.
- [ ] Blueprint coverage matches high-level + 7 modules and real code boundaries.
- [ ] Validation passes locally as reported.
- [ ] PASS / BLOCKED: ___
