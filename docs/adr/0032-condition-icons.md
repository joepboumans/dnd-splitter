# Condition Icons: game-icons.net art, uploads in the Library, carried in the Project

_Amends ADR-0025 ("How the Strip draws one": a Custom Condition has no icon). Decided in
[How should Condition Icons work: built-in set, uploads, layout?](https://github.com/joepboumans/dnd-splitter/issues/188);
the prototype is on branch `prototype/condition-icons`._

Every Condition players see now has a **Condition Icon**, drawn on its Token during Combat. The 15 5e conditions ship
with built-in icons taken from game-icons.net (CC BY 3.0), credited in `THIRD_PARTY_NOTICES.md`. The DM can upload a
PNG, WebP or JPEG as a Custom Condition's icon, or to replace a built-in one. An upload is cropped to a square and shrunk
to 128 px WebP. It is kept app-wide in the Library, and each Project carries a copy of the uploaded icons its Combatants
use, so a Project never depends on the Library (ADR-0005). On open, the Library's image wins where it has one, as
ADR-0025 does for descriptions.

## Considered options

- The DM drawing every built-in icon: rejected for the default set, which must work out of the box; uploads cover a
  table's own art.
- Emoji or Unicode symbols: rejected, they look different on Windows and Linux and many conditions have no fitting one.
- A Project's icon replacing the Library's on open: rejected, an old Project should not silently change the DM's
  current art.
