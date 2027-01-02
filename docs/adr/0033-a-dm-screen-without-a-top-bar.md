# The DM Screen has no top bar: its controls move to the Tool Rail and onto the Map

_Amends ADR-0015 (the Combat Tracker's header) and ADR-0024 (where the Turn banner sits, and its name: it is now the
Turn box). Decided in the wayfinder map
[Wayfinder: a DM Screen without the Top bar](https://github.com/joepboumans/dnd-splitter/issues/209), by prototypes on
branches `prototype/send-placement`, `prototype/turn-banner-box`, `prototype/tracker-header` and
`prototype/rail-height`._

_Amended by [#345](https://github.com/joepboumans/dnd-splitter/issues/345): the rail holds only the tools the DM uses
during play. Map Pieces and Calibrate moved to the ▾ menu on each Map's tab, and the bottom group follows the Effect
Markers button._

_Amended by [#518](https://github.com/joepboumans/dnd-splitter/issues/518): while nothing was Sent yet the Send box offers Show and Send
instead of Show Table View._

_Amended by ADR-0038, from v1.5: the Map fills the window. The Tool Rail becomes the Hotbar and the Dock, the right
panel goes, the Turn box moves under the Combat Tracker, and Undo and Redo leave the Send box._

_Amended by [#439](https://github.com/joepboumans/dnd-splitter/issues/439): outside Combat the Combat Tracker's header has
one more icon, Rest all PCs, when a PC has a Character Sheet. It is still one row at 280 px._

_Amended by [#390](https://github.com/joepboumans/dnd-splitter/issues/390): the Turn box's sections are no longer all in view: Traits, Legendary and
Lair fold to bars, folded until the DM or the turn opens them._

The top bar held a handful of icons on the right and Send, and was otherwise empty, yet it pushed the Map down by a full
row; during Combat the Turn banner pushed it down by about another 100 px, and the Combat Tracker's header wrapped onto
four rows. The Map is what the DM looks at, so the DM Screen gives it back its height: the top bar goes, the Map tabs row
becomes the window's top row, unchanged, and nothing that used to sit above the Map is in the layout flow any more.

## Decisions

- **The Tool Rail's bottom group**: the Combat Tracker toggle (T, replacing the top bar's Start combat), Library,
  Player Screen and File join Help at the bottom of the rail. Decided in
  [Where do the Top bar's controls go, apart from Send?](https://github.com/joepboumans/dnd-splitter/issues/210).
- **The rail fits at 1280×800 with full-size buttons**: Sphere, Cone, Line and Cube fold into one rail button that shows
  the active shape and opens a menu of the four (M still cycles them), and Appearance becomes a button in the File
  dialog. Decided in [How does the Tool Rail fit at 800 px tall?](https://github.com/joepboumans/dnd-splitter/issues/217).
- **The window title** carries the Project's name and its save status ("Forest ruins — All changes saved"); a save
  error shows as a toast and a warning dot on the rail's File button.
- **The Send box**, in the Map's bottom-right corner: the Unsent Changes count and what they are, Undo, Redo, Revert and
  Send, and the Player Zoom warning. While the Player Screen is hidden it says so and offers Show Player Screen in Send's
  place, so why Send can't be used is on screen, not in a tooltip. When players see everything it shrinks to a pill.
  Decided in [Where do Send, Revert, Undo and Redo live without the Top bar?](https://github.com/joepboumans/dnd-splitter/issues/212).
- **The Turn box** (ADR-0024's Turn banner), in the Map's top-right corner, above the Send box: always open during
  Combat, the active Combatant at its top, then every section stacked, one line each, scrolling inside when long. It
  floats over the Map, reversing ADR-0024's "in the layout flow, never covers it": a 280 px column costs less than a
  band across the whole width. It sits on the right, away from the Combat Tracker's rows. Decided in
  [What does a compact Turn banner floating on the Map look like?](https://github.com/joepboumans/dnd-splitter/issues/213).
- **The Combat Tracker's header** (amends ADR-0015's list): one row, the Round, then icons for Add PC, Lair actions,
  Group (G), End combat and ✕. Previous and a wide **Next turn** bar move to the tracker's foot. Swap side for the Turn
  Order Strip leaves the header: the Player Screen settings already set the strip's edge, during setup. Decided in
  [How does the Combat Tracker header fit in one row?](https://github.com/joepboumans/dnd-splitter/issues/214).
- **One right panel** (amends ADR-0015's "over the right panel while open"): the Library drawer opens in the right
  panel's place instead of floating over it, so the Map narrows and the Turn box and Send box move left with its edge.
  Floating, the drawer was wider than the panel and the Turn box covered its Place buttons.
- **Nothing on the Map overlaps**: the Map box stays bottom centre, and docks as a strip under the Map when the column is
  too narrow for it beside the Send box.

## Considered options

- Send at the right end of the Map tabs row: it wrapped under the tab when the Map's column is narrow (about 440 px at
  1280×800 with the tracker open), giving back the height it saved.
- Send in a "Players" section on the right panel: hidden whenever the Library drawer covers the panel.
- Send in the Tool Rail as an icon with a count: it can't say why Send is blocked, and the rail was already too tall.
- The Turn box as a card with a tab per section, or as a one-line pill that opens: smaller, but the DM wants the turn's
  options in view without a click.
- The tracker header as a turn row with everything else behind ⋯, or as icons with Previous and Next in it: the first
  hides actions, the second overflows at the tracker's narrowest 280 px.
- The rail with 30 px buttons, or with Library, Player Screen, File and Appearance behind one menu: smaller targets, or
  everyday buttons a click further away.

## Consequences

- At 1280×800 with the Combat Tracker and right panel open, the Turn box covers about 60% of the Map's column for the
  whole Combat; the DM accepted this.
- Dialogs must sit above every box floating on the Map, the Send box and Turn box included.
