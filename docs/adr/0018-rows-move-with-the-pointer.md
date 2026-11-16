# A dragged row moves with the pointer and the list reorders as it goes

_Amends ADR-0016 (drag to reorder) and ADR-0015 (a member dragged out of its Group goes right after it)._

Dragging a row by its Grip used the browser's own drag and drop: a see-through copy followed the pointer and the list
changed only on drop, so the DM could not see where a row would land, or whether it would join a Group, until it was too
late. Now the row itself lifts and follows the pointer up and down, and the other rows slide aside to open a gap where it
will land. What the DM sees during the drag is what the drop does. We handle the pointer ourselves rather than add a
drag library, since the lists are short.

## Decisions

- **Same everywhere**: on the Start combat screen and in the Combat Tracker during Combat. Only a Grip starts a drag.
- **Players see only the drop**: the Turn Order Strip changes when the row is dropped, never during the drag.
- **Groups by where the gap is**: a monster whose gap is inside a Group (just under its header or between two members)
  joins it when dropped, and the Group's outline stretches around the gap to show it. A gap just above the header or
  just below the last member is outside the Group. PCs, the Lair and a dragged Group never get a gap inside a Group: it
  skips over Groups.
- **The end of a Group** (added while building #112): just under the last member there are two gaps, one inside the
  Group (the upper half) and one outside it (the lower half). Without the inside one a monster could never be added as
  the last member, and a last member's own place would read as leaving.
- **Leaving a Group**: a member dragged to a gap outside its Group leaves it and lands exactly there. This replaces "a
  member dragged out goes right after its Group".
- **Dragging a whole Group**: a Group header has its own Grip. While dragged, the Group shrinks to its header with
  "+N members" and opens again on drop. Members keep their order and the shared initiative. Groups are never merged by
  dragging; selecting rows and Group (G) does that.
- **Numbers and turns**: a drag never changes an initiative. The active turn stays with its Combatant (or Group) wherever
  it is dragged. A Combatant that already acted this Round, dragged below the active one, acts again this Round; there
  is no tracking of who has gone.
- **Cancel**: Escape, or letting go outside the list, slides everything back. Nothing changes and there is nothing to
  undo.
- **Long lists**: near the top or bottom edge of the list it scrolls by itself, faster closer to the edge.

## Considered options

- Keep the browser's drag image and reorder the list under it: rejected, the copy and the live gap fight each other and
  the copy can't show a Group shrinking.
- Join a Group by dropping on its header or a member, as before: rejected, with a moving gap there is nothing to drop
  "on"; the gap's position is visible before letting go.
- Move the strip live with the drag: rejected, a cancelled or wavering drag would make the players' strip flicker.
- Drag a Group as its full block: rejected, a Group of eight covers most of the list and hides where it will land.
- Track who has acted and skip them if dragged below the active turn: rejected, dragging there is deliberate, like a
  readied or delayed action.
