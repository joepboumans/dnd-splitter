# The Player Screen changes only on Send

_Effect Markers were taken out of this rule by ADR-0008._

The Player Screen shows the state the DM last Sent, not the live DM Screen. Edits (reveals, Player Viewport moves, the grid overlay) stay Unsent Changes until the DM presses Send, so the DM can prep, rehearse and fix mistakes without the table seeing them. The Project saves the last Send together with the Unsent Changes, so a restart restores exactly what players had seen.

## Consequences

- The Player Screen is Hidden at startup and black until the first Send; opening another Project or importing a Map blacks it out again until the next Send.
- Settings that describe the physical Player Display (diagonal, resolution) are not Unsent Changes; they apply at once.
- Send never moves the Player Viewport. Centring the Player Viewport on the DM's view is its own action, which is itself an Unsent Change.
