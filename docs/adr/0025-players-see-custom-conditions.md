# Players see Custom Conditions

_Amends ADR-0013 ("Conditions": players see only the 5e conditions, never free-text tags). Decided in
[#157](https://github.com/joepboumans/dnd-splitter/issues/157), built in [#161](https://github.com/joepboumans/dnd-splitter/issues/161)._

A DM's table has effects the 15 5e conditions do not name, such as Hexed, Blessed or Marked. Until now the DM could only
type them as free-text tags, which players never see and which are retyped in every Combat. A **Custom Condition** is a
third kind of Condition: the DM names it once, it is offered again in every Project, and players see it.

## Decisions

- **Three kinds**: a Condition is a 5e condition, a Custom Condition (`{ kind: 'custom', name, description? }`) or a
  Tag. Durations work the same for all three. Tags stay as they were: free text, DM-only and never saved for reuse.
- **Players see Custom Conditions**: the Player Screen model's `combatConditions`, and each Turn Order Strip card's
  `conditions`, hold every 5e and Custom Condition, never a Tag. The same Combatants qualify as before (PCs, and
  Combatants whose Token players can see), and it is live, as in ADR-0013. Players see the name only; the description
  is for the DM.
- **The app-wide list lives in the Library**, like Custom Spells (ADR-0022): a `customConditions` list in
  `library.json`, each `{ name, description? }`, names unique ignoring case. It is edited only from the Conditions
  editor: a new name typed there goes on the Combatant and into the list with no separate Save step, a suggestion's
  description can be edited, and its × takes it off the list. Chips already placed stay.
- **The Project carries its own copy** (format 16): the name and description of every Custom Condition its Combatants
  use, so a Project never depends on the Library (ADR-0005). It holds only those on a Combatant now: one taken off,
  or a Combat that ended, drops out. Each chip keeps the description it was added with.
- **Merge on open**: opening a Project adds its Custom Conditions whose names the Library lacks, without asking. A name
  already in the Library with another description keeps the Library's text; the Project's chips keep the Project's
  copy.
- **How the Strip draws one** (icons since ADR-0032): a Custom Condition has no icon, so for now it is a small text chip with its name next to
  the 5e icons. Its final look is decided in [#145](https://github.com/joepboumans/dnd-splitter/issues/145): a line
  marked ✦ in italics (ADR-0027), since replaced by its Condition Icon in a plain line (ADR-0032).

## Considered options

- Making Tags player-visible with a switch: rejected, a Tag is the DM's private note, and one switch per Tag is easy to
  get wrong at the table.
- Keeping Custom Conditions only in each Project: rejected, the same Hexed comes back in every session, and the Library
  is already the shared place for the DM's own content.
- Asking on open which of a Project's Custom Conditions to add to the Library: rejected, adding a name is harmless and
  the × removes it, so a question would only slow opening.
- Letting the Project's description replace the Library's on open: rejected, the Library is the DM's current wording,
  and an old Project should not change it silently.
