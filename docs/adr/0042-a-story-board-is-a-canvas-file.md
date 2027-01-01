# A Story Board is a `.canvas` file in the Notes folder

Nearly all of the DM's work is saved in the Project file (ADR-0005), but a Story Board is a file of its own in the Notes
folder, in the open [JSON Canvas](https://jsoncanvas.org/spec/1.0/) format. Its cards point at Notes and images there, so
it belongs beside them: it is found, renamed, moved and pinned as a Note is, can be used in several Projects, and opens in
Obsidian, which uses the same format. Decided in [#297](https://github.com/joepboumans/dnd-splitter/issues/297).

## Considered options

- In the Project file: Undo and autosave would come with it, but the board would point at files outside the Project, and
  each Project would have its own copy.
- A format of our own in the Notes folder: free to hold whatever we like, but no other app could open it.

## Consequences

- Renaming or moving a Note must also update the Story Boards that show it
  ([#522](https://github.com/joepboumans/dnd-splitter/issues/522)).
- Another app can put things in the file that we don't show. Saving keeps them.
- The format gives a card only a position, not the Frame it is in. A card completely inside a Frame is in it. One that is
  in a Frame and sticks out of it gets an extra key that says so, and that goes with the file.
- What belongs to the DM's screen instead of the board, such as the spot and zoom where the DM left it, is saved with the
  Window arrangement in the Project.
