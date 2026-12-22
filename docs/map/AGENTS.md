# DnD Splitter system map

A walkable map of the code for agents about to change it: what each noun is, and what else moves when you touch it.
The code is the source of truth; cards cite it and never restate it.

| For | Go to |
|---|---|
| How to walk the map, and the names that collide | [`CONTEXT.md`](CONTEXT.md) |
| A noun (Token, Area, Session, ...) | [`objects/CONTEXT.md`](objects/CONTEXT.md) → its cluster's `_index.md` → one card |
| A movement: Send, save, import, a combat turn, ... | [`processes/CONTEXT.md`](processes/CONTEXT.md) → [`processes/_index.md`](processes/_index.md) |
| What a change will hit, and what points in from outside | [`effects/CONTEXT.md`](effects/CONTEXT.md) |
| Card fields and allowed values | [`_meta/schema.md`](_meta/schema.md) |
| A new card | copy from [`_templates/`](_templates/) |

Regenerate a cluster's index after changing its cards, from this folder:
`python -I _tools/index.py objects/<cluster>`. Check links: `python -I _tools/links.py`.
