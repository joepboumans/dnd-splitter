# Tokens travel their Path on Send

_Refines ADR-0010 (Tokens change only on Send). Amends ADR-0010 and ADR-0016: a Token passing through is drawn though
players do not see it at rest. Decided in
[#167](https://github.com/joepboumans/dnd-splitter/issues/167); built in
[#168](https://github.com/joepboumans/dnd-splitter/issues/168). Amended by
[#245](https://github.com/joepboumans/dnd-splitter/issues/245): a Path is travelled into, out of and across Fog too._

A Token moved on the DM Screen jumped to its new place on the next Send, so players could not tell which way a monster
went: around the pillar or through the doorway, past whom. The DM wants to plan a move square by square, have players
watch it happen on Send, and see during Combat how far each monster has already moved this turn against its speeds.

## Decisions

- **Path**: the DM plans a Token's move with the Path tool (W) as waypoints from where it is. On the Grid they snap to
  Square centres; an Off-Grid Token takes free points. Enter or a double-click moves the Token to the last waypoint, as
  one undo step, and the Token keeps the Path. Escape cancels; undo while drawing takes back a waypoint.
- **Still an Unsent Change** (ADR-0010 holds): the Path and its move are Unsent Changes, even a Path back to where the
  Token was. Several Tokens can each hold one until Send. A later drag or arrow-key step of the Token, Revert, or the
  Send itself drops it. The DM Screen draws each unsent Path as a dashed line with waypoint dots
  and an arrowhead where the Token will stop, also while it is being drawn.
- **On Send** each Token whose Send carries a Path glides along its waypoints, at about 0.2 s per Square and at most
  about 2 s, all Paths at the same time. It starts where players saw the Token at rest after the Send before; if they
  did not see it there, it goes just as the DM drew the Path. Tokens without a Path still jump, as does every Token when
  the Table View window snaps. A Token that was not in the Send before appears at its end. Players never see the Path
  line.
- **Each Path is travelled once** ([#245](https://github.com/joepboumans/dnd-splitter/issues/245)): it gets an id when it
  is planned, so the same waypoints drawn again are another Path, travelled again. Undo and redo do not bring back a Path
  already Sent; the Token stands at its end without one. A later Send that leaves the Token where it is lets it finish
  its glide, and starts none that is over.
- **Paths and Fog** ([#245](https://github.com/joepboumans/dnd-splitter/issues/245)): a Token glides its whole Path into,
  out of or across Fog, and the Fog, drawn over it and its marks, covers the hidden part. The newly Sent Areas and
  Clearings decide what is clear, for the whole glide.
  - A Token that ends under Fog is in the player model apart from the Tokens players see (`passingTokens`), and only if
    some part of its circle is clear of Fog somewhere along the Path. It is drawn only while it glides. Everything else
    about being seen goes by where it ends (ADR-0016), so a glimpse adds no card, no Conditions on the Strip and no Ping.
  - The player model carries no Path of a Token under Fog all the way, nor of one hidden from players in this Send or the
    one before: such a Token never glides. One this Send unhides is there at its end, if that is clear of Fog. A later
    Send keeps to this too: one that deletes, hides or moves the Token, or leaves its Path no clear part, ends the glide.
  - What the Fog cannot cover waits until the Token's circle is clear of it: a Ping on the Token, which goes over Fog, and
    a Token that sticks out past the Map edge where there is no Fog: anywhere without Inverse Areas, else inside the
    Shapes of them all.
- **Distance rule**: 5 ft per Square, with every second diagonal Square counting 10 ft (5, 10, 5, 10...), measured
  between Square centres along the shortest Square route. The diagonal parity can be carried on from an earlier move.
  An Off-Grid move is measured in Squares by Calibration, in a straight line, and rounded to the nearest 5 ft.
  The Ruler ([#346](https://github.com/joepboumans/dnd-splitter/issues/346)) also measures from corners and edge midpoints: a started Square then counts as a whole one. Off-Grid it shows the straight line to 0.1 ft.
- **Speeds** are read from the Stat Block's speed text ("30 ft., fly 60 ft. (hover)": Walk 30, Fly 60). Text that
  cannot be read gives no speeds.
- **Readout** above the selected Token, the one being dragged or the one getting a Path (DM Screen only): line 1 its
  speeds, each amber once the movement passes it and red past double it; line 2 in Combat "Moved 35 ft", plus "(+20)"
  for the drag or Path in progress, and outside Combat only the length of the current Path or drag.
- **Movement this turn** (Combat, monster Combatants only): Paths, drags (the shortest Square route from start to end)
  and arrow-key steps add to the count of the monster whose turn it is, carrying the diagonal parity on across the
  turn. Moves in other Combatants' turns don't count. It resets to 0 as its turn starts. During a Group's turn each
  member counts its own moves, and all of them start afresh together as the Group's turn starts, not at each member's.
  The count lives in the Combat, so undo takes a move off it, and Previous turn brings back the count it had before its
  turn started. Players never see it.

## Considered options

- Sending each step of a move on its own: rejected, it is what the DM did before; players see a string of jumps rather
  than one move, and every step costs a Send.
- Drawing a Path by dragging: rejected, a drag already moves a Token, and clicked waypoints give exact Squares.
- Showing players the Path line: rejected, the glide already shows the route, and a line left on the Map after the move
  would clutter it.
- Counting every diagonal Square as 5 ft: rejected, a diagonal Square then covers about 40% more ground for the same feet;
  the 5-10-5 rule keeps distances close to true and is as easy to read.

## Consequences

- The Project file keeps unsent and Sent Paths and the movement this turn (format 14), and since format 30 each Path's id. An older
  Project's Sent Paths are dropped as it opens, as they were kept whatever the Fog; nothing would travel them again.
- A move is measured as the Session snaps it, so what the readout shows while dragging is what is counted.
- Difficult terrain, opportunity attacks, walls, PC movement and a Path of several moves within one Send are left out.
