# Player Zoom overrides Table Scale for showing off the Map

_Amends ADR 0003._

Table Scale is right during combat, when minis stand on the Grid, but it shows only a small part of the Map when the DM wants an overview or a scenic reveal. The DM can now set a Player Zoom. Table Scale stays the default and the combat mode, and one key press undoes the zoom.

- The zoom is continuous. The DM sets it with the mouse wheel over the Player Viewport while using the Player Viewport tool, or with a slider in that tool's options. It snaps to notches at 2×, 1×, ½×, ⅓×, ¼×, ⅙× and ⅛× of Table Scale, and Shift turns snapping off. `+` and `-` step between notches and `0` goes back to Table Scale.
- Fit Map sets the zoom that shows the whole Map at the current rotation, centred. The zoom goes down to ⅛×, or further if Fit Map needs it, and up to 2×.
- Zooming keeps the Player Viewport's centre in place. The Player Viewport snaps to whole Squares only at Table Scale, and snaps back when the zoom returns to 1×.
- The DM Screen warns in amber, on the Player Viewport and next to Send, whenever players see or are about to see something other than Table Scale.

## Consequences

- A zoom change is part of the Player Viewport Unsent Change. It goes out on Send (ADR 0006) and Revert puts it back. Like moving the Player Viewport, it is not an undo step.
- The Project saves the zoom with the Player Viewport, both Sent and unsent, so reopening restores what players had seen. Importing a Map starts at Table Scale. Projects from before Player Zoom open at Table Scale.
- On Send, the Player Screen animates the zoom along with position and rotation, at an even rate on a log scale.
- The app draws Fog, Effect Markers and the grid overlay in Map space, so they scale with the Map. The grid overlay keeps the DM's settings at any zoom.
