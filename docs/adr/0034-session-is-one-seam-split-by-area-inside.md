# Session is one seam, split by area inside

`Session` is the only way into the Project's state. Callers and tests use `dispatch`, `dmModel`, `playerModel`, `save`
and `load`, and nothing more. Its code was one 3,000-line file, which an agent had to read whole to change one area. So
the code splits into `src/core/session/`: `index.ts` holds the `Session` class (undo, Send, Revert, save and load),
one file per area (`areas`, `tokens`, `markers`, `combat`) handles that area's Commands on a shared context,
and an area's views sit beside it, such as `combatViews.ts`. Nothing outside `session/` imports these files.

## Consequences

- Session's public methods stay the same, so the Session tests keep driving it through `dispatch` and the models.
  A test that imports an area file directly is testing past the interface.
- A Command belongs to one area file. One that changes several areas, such as placing an Effect Marker that makes
  its caster Concentrate, is handled in the area it is named after, which imports what it needs from the other area
  file. Area files never import each other both ways: what two areas both read, such as every Map's Effect Markers,
  is a plain function of the Project state in `session/state.ts`.
- The shared context holds only what lives in `Session` itself, such as the Project state, ids and the Effect Marker
  drag. It shrinks as areas move out of `Session`.
- `dmModel`, `playerModel` and Unsent Changes stay in `session/index.ts`: they read what only `Session` keeps, such as
  the shown Map, each Map's last Send, the Pings and the undo stacks. The parts that read only the Project state move
  beside their area and take anything else they need, such as the Condition Icons or the display, as arguments.
- The Map Commands stay in `session/index.ts`: they act on what `Session` itself keeps, such as the open and shown
  Map, each Map's last Send and the Map images, so moving them would only widen the shared context.
- How each Command is treated (undo, the Map it touches, ending an Effect Marker drag) stays in one table in
  `session/index.ts`, not in the area files.

## Considered options

- **One file, as before**: every area is in reach, but an agent must read 3,000 lines to change one.
- **One `views.ts` for both screen models**: it would need a read-only interface onto nearly all of `Session`'s own
  state, about 20 members, which only moves the code without hiding anything.
- **Area modules with their own interfaces**, which the DM Screen and tests import: more to learn, and undo, Send and
  Unsent Changes would then have to be guaranteed in every module instead of in one place.
