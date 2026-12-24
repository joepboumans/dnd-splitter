# Walking the map

Open one card, not a folder. Start at [`objects/CONTEXT.md`](objects/CONTEXT.md), pick the cluster, read its
`_index.md`, open the card. Follow a card's links to source; do not slurp `objects/`.

## Universes

Every card says which one it is in (`universe:` in its frontmatter).

| Universe | Meaning |
|---|---|
| live | In the code and in use. Implement and cite against it. |
| leftover | Still present, no longer the main path. Touch only if that path is in scope. |
| ghost | In the glossary or docs, not in the code. Do not implement against it without a spec. |

## Names that collide

- **Map** is a battle map in a Project ([card](objects/project/map.md)). This folder, `docs/map/`, is the system map.
- **Area** is a region of the Map the DM reveals ([card](objects/visibility/area.md)). A Spell's area lives in
  `src/core/areaEffects.ts` ([Spell area](objects/effects/spell-area.md)), not in `src/core/session/areas.ts`.
- **Custom Condition** is used in combat but stored in the Library: `src/core/libraryCustomConditions.ts`.
- **Condition Icon** belongs to the Library; its images are read by `src/main/libraryStore.ts`.
- **Session** is the core state object (`src/core/session/`), not a night of play.
- **Send** is the DM's action that updates the Table View window, not an IPC send.
- **Fog** is the cover over unrevealed ground; "fog of war" in the `/wayfinder` skill is unrelated.

## Related shelves

Words: [`GLOSSARY.md`](../../GLOSSARY.md). Decisions: [`docs/adr/`](../adr/). Processes and module imports:
[`docs/architecture/README.md`](../architecture/README.md). A card links to these; it does not copy them.
