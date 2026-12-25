# The Turn Order Strip shows sides and health in colour

_Amends ADR-0014 ("A card shows the name, Health Description and Condition icons, with no image or colour disc"). Decided
by prototype in [#165](https://github.com/joepboumans/dnd-splitter/issues/165) (variant D), scoped in
[#145](https://github.com/joepboumans/dnd-splitter/issues/145), built in [#136](https://github.com/joepboumans/dnd-splitter/issues/136)._

_Amended by ADR-0039: a card is filled with its side's colour, without a band, and a monster's health fills the rest
below the name. The cream cards, the dark outline of the active card and the Group's dark card are gone; the side, health
and flash colours stay._

Dark cards with gold text disappeared into dark Maps. Players could not tell PCs from enemies or from friendly NPCs at a
glance, had to read each monster's Health Description, and could not tell from a 5e icon how long a Condition lasts or
see a Custom Condition next to it. Colour fixes the first two; written-out lines fix the third.

## Decisions

- **Cream cards with a side band**: every card is cream (`#fbf6e9`) with dark text, a dark border and a thick coloured
  band along its top with a thin dark line under it. The band and the border show the side: a PC's colour (blue,
  `#3d8bfd`, unless the DM picked another), red (`#b3261e`) for an NPC, green (`#0f7a3a`) for a **Friendly** one, grey
  for the Lair. The Round card is dark with light text. Sizes, layout, edge, flip and the slide-out stay as in ADR-0014.
- **Health in colour**: a monster's card is filled with its Health Description's colour: Healthy `#3fb950`, Hurt
  `#e3c341`, Bloodied `#f0883e`, Looking Rough `#f85149`, Dead `#8b8b8b` (and faded). A hidden Health Description keeps
  the cream card, so colour never gives it away.
- **Health flash**: when a card's Health Description changes, it flashes for 1.4 s, red when worse and green when
  better. The Player Screen works it out by comparing with the Strip it drew last, so nothing flashes on the first draw
  or when Combat starts, nor when the DM hides or shows a Health Description.
- **Groups**: a dark card with the NPC band (green when the Group is Friendly), one row per member with a health-coloured
  left edge, its Token Label, its Health Description in that colour and its Conditions.
- **Conditions as lines** (amended by ADR-0032: now "icon Name · N", the bare Condition Icon, no start/end or Whose, no ✦ or italics): one line each, "glyph Name · N start|end Whose". N is the turns left; Whose is the Combatant
  whose turn it ends on, left out when that is the card's own turn (its own, or its Group's), and "?" for a Combatant
  players have not seen, so it never reads as the card's own turn. Custom Conditions get ✦ and italics. Long lines end
  in "…". Restrained, Grappled and Paralyzed are drawn as small pictures (chain, fist, bolt) in the text's colour: ⛓ and
  ✊ are missing from the common DejaVu fonts and draw as empty boxes, and ✊ and ⚡ come out as colour emoji where an
  emoji font is installed. Concentrating is ◎ beside the name, outside the part a long name cuts short.
- **Active card**: raised as before, with a thick dark outline and a dark shadow rather than a gold glow, which clashed
  with the health colours.
- **Friendly** is a flag on a monster Combatant, saved with the Combat. A Group is Friendly as a whole: setting it on
  the Group, or on any member, sets every member, and a monster that joins follows the Group. The DM sets it from the
  monster's Detail window, or for the whole Group from the small Handshake button on its header row; a Friendly
  monster's tracker row shows a green Handshake mark (PR #236). Like the rest of the tracker it reaches players live
  (ADR-0013).
- **PC colour** is an optional colour on a PC, kept with it in the Project and picked by clicking the PC's mark in its
  tracker row or Detail window.
- Format 17 of the Project file stores both; older Projects have neither.

## Considered options

- A deep, darkened health tint with white text (variant E): rejected, the bright colours read better from across the
  table and match the Health Description words players already know.
- Coloured health pills on cream cards (variant A): rejected, a pill is too small to read at a glance.
- PCs filled with their colour and a solid rail along the edge (variant B): rejected, it competed with the health
  colours and covered more of the Map.
- Shaped cards (round-topped PCs, notched monsters) (variant C): rejected, the shapes were hard to tell apart at Table
  Scale; its Condition lines were kept.
- Condition chips with superscript turns left: rejected, players could not read "end of whose turn" from arrows.
- Storing Friendly on the Group record: rejected, members would lose it on leaving or ungrouping; keeping it on every
  member, set together, needs no copying when a Group ends.
