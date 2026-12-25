# The Start combat screen sorts and adds PCs, and a partly uncovered Token counts as seen

_Amends ADR-0015 (Start combat screen, revealing) and ADR-0010 (when the Player Screen draws a Token)._

_ADR-0026 amends Seen by players: a Token passing through on its Path is drawn, under the Fog, while it travels, though
players do not see it at rest. The rule here still decides everything else._

_ADR-0018 amends Drag to reorder: the row moves with the pointer, and joining a Group depends on where it lands._

In play the Start combat screen got in the way. A PC row appeared only for PCs added beforehand with Add PC, a
drop-down hidden in the Combat Tracker's header, so with none added there was nowhere to type the party's initiative.
Rows stayed in the order the Tokens were placed, and there was no way to put them in the order the DM wanted before
Begin. Separately, a Token counted as seen by players only when its centre was under a revealed Area, so a monster
standing half in a revealed doorway was drawn for nobody and had no card on the Turn Order Strip.

## Decisions

### Start combat screen

- **Add PC on the screen**: an Add PC box sits at the bottom of the list. A PC added there is ticked to take part and
  its initiative box gets focus. PCs stay in the Project, so the party is typed once per campaign. The screen only
  adds PCs; renaming and deleting stay in the detail window.
- **Sorted by initiative**: highest first, with the existing tie rule (initiative modifier, PCs win ties with
  monsters). A Group sorts as one block. A row moves to its place when the DM leaves its box (Tab, Enter or a click
  elsewhere), not on every keystroke. Only the edited row moves; every other row keeps its place, so an order the DM
  dragged is not undone.
- **Lair as a row**: the Lair is a row in the sorted list at initiative 20 instead of a checkbox under it. It loses
  ties to everyone, and can be unticked and dragged like any row.
- **Drag to reorder**: every row has a grip handle (⋮⋮), on this screen and in the Combat Tracker during Combat.
  Dragging changes only the order, never the number; typing a new initiative later re-sorts that row. Dropping a
  monster on a Group's header joins that Group, the same as in the tracker; a PC dropped there lands above the Group.
- **Empty PC initiative**: Begin still works. Empty PC boxes are marked and the button says how many are missing
  ("Begin (2 PCs without initiative)"); those PCs sort last until the DM types a number in the tracker.

### Seen by players

- A Token is seen by players when **any part of its circle overlaps a revealed Area** (for an Inverse Area: lies
  outside it), it is not hidden on its own, and it has been Sent. This replaces "its centre lies in a revealed Area".
- The one rule decides all three: whether the Player Screen draws the Token, whether its Combatant's card appears on
  the Turn Order Strip, and whether the DM Screen shows it faded (and the eye-off mark on the Start combat screen).
- Fog is drawn over Tokens (ADR-0010), so players see only the uncovered part of a Token at the edge of a revealed
  Area.
- A card that has appeared still stays until End combat (ADR-0015).

## Considered options

- Re-sort the whole list on every change: rejected, it throws away an order the DM dragged by hand.
- Sort as the DM types: rejected, rows jump away while typing a two-digit number.
- Block Begin until every PC has an initiative: rejected, a late player would hold up the fight.
- A minimum share of the Token (such as a quarter) before it counts as seen: rejected, any overlap is predictable, and
  Hide from players covers a monster that should lurk unseen at a doorway.
- Keep the centre rule for drawing and use overlap only for the strip: rejected, a card for a Token players cannot see
  on the Map gives the monster away.
