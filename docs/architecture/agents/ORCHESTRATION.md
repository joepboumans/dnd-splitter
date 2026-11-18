# Architecture work orchestration

Execute work packages in order. Each package = **Agent** produces deliverables, then **Reviewer** signs off against its checklist before dependents proceed.

## Execution order
1. **W1** `agents/W1-tooling-scaffold.md` — **blocks W2–W6**. (Agent A → Reviewer A)
2. **W2–W5 in parallel** after W1 sign-off:
   - **W2** `agents/W2-high-level.md` (Agent B → Reviewer B)
   - **W3** `agents/W3-core.md` (Agent C → Reviewer C)
   - **W4** `agents/W4-main-preload-shared.md` (Agent D → Reviewer D)
   - **W5** `agents/W5-renderer.md` (Agent E → Reviewer E)
3. **W6** `agents/W6-integration.md` after W2–W5 sign-offs. (Agent F → Reviewer F, final gate)

## How to start an agent
Provide the agent: this file, `README.md`, `BLUEPRINT.md`, its `W*.md` brief, and (for reviewers) the matching checklist in the brief. Require the agent to:
- read the brief and referenced code/docs,
- produce only in-scope changes,
- run relevant validation (`arch:gen`/`arch:check`/renders as applicable),
- report: files changed, artifacts produced, validation results, open issues.

## Global constraints
- Committed diagram artifacts: **sources only** (`.mmd`, `.puml`, tool source outputs as needed). No committed `.svg`/`.png`.
- Render outputs go to `docs/architecture/.rendered/` (gitignored).
- Tools in use: **dependency-cruiser**, **madge**, **tplant** (all required). Validation/render: **Mermaid CLI** + **Java/PlantUML/Graphviz** (Windows + Linux).
- Do not modify stale root files: `areaEffects.*`, `auth.mmd`.
- Keep diagrams accurate to code and ADRs/GLOSSARY; prefer readable scoped views over hairballs.

## Handoff
On completion, update brief status in commit/PR notes (or a short note in the work log if added by W1) with reviewer sign-off: `Wn: PASS|BLOCKED (notes)`.
