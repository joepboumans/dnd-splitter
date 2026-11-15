# A Map is built from Map Pieces on one Grid

_Amends ADR-0005 (the Project file holds every Map Piece's image) and ADR-0006 (Map Pieces change only on Send)._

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
