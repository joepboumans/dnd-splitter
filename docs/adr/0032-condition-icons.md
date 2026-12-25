# Condition Icons: game-icons.net art, uploads in the Library, carried in the Project

_Amends ADR-0013 ("Token marks": the DM Screen shows Condition dots) and ADR-0025 ("How the Strip draws one": a
Custom Condition has no icon). Decided in
[How should Condition Icons work: built-in set, uploads, layout?](https://github.com/joepboumans/dnd-splitter/issues/188);
the prototype is on branch `prototype/condition-icons`._

Every Condition players see now has a **Condition Icon**, drawn on its Token during Combat. The 15 5e conditions ship
with built-in icons taken from game-icons.net (CC BY 3.0), credited in `THIRD_PARTY_NOTICES.md`. The DM can upload a
PNG, WebP or JPEG as a Custom Condition's icon, or to replace a built-in one. An upload is cropped to a square and shrunk
to 128 px WebP. It is kept app-wide in the Library, and each Project carries a copy of the uploaded icons its Combatants
use, so a Project never depends on the Library (ADR-0005). On open, the Library's image wins where it has one, as
ADR-0025 does for descriptions. An icon set in a session is the Library's: choosing another Library folder replaces the
old Library's icons with the new one's, or the opened Project's own where it has none, and merges nothing. A Custom
Condition taken off the Library's list keeps its icon on the chips using it and is forgotten after them.

On the Turn Order Strip each Condition is one plain line, "icon Name · N": the bare icon at text height (built-ins in the
card's text colour, uploads as they are, an imageless Custom Condition's two letters underlined), its name and its turns
left. The end edge, whose turn it ends on, ✦ and italics are gone, amending ADR-0027: the timing crowded out names, and
the icon already tells a Custom Condition apart. Decided in
[How should Turn Order Strip cards show Condition Icons next to their names?](https://github.com/joepboumans/dnd-splitter/issues/191);
the prototype is on branch `prototype/strip-icons`. Tokens keep the dark disc, which a card's plain background does not
need.

_Amended by [Square Condition Icons](https://github.com/joepboumans/dnd-splitter/issues/427): on a Token the disc is a
rounded square with a white border and a dark edge, on the Theme's ground (ADR-0037), so nobody takes one for a small
Token. The icons are above the turn ring's points
([#426](https://github.com/joepboumans/dnd-splitter/issues/426)), so players can always read every Condition; only the
DM View's selection brackets and the turns left are above them._

_Amended by ADR-0039: on the Turn Order Strip a waiting card with two or more Conditions, and every turned card, shows them
as square Condition Icons with their turns left instead of lines. The card taking its turn still writes them all out._

## Marker Textures follow it (amended in #447)

An Effect Marker's texture, chosen for a damage type or a Library Spell (#286, #451), is kept the same way: in the Library, with a
copy in each Project that uses it, the Library's winning. Two things differ from an icon, both decided by the owner after
the review of [#454](https://github.com/joepboumans/dnd-splitter/pull/454):

- **An upload is kept.** Until then an uploaded image was deleted once nothing drew with it. Now a damage type's upload stays in the Library
  while a built-in texture or its plain line is chosen, and the DM can choose it again. If only the opened Project had
  it, that choice adds it to the Library. A new upload replaces it, and Back to default deletes it.
- **A default stays a default.** Until then a default put back was stored as no choice, so an older Project's copy filled the gap. Now the
  Library remembers it as `{ "default": true }`, for a damage type and for a Spell put back to From damage type, and it wins like any
  other choice. Only a Library without an entry, which never had a choice, takes the Project's.

## Considered options

- The DM drawing every built-in icon: rejected for the default set, which must work out of the box; uploads cover a
  table's own art.
- Emoji or Unicode symbols: rejected, they look different on Windows and Linux and many conditions have no fitting one.
- A Project's icon replacing the Library's on open: rejected, an old Project should not silently change the DM's
  current art.
