# Library references from Notes, and how they read in Obsidian

Research for [#321](https://github.com/joepboumans/dnd-splitter/issues/321), part of the v1.2 Notes polish map
([#320](https://github.com/joepboumans/dnd-splitter/issues/320)). Standing decision 5 on the map: Stat Blocks, Spells,
Lair Actions and Conditions can be referenced from Notes. Hovering one shows its Library card, the way a Link preview
does, and clicking one opens it in the Library. The DM finds `[[` plus the whole Library too much.

Question: which syntax keeps a Notes folder readable in Obsidian, and how can the `[[` picker reach the Library only
when the DM asks for it?

Sources read 2026-12-20. Sources are cited inline. "Not documented" means the source we read does not say.

## What Obsidian does with each candidate syntax

### Wikilinks, with or without a prefix (`[[Goblin]]`, `[[@Goblin]]`, `[[lib:Goblin]]`)

- Obsidian writes links as wikilinks by default: `[[Three laws of motion]]`. If the target does not exist, clicking the
  link creates that Note. ([Internal links](https://obsidian.md/help/links))
- "A string which contains the following characters may not work as a link: `# | ^ : %% [[ ]]`." So `[[lib:Goblin]]`
  is on Obsidian's list of link text that may not work. `@` is not on the list.
  ([Internal links](https://obsidian.md/help/links))
- So `[[@Goblin]]` shows in Obsidian as an ordinary link to a missing Note named `@Goblin`, and clicking it creates an
  empty `@Goblin.md`. The text still reads fine. This follows from the two rules above; the help page does not show
  this exact case.
- **Obsidian already switches picker modes with a character typed right after `[[`.** `[[#` lists the current Note's
  headings, `[[##` searches headings across the vault, and `[[^^` searches blocks across the vault.
  ([Internal links](https://obsidian.md/help/links)) A `[[@` Library mode would follow the same pattern.

### Markdown link with a custom scheme (`[Goblin](dnd-splitter://statblock/<id>)`)

- Obsidian's own URI scheme is `obsidian://action?param=value`, with actions such as `open`, `search` and `new`. The
  help page mentions other apps' schemes only as `x-success` callbacks. It does not say what Obsidian does when you
  click a Markdown link with another scheme. ([Obsidian URI](https://obsidian.md/help/uri))
- In Obsidian, the link text (`Goblin`) reads cleanly and the URL is hidden in Reading view. What a click does is not
  documented. Most likely the OS gets the URL, which does nothing unless DnD Splitter registers the scheme.
  (Unverified.)
- DnD Splitter already ignores such links as files: `parseLinks` skips any destination with a scheme ("A web or other
  scheme link (https:, obsidian:, mailto:) is not a file in the folder", `src/core/noteLinks.ts`). Moving files would
  never rewrite them.
- The URL can carry a stable id, so two Stat Blocks with the same name stay apart. GLOSSARY allows that: a same-named
  import that is not identical is "added as a copy", and two Library Spells "may share a name when their Sources
  differ". Wikilinks by name cannot tell such items apart.

### Tags (`#statblock/goblin`)

- Tags allow letters, numbers, `_`, `-` and `/` (for nested tags), but "Tags can't contain blank spaces". Clicking a tag
  searches for it. ([Tags](https://obsidian.md/help/tags))
- So "Ancient Black Dragon" would have to be written `#statblock/ancient-black-dragon`. In Obsidian it searches the
  vault instead of opening anything. It is a poor fit for names.

### Dataview inline fields (`[monster:: Goblin]`)

- Dataview reads `Key:: Value`, `[field:: value]` inline, and `(field:: value)` with the key hidden.
  ([Dataview README](https://github.com/blacksmithgu/obsidian-dataview))
- Without the Dataview plugin, this is literal text in Obsidian. It is metadata for queries, not a link.

### Library items exported as Notes

- Fantasy Statblocks (the main TTRPG bestiary plugin for Obsidian) reads a creature from any Note whose frontmatter has
  `statblock: true` and a `name`, when "Parse Frontmatter in Notes" is on.
  ([Fantasy Statblocks README, 2023](https://github.com/javalent/fantasy-statblocks/blob/7529eb0ed358b3fb4ab84b4c6d6b9175550aad08/README.md#creating-creatures-in-frontmatter);
  the current README points to [plugins.javalent.com](https://plugins.javalent.com/home), which did not show the
  syntax when fetched.)
- If DnD Splitter wrote one `.md` per Library item into the Notes folder, a plain `[[Goblin]]` would resolve in both
  apps, and Obsidian's own hover preview would work. The cost is a second copy of the Library. GLOSSARY says the
  Library is "kept in one folder outside any Project", so the copy would need syncing.

## How the TTRPG plugins for Obsidian refer to monsters

They refer to monsters **by name, inside code**, not with links:

- Fantasy Statblocks: a fenced `statblock` block with `monster: <SRD/Homebrew Monster Name>`. Other fields override it,
  and `extends` keeps a live link to the base creature. Wikilinks are allowed inside the block (`image: [[bear.png]]`),
  and the plugin "will … try to render any wikilinks as Obsidian links". Creatures are stored "by name" (`bestiary.get("Ancient Black Dragon")`).
  ([Fantasy Statblocks README, 2023](https://github.com/javalent/fantasy-statblocks/blob/7529eb0ed358b3fb4ab84b4c6d6b9175550aad08/README.md))
- Initiative Tracker: a fenced `encounter` block whose `creatures:` lines name monsters (`- 1: Goblin` "Look up Goblin
  by its indexed name with Fantasy Statblocks"). In running text it uses inline code: `` `encounter: 2: Goblin` ``.
  Clicking a creature's name in the tracker opens its statblock.
  ([Initiative Tracker GUIDE](https://github.com/Obsidian-TTRPG-Community/initiative-tracker/blob/HEAD/GUIDE.md#creature-reference))
- Without those plugins, both show as plain code. They are readable but do nothing.

## Autocomplete plugins and trigger characters

- Various Complements has separate sources (current file, current vault, custom dictionary, internal link, front
  matter), each with its own on/off setting and "Min number of characters for trigger". Its docs do not describe a
  prefix character that limits completion to one source.
  ([Docs home](https://tadashi-aikawa.github.io/docs-obsidian-various-complements-plugin/),
  [Custom dictionary complement](https://tadashi-aikawa.github.io/docs-obsidian-various-complements-plugin/1.%20Features/Custom%20dictionary%20complement/))
  A DM using Obsidian could still put the Library's names in a custom dictionary to complete them there. The plugin is
  in security-only maintenance (README).
- Obsidian's own picker is the precedent for a trigger: `[[#`, `[[##`, `[[^^` (above).

## How the `[[` picker could get a Library mode

What CodeMirror provides (`@codemirror/autocomplete` 6.20.4, `node_modules/@codemirror/autocomplete/dist/index.d.ts`):

- `CompletionContext.matchBefore(expr)` returns the match "directly before the cursor". The source decides what it
  answers from the typed text.
- `autocompletion({ override })` sets the sources used. `CompletionResult.update` updates the list synchronously as
  the DM types. `Completion.info` can return a DOM node or a Promise of one, shown next to the selected option, which
  is where the Library card could appear while picking.
- `hoverTooltip` (`@codemirror/view`) is already used for Link previews in `src/renderer/src/dm/noteEmbeds.ts`, so the
  hover card for a Library reference fits the same place.

How it fits today's code (`src/renderer/src/dm/noteCompletion.ts`):

- `noteLinkSource` matches `/!?\[\[[^[\]|]*$/`. It already branches on `#` for headings. A second branch for text that
  starts with `@` could list only the Library, through the same `fuzzyResult`, with the kind (Stat Block, Spell, Lair
  Actions, Condition) as `detail`. No second source is needed. The file warns that a second source greys the list out
  on every key, so this matters.
- The `/` menu (`more`) could gain a "Link to Library" entry that types `[[@` and opens the picker, the same way
  `openNotePicker` types `[[` for the formatting bar.
- Plain `[[` keeps listing only Notes, so the DM never sees the whole Library unless asked.

## Comparison

| Syntax written in the Note | Reads in Obsidian | Click in Obsidian | Same-named items | Picker trigger in DnD Splitter | Work |
| --- | --- | --- | --- | --- | --- |
| `[[@Goblin]]` | Link, shown as unresolved | Creates empty `@Goblin.md` | Ambiguous by name | `[[@` (like Obsidian's `[[#`) | Small: branch in `noteLinkSource`, resolve `@` against the Library |
| `[[Goblin]]`, Library as fallback when no Note matches | Unresolved link (resolved only if exported) | Creates `Goblin.md` | Ambiguous, and a Note with that name wins | `[[@` picks, writes plain name | Small, but resolution is hidden |
| `[[lib:Goblin]]` | `:` is on Obsidian's "may not work" list | Unreliable | Ambiguous | `[[lib:` | Small, but against Obsidian's advice |
| `[Goblin](dnd-splitter://statblock/<id>)` | Clean text, URL hidden | Not documented (likely nothing) | Exact by id | `[[@` picks, writes Markdown link | Medium: new link kind, ids in text |
| `#statblock/goblin` | Tag, no spaces | Searches the vault | Ambiguous | `#` clashes with headings | Small, poor readability |
| `[monster:: Goblin]` | Plain text without Dataview | None | Ambiguous | Custom | Small, not a link |
| Exported Library Notes + `[[Goblin]]` | Real link, Obsidian hover works | Opens the exported Note | Needs unique file names | `[[` would list them as Notes again | Large: export and sync a copy of the Library |

## Recommendation (the decision is the DM's)

Use **`[[@` to open a Library-only picker, and write `[[@Name]]`**:

- It follows Obsidian's own pattern of a mode character after `[[`.
- Plain `[[` stays Notes-only, which answers the "too much" complaint.
- It stays a readable wikilink in Obsidian, and the `@` marks it as a Library item at a glance.
- It is the smallest change to `noteCompletion.ts` and `noteLinks.ts`.

Open points for the DM:

1. **Same-named items.** Pick one: the first by kind order (Stat Block, Spell, Lair Actions, Condition); the picker
   writes `[[@Name (Source)]]` when names clash; or switch to the id-carrying Markdown link.
2. **Clicking in Obsidian.** Clicking `[[@Goblin]]` in Obsidian makes an empty `@Goblin.md`. If that matters, exported
   Library Notes are the only option where links also work in Obsidian, and they cost the most.
