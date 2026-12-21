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

### UI controls

No checkboxes in the UI. For an on/off setting, use a `<button className="toggle">` with `aria-pressed`. When both states deserve a name, use a `.segmented` group of `aria-pressed` buttons. To pick items from a list, use an icon tick: a `toggle icon` button showing Check/Square. See #229.

### Tests

A pre-commit hook (`.githooks/`, set up by `npm install`) runs lint, typecheck and unit tests. Run e2e with `npm run test:e2e:hidden` (append spec files to narrow it): it draws on a hidden X screen, so it never takes the DM's focus. In a worktree, link the main checkout's `node_modules` first.
