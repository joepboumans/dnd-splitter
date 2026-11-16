# The Library is filtered by creature type, CR, size and Source, read from the fields it already has

_Builds on ADR-0011 (own Library Schema), ADR-0021 (`source` on Stat Blocks) and ADR-0020 (identical entries are
skipped on import)._

The Library drawer only had a name search. With a Library of over a thousand imported creatures that is not enough to
find "an undead around CR 3 from Tome of Beasts". The drawer now filters by creature type, CR, size and Source. No new
schema field is needed: each filter is read from text the Stat Block already holds, so every existing Library works as
it is.

## Decisions

- **Filters**: Creature Type, CR range, size and Source. Several picks within one filter mean OR (undead or fiend);
  filters combine with AND, and with the name search.
- **Search**: the search box matches the name and the `type` line, so subtypes like "goblinoid" or "demon" are found
  without a filter of their own.
- **Creature Type**: the first of the 14 5e types (aberration, beast, celestial, construct, dragon, elemental, fey,
  fiend, giant, humanoid, monstrosity, ooze, plant, undead) that appears as a word, singular or plural, in the `type`
  line before its first comma. "swarm of Tiny beasts" is a beast, "dwarf humanoid" a humanoid. A Stat Block with no
  such word, or no `type`, is "Other".
- **CR**: read from the start of `challenge` (`0`, `1/8`, `1/4`, `1/2`, `1` to `30`). The filter is a min and a max
  dropdown, fractions included. A Stat Block whose CR cannot be read is shown only while no range is set.
- **Source**: grouped by the part of `source` before the first " · ", so "SRD 5.1 · CC-BY-4.0, via Open5e" is "SRD 5.1".
  Imports write the book first and any detail after " · ", such as "MM · p. 42" from 5etools. Different spellings of
  the same book ("MM" and "Monster Manual") stay separate entries. A Stat Block without one is "No source".
- **Improved Initiative fills Source**: its import takes `Source` (an empty one stays empty) and its export writes it
  back, like 5etools and Open5e (ADR-0021).
- **Backfilling Source**: an imported entry identical to a Stat Block already in the Library is still skipped
  (ADR-0020), but if that Stat Block has no `source` it takes the incoming one, reported as "Already in the Library,
  source added". An existing `source` is never replaced. Importing an old backup again therefore fills in the Sources of
  creatures imported before `source` existed.
- **Where**: a Filters toggle under the search box opens a small panel; the toggle shows how many filters are on, and a
  Clear link resets them. Above the list a line says "12 of 1194" while anything is filtered.
- **Pickers**: Creature Type and Source are checklists of only the values in the Library, each with a count ("Undead
  63"). Types are A to Z, Sources most used first; "Other" and "No source" come last. Size lists the six sizes in size
  order.
- **Remembered while the app runs**: closing and opening the drawer keeps the filters; restarting the app clears them,
  so a forgotten filter never hides monsters next session.
- **Export**: while choosing Stat Blocks to export, a ticked Stat Block stays ticked when a filter hides it. A "Tick all
  shown" button ticks what the filters show, and the export button counts every ticked Stat Block, hidden ones too.

## Considered options

- A structured creature type field in the schema: rejected, every existing Library and every converter would need it,
  while the type line already says it.
- Preset CR bands or picking exact CRs: rejected for a range, which fits "something around CR 3 to 5".
- Filter syntax in the search box ("undead cr:3"): rejected, hard to discover.
- Always visible dropdowns: rejected, the drawer is narrow and the list needs the room.
- Remembering filters across restarts: rejected, see above.
- Merging book spellings ("MM" and "Monster Manual"): left out; a table of book names can come later if it bothers.
- A separate "fill sources" tool: rejected, filling a missing Source on re-import does the same with nothing new to
  learn.
