# Map schema

Closed set of card types and their frontmatter. File names are kebab-case slugs of the card's title.

| Field | Values |
|---|---|
| `type` | `object` (a noun, in `objects/<cluster>/`) · `process` (a verb, in `processes/`; `consumes` / `produces` link object cards) |
| `cluster` | `project`, `screens`, `visibility`, `tokens`, `effects`, `combat`, `library`, `notes` (objects only) |
| `universe` | `live`, `leftover`, `ghost` (see [`../CONTEXT.md`](../CONTEXT.md)) |
| `status` | `stub` (frontmatter only; a ghost card adds a short body naming its spec issue) · `verified: <YYYY-MM-DD> <commit>` (every claim cited) · `stale` |
| `title` | the glossary term; the card's first heading repeats it |
| `entity` | the file that owns the noun, or `none` for a ghost |
| `description` | one line, shown in the cluster's generated `_index.md` |

Rules: `verified` needs a date, a commit and `path:line` citations. If a comment and the code disagree, the code wins
and the card says so. Clusters follow the glossary's sections, except that Condition Icon is in `library`.
