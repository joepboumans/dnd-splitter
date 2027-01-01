# The Player Screen changes only on Send

_ADR-0008 takes Effect Markers out of this rule._

_Amended by [#346](https://github.com/joepboumans/dnd-splitter/issues/346): Pings and the Ruler are live too, and never saved._

_Amended by ADR-0037: the Theme is live too: it colours the Map on both screens at once, and is never part of the Project._

_Amended by [#509](https://github.com/joepboumans/dnd-splitter/issues/509): the Table View window never shows an empty picture before the
Map, and while nothing was Sent the DM can show it and Send in one press._

The Player Screen shows the state the DM last Sent, not the live DM Screen. Edits such as reveals, Player Viewport moves and the grid overlay stay Unsent Changes until the DM presses Send. The DM can prep, rehearse and fix mistakes without the table seeing them. The Project saves the last Send together with the Unsent Changes, so a restart restores exactly what players had seen.

## Consequences

- The Player Screen is Hidden at startup and black until the first Send; opening another Project or importing a Map blacks it out again until the next Send.
- Once something was Sent, players only ever see a finished picture (#509). The window appears when its Map is drawn, the old window stays
  until the new one is drawn when it goes from Windowed to Fullscreen or back, and the old Map stays until a newly Sent one is ready. The window
  loads the open Map's image before the Send so that this takes no time; it does not show it, so the rule above holds.
- While nothing was Sent and the window is Hidden, the Send box offers **Show and Send**. It is one press that says what it does, and not a Show that
  Sends by itself: a Map without Areas is fully visible to players. Black stays for a window shown from Settings before the first Send and
  for opening another Project: hiding the window instead would show the DM's desktop on the table.
- Settings that describe the physical Player Display (diagonal, resolution) are not Unsent Changes; they apply at once.
- Send never moves the Player Viewport. Centring the Player Viewport on the DM's view is a separate action, and it is an Unsent Change too.
