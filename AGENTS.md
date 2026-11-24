## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on joepboumans/dnd-splitter (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

This repo has a single context, with one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Keyboard shortcuts and mouse controls

When you add or change a DM Screen shortcut or mouse control, update the help overlay's list next to the keyboard handler in the same change. Tool keys and hints come from `RAIL_GROUPS` and need no extra edit.

### Architecture diagrams

`docs/architecture/README.md` holds the hand-kept diagrams of the system's shape. When a change alters that shape, update the matching diagram there in the same change. Shape changes are: a module or process added or removed, an IPC channel added, removed or renamed, a change in which modules import which, or a change to the send-vs-live flow. To see the current import graph, run `npm run arch:module`.
