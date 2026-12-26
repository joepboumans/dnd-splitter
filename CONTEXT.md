# Issue to merged PR: the workflow

One unit of work is a GitHub issue on joepboumans/dnd-splitter that ends as a merged PR. Six steps, each ending at a
check; nothing moves on until its check passes.

**Status lives in GitHub, not on disk** (a deliberate break of ICM's status-on-disk rule): the issue's triage label
says where it is, and its linked PR says the rest. To see the state of work, run
`gh issue list --state open --json number,title,labels` and `gh pr list`. Label names: `docs/agents/triage-labels.md`.
For the same reason no check writes a `check.md`: a person's check is a comment or approval on the issue or PR, and
the script checks (pre-commit, the PR pipeline) report in the terminal and on the PR.

Every step reads `docs/agents/domain.md` first and uses the glossary's words. Do NOT load the whole `docs/adr/`
folder, only the ADRs for the area in play.

| # | Step | Skill | Reads | Writes | Check |
|---|---|---|---|---|---|
| 1 | Triage | `/triage` | the new issue | label + agent-ready brief on the issue | owner agrees with the label |
| 2 | Spec | `/grill-with-docs` (or `/grilling`), then `/to-spec` | the triaged issue, relevant ADRs | spec issue, with **Supersedes** per `docs/agents/issue-tracker.md` | owner reads the spec issue |
| 3 | Tickets | `/to-tickets` | the spec issue | sub-issues with blocking edges | owner approves the ticket list |
| 4 | Implement | `/implement`, `/tdd` | one unblocked ticket, `docs/agents/conventions.md`, `docs/agents/e2e.md` for UI | commits on a `<type>/<slug>` branch | pre-commit hook passes; UI changes have red-first e2e with looks asserted; `npm run test:e2e:core` and the related specs pass |
| 5 | Review | `/code-review` | the diff since `main`, the ticket | fixes on the branch | every finding fixed or answered |
| 6 | PR | `/pr` | the branch, the ticket | PR body; `gh pr create` | the PR pipeline is green, fixed by the agent that opened the PR; owner merges |

Notes:

- A small issue may skip steps 2 and 3: when triage writes a brief one session can implement, that brief is the spec.
- Work too big for one session starts with `/wayfinder` instead of step 2. It ends when no decision is left
  open; its Destination (often a spec issue) then enters at step 2's check or step 3.
- An agent never merges: step 6's merge is the owner's.
