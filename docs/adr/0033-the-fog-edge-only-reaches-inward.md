# The Fog Edge only reaches inward

_Decided in [#183](https://github.com/joepboumans/dnd-splitter/issues/183), by prototype (branch `prototype/fog-edge`)._

The Soft Edge was a blur centred on an Area's outline, so half of it thinned the Fog over hidden Map. At 3% of a Square
nobody noticed; with an edge the DM can widen and animate, players would see through walls. So the **Fog Edge** lies
wholly inside what is revealed: every point outside all revealed Areas and Clearings is fully covered, whatever the
style, softness or reach.

## Consequences

- A wide Fog Edge takes clear width from what is revealed, and can close a narrow corridor. The DM decides that per Map.
- It is only a look. Tokens, Pings and clicks keep using the exact outlines (ADR-0016), so a Token players count as
  seeing may be partly under the Fog Edge.
- Revealed Areas and Clearings are one union: where two touch there is no Fog Edge between them.
- Projects from before it look the same but for the edge moving about 1.5% of a Square inward.

## Considered options

- **Centred**, as before: shows hidden Map as soon as it is wide.
- **Outward**, leaving all that is revealed clear: always shows hidden Map.
- **Tokens drawn above the Fog Edge**: would show the parts of them that stand in hidden Map.
