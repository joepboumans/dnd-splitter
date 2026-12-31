# DnD Splitter: agent entry

An Electron app that splits a D&D battle map into a DM View and a Table View. This file only routes; the
content lives in the files it points at, with three deliberate exceptions below.

- When a workflow skill finishes, say which step of `CONTEXT.md` that was, whether its check passed, and the next
  step with its skill. This rule lives here, not in `CONTEXT.md`, because only this file is loaded every session.
- The root `CONTEXT.md` is the issue-to-PR workflow, not a legacy glossary: never rename it to `GLOSSARY.md`
  (`/setup-matt-pocock-skills` offers to). Domain words live in `GLOSSARY.md`.
- Never run the full e2e suite locally unless the owner asks, also where a skill says "full test suite" (`/implement`
  does): there it means the unit tests, `npm run test:e2e:core` and the related specs. The PR pipeline runs the rest.

Claude Code reads this file directly, so there is no `CLAUDE.md` pointer.

| For | Read |
|---|---|
| Any change, from issue to merged PR | [`CONTEXT.md`](CONTEXT.md): the six steps, their skills and checks |
| Rules every code change follows | [`docs/agents/conventions.md`](docs/agents/conventions.md) |
| Running or writing e2e tests | [`docs/agents/e2e.md`](docs/agents/e2e.md) |
| Domain words and past decisions | [`docs/agents/domain.md`](docs/agents/domain.md) → `GLOSSARY.md`, `docs/adr/` |
| GitHub issue commands | [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md) |
| Triage label names | [`docs/agents/triage-labels.md`](docs/agents/triage-labels.md) |
| What a noun is, and what a change to it hits | [`docs/map/AGENTS.md`](docs/map/AGENTS.md) |
| How the system fits together | [`docs/architecture/README.md`](docs/architecture/README.md) |
| Library file format | [`docs/library-schema.md`](docs/library-schema.md) |
| Building and running the app | [`README.md`](README.md), Development |

Skills live in `.claude/skills/` (see its `README.md`). Code lives in `src/` (`core`, `main`, `preload`, `renderer`,
`shared`); e2e specs in `e2e/`; dev and packaging scripts, and the AppImage's launcher, in `scripts/`.
