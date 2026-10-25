# Effect Markers reach the Player Screen live, without Send

Effect Markers are used mid-combat to show a spell's area while players decide where it lands, so waiting for Send got in the way. Every Effect Marker change (placing, dragging, resizing, rotating, restyling, hiding, deleting) now reaches the Player Screen as it happens, including while the DM is still dragging, so players can guide the placement. Everything else still follows ADR-0006.

## Consequences

- Effect Markers never count as Unsent Changes, and Revert leaves them as they are; Undo and Redo of an Effect Marker change also reach players at once.
- New Effect Markers are visible to players straight away; hiding one from players is the way to prepare it out of sight.
- Effect Markers still draw on top of Fog, so a marker inside a hidden Area shows players that something is there unless it is hidden.
- While the Player Screen is black (nothing Sent yet, or a Project just opened), Effect Markers appear only once there is a Map to show them on.
- The Project no longer keeps a separately Sent copy of Effect Markers; a saved Project's current Effect Markers are what players see when it is opened.
