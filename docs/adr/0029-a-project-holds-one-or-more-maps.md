# A Project holds one or more Maps

_Amends ADR-0005 (one Map image per Project file). Decided in [#151](https://github.com/joepboumans/dnd-splitter/issues/151),
specced in [#118](https://github.com/joepboumans/dnd-splitter/issues/118)._

A session often visits several places: the floors of a dungeon, or the tavern, road and cave of one evening. Keeping
each in its own Project meant reopening files mid-session, losing the Combat and the PCs on every switch. A Project now
holds several named Maps. The DM prepares the **open Map** while players see the **shown Map**, the one last Sent, and
a fight can carry from one Map to the next.

## Decisions

- **Per Map**: name, Map Pieces, Grid and Calibration, Backdrop, Areas and Reveal State, Effect Markers (and those
  ended this Combat), Tokens and their HP, the Player Viewport (position, rotation, Player Zoom) and the Player Screen
  grid overlay, and the Map's last Send.
- **Shared by the Project**: Combat, PCs, lair actions, Recent Spells, Custom Conditions, the Player Display settings,
  the DM Screen grid overlay, and one pool of Stat Block copies and Token Images.
- **Combat belongs to the Project**, because fights cross Maps: the party flees down the stairs and the monsters follow.
  Opening or Sending another Map leaves it as it is, and a monster Combatant stays linked to its Token on whichever Map
  the Token is on. Effect Markers on every Map end with their turns. Token numbers (Goblin 1, Goblin 2) count across the
  Project, since the tracker lists every Map's Tokens together.
- **Open Map vs shown Map**: every Map-level command acts on the open Map. Opening a Map is not an edit: it is never
  undone and never an Unsent Change. Send sends the open Map, which becomes the shown Map with its own Reveal State and
  Player Viewport.
- **Unsent Changes per Map**: each Map is compared with its own last Send. While players see another Map, Send also
  counts one change (switching them). Revert acts on the open Map.
- **Live Effect Markers only from the shown Map** (ADR-0008): markers on other Maps, and drags on them, never reach
  players.
- **One undo history**: each step records the Map it touched; undoing or redoing a step on another Map opens that Map
  first. Steps on the Project's own parts (Combat, PCs, lair actions, renaming or reordering Maps) leave the open Map
  open; an HP change touches its Token's Map.
- **Adding and deleting Maps**: Add Map works like the first import, named after the file, and opens the new Map.
  Importing into a Project that has Maps adds one. The last Map can't be deleted. Deleting the shown Map is allowed;
  players keep seeing it, with the Effect Markers it had then, until the next Send. Its Tokens' Combatants leave the
  Combat at once, which the delete question says ("Delete Cave and its 6 Tokens (2 in Combat) and 3 Areas?").
- **Move to Map**: a Token moves to another Map, to the centre of that Map's Player Viewport snapped to its Grid, so it
  lands where the DM would show it. It keeps its id, so its HP, Conditions, Stat Block and Combatant stay with it. It is
  an Unsent Change on both Maps; undoing it opens the Map it left. The open Map stays open: the Combat Tracker row
  opens the Token's new Map.

## Considered options

- One Combat per Map: rejected, fights cross Maps (the party flees down the stairs and the monsters follow), and a
  Combat per Map would split one fight's turn order, rounds and Conditions in two.
- One file per Map, with the Combat and PCs in a file beside them: rejected, the DM would still open files mid-session,
  and Save, Revert and undo would have to keep several files in step.
- A separate undo history per Map: rejected, an edit can touch two Maps (Move to Map) or none (Combat, PCs), and the
  DM expects Ctrl+Z to undo the last thing they did, whichever Map it was on.

## Consequences

- File format 18 stores the Maps list, the shared parts, each Map's Reveal State, Player Viewport, grid overlay and last
  Send, and the open and shown Map. An older file opens as one Map named after the Project, open and (if it was Sent)
  shown.
- A Map's id is its first image's content id, made unique within the Project, so the screens can tell when another Map
  is shown.
- Every undo step copies every Map's prep state; Project sizes stay small enough for this to be cheap.
