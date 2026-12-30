# The Map fills the window and everything floats on it

_Amends ADR-0015 (the Detail window), ADR-0024 (what a turn change shows), ADR-0031 (the Library drawer) and ADR-0033
(the Tool Rail, the right panel, the Turn box's and Undo's places). Until it is built, in v1.5, those describe the app.
Decided in the wayfinder map
[Wayfinder: Tabletop Forge, a new look and floating layout](https://github.com/joepboumans/dnd-splitter/issues/347), by
prototypes on branches `prototype/floating-layout`, `prototype/floating-windows`, `prototype/combat-fit` and
`prototype/note-window`._

The Map had one column between the Tool Rail, the Combat Tracker, the Detail window and a right panel, and everything the
DM opened made it narrower. At 1280×800 in Combat it kept so little that the Turn box alone covered about 60% of it. The
Map now fills the whole window. Everything else floats on it, and folds before it takes more room.

## Decisions

- **Three fixed places** instead of the Tool Rail and the right panel: the **Combat column** on the left, the **Hotbar**
  of tools with Undo and Redo at the bottom centre, and the **Dock** at the top right. The options of the tool in hand
  sit right above the Hotbar; the lists of Areas and Effect Markers open under the Dock, from "On this Map". Decided in
  [Where does everything go in the floating layout?](https://github.com/joepboumans/dnd-splitter/issues/354).
- **The Turn box and the Details share one place**, as two tabs under the Combat Tracker. The Detail window beside it
  goes. Traits, Legendary and Lair fold to bars, and with the tracker closed during Combat a small bar keeps Next turn.
  Decided in [Does the floating layout fit at 1280×800 during Combat?](https://github.com/joepboumans/dnd-splitter/issues/356).
- **One Vault instead of two drawers**: a narrow window that finds and places everything, and Item windows that show it.
  The next item opened replaces the Reading window, unless the DM chose **Keep open**. Decided in
  [How do the Vault, Notes, Stat Block and Settings windows float?](https://github.com/joepboumans/dnd-splitter/issues/355).
- **Settings is a pop-up under the Dock** with a page for each thing the DM sets once: the Table View first, then the
  Appearance, which leaves the File dialog (ADR-0033). It dims nothing, so the DM sees the Map change, and a click outside
  only closes it. File is one too, and one is open at a time. Decided in the same ticket.
- **Panels never move the Map.** Opening, closing, dragging or resizing one leaves the Map where it is. Fitting the Map
  or jumping to a Token uses the free area between the Combat column, the Dock and the Hotbar.
- **The Combat column's right edge** can be dragged from 280 px until just before the Hotbar
  ([#392](https://github.com/joepboumans/dnd-splitter/issues/392)).
- **The window arrangement is saved in the Project file**, so a Project prepared on one computer opens the same on
  another. It is not a Project change: no Undo, no Unsent Change, and players never see it. Panel widths and the Theme
  stay per computer, as they suit a screen and not a Project.
  Built in [#401](https://github.com/joepboumans/dnd-splitter/issues/401): places are in pixels of the DM View where the DM
  left them, and a smaller one only shows them moved and shrunk into view. Notes are found by path, Library items by id and
  then by kind and name, as ids can differ between computers. Windows whose Notes folder or Library can't be read stay in the
  file, unseen, until it can.

## Considered options

- Everything docked, as before: tidy, but each open panel costs the Map width, and it jumps with every one of them.
- The design as drawn, with one window on the right: opening the Library hid whose turn it was.
- The Turn box on the right, beside the Library: it had to fold whenever the Library opened.
- During Combat, a narrow rail of portraits, or tabs instead of the turn order: both freed more of the Map but hid the
  saves the DM looks up all the time.
- Item windows remembered per computer: a shared Project file would carry no names of Notes, but Notes laid out at home
  would not be there on the laptop at the table.

## Consequences

- No fixed panel covers another at 1280×800. Where they would, what is open under the Dock and the Combat column are narrower
  than the DM made them, for as long as the other is there. So docked Notes can be narrower than half the window: at
  1280×800 in Combat, with a tool in hand, 602 px instead of 632 beside the Combat column at its first width. The width the DM chose is kept and comes back.
  (Amended by [#399](https://github.com/joepboumans/dnd-splitter/issues/399): the Notes moved into the Vault, so of the two drawers only the Library is still docked.)
  (Amended by [#398](https://github.com/joepboumans/dnd-splitter/issues/398): the Library drawer went too. The Vault makes, imports and exports; an editor opens in an Item window. Only the lists of the open Map open under the Dock, and the drawer's saved width is dropped.)
- Without a Map there is nothing to Send or zoom, so the Send box is a pill without the Table Zoom and Show Table View.
- A panel can open over a Token the DM is looking at, until they pan.
- A Project file holds the names of the Notes and Library items that were open. Whoever gets the file can read them.
- The Project file's format goes up, so older versions of the app cannot open Projects saved by this one.
