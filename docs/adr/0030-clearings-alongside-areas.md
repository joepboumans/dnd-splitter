# Clearings alongside Areas

_Amends ADR-0002 (predefined Areas, not painted fog). Decided in [#179](https://github.com/joepboumans/dnd-splitter/issues/179),
for [#176](https://github.com/joepboumans/dnd-splitter/issues/176)._

ADR-0002 ruled out brushing Fog on and off: revealing a prepared Area takes one click. On Maps with lots of cover
(rubble, trees, pillars) the prep is the problem instead: drawing an Area around every gap takes too long. The DM can
now also clear Fog by hand, making **Clearings**, without setting up any Area.

## Decisions

- **Clearings beside Areas, never Areas**: a Clearing has no name and no Reveal State and never turns into an Area.
  Areas stay the way to prepare rooms that are revealed in one click.
- **Players see revealed Areas plus Clearings**, a plain union. Hiding an Area does not fog a Clearing inside it.
  Brushing Fog back removes only Clearings; it never fogs part of a revealed Area, so an Area still cannot be partly
  revealed (ADR-0002 stands for Areas).
- **Per Map** (ADR-0029), and **wait for Send** like Reveal State (ADR-0006): they are Unsent Changes, and Revert
  restores them.
- **Tokens**: a Token is seen when any part of it overlaps a revealed Area or a Clearing (extends ADR-0016).
- **Soft Edge** like Areas. (ADR-0035: now the **Fog Edge**, still the same for both.)
- **Tools**: one Fog tool (key F) with two modes, switched by pressing F again: **Fog rectangle** (default, snaps to
  the Grid) and **Fog brush** (round, always Off-Grid). Drag clears; Shift+drag fogs back; Fog everything removes all
  Clearings on the open Map. Decided by prototype in [#180](https://github.com/joepboumans/dnd-splitter/issues/180).
- **Stored as strokes**: each Map keeps an ordered list of clear and fog-back strokes (brush paths, rectangles,
  circles) in Map coordinates, replayed to draw the Fog.

## Considered options

- A painted mask image per Map: simple to erase, but tied to one resolution, blurry when zoomed in, and it grows the
  Project file. Rejected for strokes.
- A per-Map "no Fog" switch: loses revealing as the party explores. Not chosen.
- Quick tools that make unnamed Areas: still Areas to manage and toggle. Not chosen.
- Hiding an Area also wipes the Clearings inside it: less predictable than a plain union.
- Vision from Tokens with walls: needs wall data the Maps do not have.
