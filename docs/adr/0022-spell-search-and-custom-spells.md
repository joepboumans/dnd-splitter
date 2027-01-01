# Spells are searched in the Effect Marker panel, and the DM can add their own

_Amended by ADR-0031: the Spell search moves to the Library drawer's Spells tab and is gone from the Effect Marker panel._

_Amended by [#286](https://github.com/joepboumans/dnd-splitter/issues/286): a placed marker's Marker Texture does follow edits to its Spell; the rest of the marker stays as placed, and a Project carries the textures it uses ("Placed markers are copies" below)._

_Amended by ADR-0041: a Library Spell may have no area; it is listed and searched with the others, without a Place button ("What is found" and the rejected options below). It also holds the spell's level, casting time, range and save, and a PC shows its own version of it._

_Builds on ADR-0013 (placing an area from a Stat Block) and ADR-0011 (the Library Schema)._

The built-in SRD 5.1 spell table was only reachable through a Stat Block's Spellcasting, so placing a PC's Fireball
meant picking Sphere, dragging out 20 ft and choosing a colour by hand. Now, while an Effect Marker tool (M) is active,
the side panel has a Spell search. Picking a spell starts the Place Area tool with that spell's shape, size, colour and
duration; Escape goes back to the Effect Marker tool. The SRD table only has spells from the SRD, so the DM can add
their own Spells to the Library.

## Decisions

- **What is found**: every Spell with an area, built-in SRD 5.1 ones and the Library's own. Spells without an area are
  left out. Stat Block features (such as a dragon's breath) are not searched; they keep their "place" buttons.
- **Fuzzy search**: the query matches fuzzily on name, shape and damage type, so "fire cone" finds Burning Hands. Each
  result shows its shape, size and a damage-type colour swatch. Enter places the top result.
- **Recent Spells**: with the field empty, the Spells most recently placed in this Project are listed first. They are
  saved in the Project file.
- **Caster**: the selected Token, if exactly one is selected; otherwise, in Combat, the Token whose turn it is;
  otherwise none, and everything follows the mouse. The caster decides where a cone or line starts and whose turn the
  duration counts on, as in ADR-0013.
- **Custom Spells live in the Library**: a `spells` list in `library.json`, next to `statBlocks`. A Spell holds `id`,
  `name`, `shape` (sphere, cone, line, cube or cylinder), `size` in feet, optional `width`, `damageType` and
  `duration` (the same fields as a feature's `effect`), and optional free `text` shown with the search result.
- **Editing**: the Library drawer gets a Spells section with a small form to add, edit and delete Spells, like the
  Stat Block editor.
- **Same name as an SRD spell**: the Library's Spell replaces the SRD one everywhere, so the DM can fix or house-rule
  it.
- **Stat Blocks use them too**: a Spellcasting feature that names a Library Spell gets a "place" button for it, as it
  does for SRD spells.
- **Placed markers are copies**: an Effect Marker keeps what it was placed with; editing or deleting a Spell later does
  not change markers already on the Map, and a Project never depends on the Library (ADR-0005).
- **Rules version**: the built-in table stays SRD 5.1 (2014).

## Considered options

- A Spell tool on the rail with its own shortcut, or a global search shortcut: rejected, the Effect Marker tools are
  where the DM already is when placing an area, and a new tool adds a key to learn.
- Custom Spells saved in each Project: rejected, a DM's spells are reused across Projects, and the Library is already
  the shared, hand-editable place for content.
- Listing an SRD spell and a same-named Library Spell side by side: rejected, it makes house-ruling a spell harder and
  the list noisier.
- Showing spells without an area greyed out: rejected, the search is for placing, and they would outnumber the rest.
- Importing Spells from 5etools or Open5e: left for its own issue.
