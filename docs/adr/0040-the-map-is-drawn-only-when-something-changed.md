# The Map is drawn only when something changed

_Decided in [#495](https://github.com/joepboumans/dnd-splitter/issues/495), from the measurements in
[load-times.md](../research/load-times.md)._

Both windows drew every pixel of the Map again as often as the monitor could show it, also with nothing moving. A
computer with its own graphics card hides that, but on a laptop with integrated graphics and two 2560×1440 screens the
Map stuttered whenever the DM panned or dragged. So a window now draws its Map only when something on it changed, and
what stands still under the Effect Markers is drawn once and shown as one picture while only a marker moves. Where a Token
moves or a Concentration ring turns, only the part of that picture round it is drawn again
([#502](https://github.com/joepboumans/dnd-splitter/issues/502)).

## Decisions

- **What drifts by itself**, the mist of the Fog and the Marker Textures, is drawn 30 times a second while nothing else
  changes, and with every frame when something does. It moves too slowly to show the difference.
- **Edge smoothing stays on while panning.** Without it a large Map pans at 60 frames a second on that laptop, but the lines of
  the Grid, Areas, Paths and Effect Markers are jagged until the DM stops. Tokens are no reason for it any more: their shapes smooth their own
  edges ([#502](https://github.com/joepboumans/dnd-splitter/issues/502)).
- **The Map's image has smaller copies of itself** for when it is zoomed out. It draws faster and shimmers less in motion, for a third
  more graphics memory and a slightly softer Map at some zoom levels.

## Consequences

- A change must be noticed, or the old picture stays on the screen until something else changes. Pixi knows what is added,
  removed, moved or redrawn. It does not know what changes inside a texture or in the settings of a shader: whoever adds
  such a thing has to report it. A test counts how often each window draws, and compares its picture before and after.
- Asking Pixi what changed uses parts of it that are not in its documentation, so an update of Pixi can break it. Look
  there first when a picture goes stale.
- While panning, the picture under the markers changes with each frame, so reusing it gains nothing there.
- The part round a Token is drawn with everything that is there, in the same order, and the rest is cut off. So what is drawn in
  that picture must not first go through a texture or a filter as part of the same draw: that would be cut off as well.
- Each such part goes through the whole scene once: far fewer pixels, but more draw calls. That helps a slow graphics chip and costs a
  fast one a little. So parts close together are drawn as one, there are never more than four, and with more than half the window to
  draw again, or more than 40 places where something changed, all of it is.
