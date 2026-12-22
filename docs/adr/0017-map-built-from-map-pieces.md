# A Map is built from Map Pieces on one Grid

_Amends ADR-0005 (the Project file holds every Map Piece's image) and ADR-0006 (Map Pieces change only on Send)._

_Amended by [#345](https://github.com/joepboumans/dnd-splitter/issues/345): Map Pieces and Calibrate are setup, so they
are off the Tool Rail and have no key; both open from the ▾ menu on a Map's tab. A right-click turns a Map Piece, not R._

A battlemap often comes as several exports, such as a town and a building interior, or two halves of a dungeon made
at different grid sizes. A Map is now made of one or more Map Pieces. Each Map Piece keeps its own Calibration, read
from its `.dd2vtt` or set by the DM, and the app scales it so its Squares match the one shared Grid. The DM places a
Map Piece in whole Squares and turns it in steps of 90°. We chose this over free placement and scaling by eye, because
Table Scale and the Grid stay exact and lining up two exports is one drag.

## Considered options

- Free placement and scaling by eye, with no Calibration per Map Piece. Flexible, but Squares drift apart and Table
  Scale is no longer one inch per Square on every part of the Map.
- Off-Grid placement with Shift, as for Shape corners. Left out for now; it can be added later without changing the
  model.
- Several separate Maps in one Project, switched one at a time. A different feature, tracked in #118.

## Consequences

- The Map edge is the bounding rectangle of its Map Pieces. Gaps that no Map Piece covers show the Backdrop with the
  Grid over it, and Fog covers hidden Areas there as anywhere else.
- The default Backdrop colour is the average of the outermost Squares of all Map Pieces, worked out again when a Map
  Piece is added. A colour the DM picked is kept.
- Map Pieces may overlap. The newest is drawn on top, and Bring to front and Send to back change the order.
- Adding, moving, turning, reordering and removing a Map Piece are Unsent Changes and can be undone. They are allowed
  at any time, so the DM can extend the Map mid-session and hide the new part under an Area before Send.
- Areas, Tokens and Effect Markers stay where they are on the Grid when a Map Piece moves or is removed. Only the image
  moves.
- Import Map still starts over with a single Map Piece and blacks out the Player Screen. Add Map Piece takes an image
  or a `.dd2vtt` and places it just right of the Map, top-aligned, for the DM to drag into place.
- The `.dndsplit` file stores every Map Piece's image. A Project saved before this change opens as a Map with one Map
  Piece.

## Choices made while building it

- Map pixels stay the Grid's space: Areas, Tokens and Effect Markers are stored in it as before, and the first Map Piece
  of an older Project lies on it pixel for pixel. Each Map Piece keeps its Calibration in its own image's pixels plus a
  whole-Square position (where its Calibration offset lands), a turn and its place in the drawing order; it is drawn
  scaled by the Grid's pixels per Square over its own.
- Calibrate acts on the selected Map Piece, else the one under the first clicked corner, else the only one. On a Map of
  one Map Piece the Grid is fitted to it, exactly as before; with several, the Grid stays and the piece is scaled to
  it, keeping its middle in place as near as whole Squares allow, so nothing else on the Map moves.
- An added image (not a `.dd2vtt`) starts with the Grid's pixels per Square, which fits a second export made with the
  same settings; otherwise the DM calibrates it.
- Turning a Map Piece keeps its middle in place, to whole Squares.
- Map Pieces added, moved, turned, reordered or removed count as one Unsent Change; a Map Piece's Calibration counts as
  calibration. A Map keeps at least one Map Piece.
- The DM works on Map Pieces with the Map Pieces tool: click to select, drag to move, right-click to turn 90° clockwise
  (during a drag too, one undo step with the move), Delete to remove;
  its panel has Add Map Piece, Bring to front and Send to back. Add Map Piece is also in the File dialog.
- Gaps inside the Map edge are filled with the Backdrop colour under the Map Pieces, so the Grid and Fog draw over them
  as over any part of the Map.
