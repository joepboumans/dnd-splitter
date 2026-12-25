# Effect Markers reach the Player Screen live, without Send

_Amended for [#285](https://github.com/joepboumans/dnd-splitter/issues/285): while a new Effect Marker is aimed or
dragged out, both screens draw its placer: its shape, size and place in one magic blue, a solid line around drifting
mist, without its own colour or Marker Texture. With Animations off the mist stands still. (ADR-0037: the blue is now the Theme's colour for the placer.)
The click or release takes the placer away at once and the real marker grows in, so placing it looks different from
aiming it. An Effect Marker already placed keeps its look while it is moved, resized or turned._

Effect Markers are used mid-combat to show a spell's area while players decide where it lands, so waiting for Send got in the way. Every Effect Marker change now reaches the Player Screen as it happens. That covers placing, dragging, resizing, rotating, restyling, hiding and deleting. Players see a drag while the DM is still dragging, so they can guide the placement. Everything else still follows ADR-0006.

## Consequences

- Effect Markers never count as Unsent Changes, and Revert leaves them as they are; Undo and Redo of an Effect Marker change also reach players at once.
- New Effect Markers are visible to players straight away; hiding one from players is the way to prepare it out of sight.
- The Player Screen still draws Effect Markers on top of Fog, so a marker inside a hidden Area shows players that something is there, unless the DM hides the marker.
- While the Player Screen is black, because nothing has been Sent yet or a Project was just opened, Effect Markers appear only once there is a Map to show them on.
- The Project no longer keeps a separately Sent copy of Effect Markers; a saved Project's current Effect Markers are what players see when it is opened.
