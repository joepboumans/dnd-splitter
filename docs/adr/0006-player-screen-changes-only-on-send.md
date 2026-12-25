# The Player Screen changes only on Send

_ADR-0008 takes Effect Markers out of this rule._

_Amended by [#346](https://github.com/joepboumans/dnd-splitter/issues/346): Pings and the Ruler are live too, and never saved._

_Amended by ADR-0037: the Theme is live too: it colours the Map on both screens at once, and is never part of the Project._

The Player Screen shows the state the DM last Sent, not the live DM Screen. Edits such as reveals, Player Viewport moves and the grid overlay stay Unsent Changes until the DM presses Send. The DM can prep, rehearse and fix mistakes without the table seeing them. The Project saves the last Send together with the Unsent Changes, so a restart restores exactly what players had seen.

## Consequences

- The Player Screen is Hidden at startup and black until the first Send; opening another Project or importing a Map blacks it out again until the next Send.
- Settings that describe the physical Player Display (diagonal, resolution) are not Unsent Changes; they apply at once.
- Send never moves the Player Viewport. Centring the Player Viewport on the DM's view is a separate action, and it is an Unsent Change too.
