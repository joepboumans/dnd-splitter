# Tokens change on the Player Screen only on Send

Tokens follow ADR-0006, not ADR-0008. Placing, moving, relabelling, hiding and deleting a Token are Unsent Changes, so the DM can set up an ambush in secret and fix mistakes before the table sees them. Effect Markers go live because players help place them. Players don't steer monsters, so a Send after each monster's turn is enough.

## Consequences

- Token changes are undoable, and Revert discards them, the same as Area changes.
- The Project saves the Sent Tokens together with the unsent ones, so a restart restores what players had seen.
- The Player Screen doesn't draw a Token whose centre lies in a hidden Area (ADR-0016: replaced by "no part of it overlaps a revealed Area"). A Token can also be hidden from players on its own, for an invisible or lurking monster in a revealed Area. The DM Screen shows such Tokens faded.
- Drawing order on both screens is Map, Tokens, Fog, Effect Markers. Fog covers a Token whose Area is hidden, and Effect Markers stay on top so a spell's area is always readable. (#146: replaced by Map, Fog, Effect Markers, Tokens, with the Fog drawn over the Tokens again so it still covers them. A Token inside a spell's area is drawn above it, as it already won the click; the marker's translucent fill still reads around it.)
- Token Labels turn with the Player Viewport rotation, so players read them upright.
