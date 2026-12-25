# Tokens change on the Player Screen only on Send

Tokens follow ADR-0006, not ADR-0008. Placing, moving, relabelling, hiding and deleting a Token are Unsent Changes, so the DM can set up an ambush in secret and fix mistakes before the table sees them. Effect Markers go live because players help place them. Players don't steer monsters, so a Send after each monster's turn is enough.

## Consequences

- Token changes are undoable, and Revert discards them, the same as Area changes.
- The Project saves the Sent Tokens together with the unsent ones, so a restart restores what players had seen.
- The Player Screen doesn't draw a Token whose centre lies in a hidden Area (ADR-0016: replaced by "no part of it overlaps a revealed Area"; ADR-0026: one passing through on its Path is still drawn, under the Fog, while it travels). A Token can also be hidden from players on its own, for an invisible or lurking monster in a revealed Area. The DM Screen shows such Tokens faded.
- Drawing order on both screens is Map, Tokens, Fog, Effect Markers. Fog covers a Token whose Area is hidden, and Effect Markers stay on top so a spell's area is always readable. (#146: the order stays, but Effect Markers leave out the parts of Tokens clear of Fog, so a Token players can see is drawn above a spell's area, as it already won the click; the marker's translucent fill still reads around it. Over a fogged part of a Token the marker shows as over any Fog, so it gives nothing away. #429: they leave out the marks round those Tokens in the same way, so these always look the same: the HP ring on the DM View, and on both screens the turn ring with its points, the Concentration ring and the Condition Icons. They leave out no more than the marks' own shapes.)
- Token Labels turn with the Player Viewport rotation, so players read them upright.
