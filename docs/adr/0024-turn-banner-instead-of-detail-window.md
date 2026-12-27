# The turn change shows a Turn banner instead of opening the Detail window

_Amends ADR-0015 ("Detail window": Next and Previous no longer select the new active Combatant). Decided by prototype
in [#144](https://github.com/joepboumans/dnd-splitter/issues/144); built in
[#135](https://github.com/joepboumans/dnd-splitter/issues/135)._

_Amended by ADR-0033: the Turn banner is now the Turn box, floating in the Map's top-right corner with its sections
stacked, one line each; it no longer sits in the layout flow above the Map._

_Amended by ADR-0038, from v1.5: the Turn box moves under the Combat Tracker, with a tab beside it for the selected
Token or Combatant. A turn change still doesn't change the selection._

_Amended by [#277](https://github.com/joepboumans/dnd-splitter/issues/277): on the turn of a PC with a Character Sheet, the
Turn box also shows that PC's Combat options, so it no longer shows only Legendary and Lair then._

_Amended by [#390](https://github.com/joepboumans/dnd-splitter/issues/390): Traits, Legendary and Lair fold to bars, folded until the DM or the turn opens them. By
[#392](https://github.com/joepboumans/dnd-splitter/issues/392): the Round left the Turn box; it is in the Combat Tracker's header._

On every Next and Previous the DM Screen selected the new active Combatant and opened its Detail window, as ADR-0014
and ADR-0015 decided. The window is large and covered the Map just as a monster acted, and for a PC it opened with
nothing useful in it. What the DM needs on a turn is the active Combatant's options, plus every legendary and lair
action, near the Combat Tracker and the Map, without the Map being covered.

## Decisions

- **Following the turn** (replaces ADR-0015's last sentence on the Detail window): Next and Previous no longer change
  the selection, so the Detail window doesn't open on a turn change, for monsters and PCs alike. Whatever the DM had
  selected stays selected. The Detail window still opens when the DM clicks a row or a Token.
- **Turn banner**: always open during Combat, at the top of the Map's column, between the Combat Tracker and the right
  panel, above the Map and the docked Detail window. It is in the layout flow: it pushes the Map down and never covers
  it. A floating Detail window floats over the Map's left edge below it.
- **Who column** (left, and the banner's height): Round and the active Combatant's name; for a monster its AC, HP
  readout, the HP box, speed and reaction tick; for a PC "PC's turn" and its reaction tick; for the Lair "Lair's turn".
  Then its Condition chips, and the other Combatants' Conditions that end on this turn, highlighted with the active
  Combatant's own that end on it.
- **Sections** after Who, side by side: **Actions** (with Bonus actions and Reactions under sub-headings) and
  **Traits** of the active monster; **Legendary**: every living Combatant with legendary actions, with its pips, on
  every turn, dimmed on its own turn; **Lair**: its Used this round tick and lair actions per Stat Block (headed by name
  when there is more than one source), on every turn. An empty section is left out, so a PC's or the Lair's turn shows
  only Legendary and Lair.
- **Flowing, never taller**: each section fills as many one-line rows as fit in the Who column's height, then
  continues in a new column to its right; the banner scrolls sideways when the sections don't fit.
- **One line per feature**: the Stat Block's Place buttons for an area (cast from that feature's own Token, or the Lair
  group's), the name, then a one-liner: to-hit, reach or range, damage and save DC, else the start of the text. A
  click on a line opens its full text in a pop-over over the Map; a click on it, or a turn change, closes it. A pop-over
  never changes the banner's height.
- **Live**, like the Combat Tracker (ADR-0013): HP, pips, ticks and Conditions follow the model as it changes.

## Considered options

Tried in the prototype rounds of #144 and dropped:

- A turn card overlapping the Combat Tracker: it hid the turn order the DM had just moved.
- The active row expanding in place: liked, but it moves the list under the pointer.
- A banner across the Map with the Actions in a menu far from it: too much mouse travel.
- Headers at the top of the Combat Tracker, with a list or tabs, and top-bar tabs with a drop-down: too cramped, and a
  click away from the actions.
- A full-width banner under the top bar: too big.
- Sections growing downwards: legendary actions made the banner too tall, covering the Map's top.
- Keeping today's behaviour (the Detail window opens): covered the Map and was empty for PCs.
