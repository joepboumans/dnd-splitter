# The turn order moves to a Tracker Bar, and the Turn Order Strip becomes a hand of cards

_Amends ADR-0013 (combat tracker is live). Everything there still holds except where this ADR says otherwise._

_The DM Screen part (Tracker Bar, Combatant panel, following the turn in the right panel) is replaced by ADR-0015. The
Player Screen part, resizable panels and the Place button still hold._

_ADR-0027 gives the cards colour: a side band, health fills and Condition lines in place of "no image or colour disc"._

_ADR-0039 fills each card with its side's colour, and lets turned cards show 1.15 in instead of 0.75._

The first tracker kept the whole turn order in the DM Screen's right panel, and selecting a Token expanded its row to a
full Stat Block. In play that panel was too cluttered to read at a glance. On the Player Screen the cards were too big,
it was hard to find how to pick the strip's edge, and players on the other side of the table could not read it.

## Decisions

### DM Screen

- **Tracker Bar**: during Combat a bar sits just below the top bar, across the screen. It shows one chip per Combatant
  in turn order: name, image or colour, an HP readout (`12/30`, temp shown as `+5`), Condition dots, and highlights for
  the active turn and for Dead monsters. Drag a chip to reorder. When the chips don't fit, the bar scrolls sideways
  and keeps the active chip in view; chips never shrink or stack. Round, Previous and Next sit at the bar's left end.
  Add PC, Lair, a swap-side button for the Turn Order Strip, and End combat sit at its right end. Outside Combat there
  is no bar.
- **Combatant panel**: clicking a chip selects that Combatant's Token, the same as clicking the Token on the Map. The
  right panel then shows the Combatant panel: HP box, initiative, Conditions, reaction and legendary counters, health
  toggle and "take out of combat" at the top, with the Stat Block below. PCs and the Lair get the same panel without
  a Stat Block. This replaces the expanding turn-order row.
- **Following the turn**: Next and Previous select the new active Combatant's Token and open its Combatant panel, even
  if the DM had something else selected. Esc or a click on empty Map goes back to the lists.
- **Outside Combat** the right panel works as before: the lists, Start combat and the PC list, and for a selected
  Token its Stat Block with "Add to combat".
- **Resizable**: the right panel and the Library drawer can each be made wider or narrower by dragging their inner edge,
  between about 280 and 700 px. The app remembers each width across Projects.
- **Place button first**: in a Stat Block, the Place button of an action, trait or spell with an area goes at the
  start of its line, in front of the name, instead of after the text.

### Player Screen

- **Edge**: the Top/Right/Bottom/Left choice stays in the Player Screen dialog. The Tracker Bar's swap-side button
  moves the strip to the opposite edge.
- **Flip text**: a switch next to the edge choice turns the strip 180°. By default the text reads for players sitting
  at that edge. Flipped, it reads for the opposite side of the table. It is saved in the Project. The order always
  runs left to right for whoever the text faces, so flipping also reverses which end is first.
- **Hand of cards**: every card is the same size, 1.25 in wide and 1.5 in deep at Table Scale, and sits half off the
  screen so about 0.75 in shows. A card shows the name, Health Description and Condition icons, with no image or
  colour disc. Cards overlap by about 10%, and by more when the hand would overflow the edge. The active Combatant's
  card (any kind, not only PCs) slides out to show in full. The Round shows as a small card of its own at the start of
  the hand.
- This replaces ADR-0013's layout where the active card and its neighbours were full-size and the rest stacked.

## Considered options

- Put the turn order inside the top bar: rejected, the top bar is already full with File, Player Screen and Send.
- Keep the Combatant's controls on its chip: rejected, that was the clutter. Only the quick readouts stay.
- Let the right panel keep whatever the DM selected after Next: rejected, the active monster's actions are what the DM
  needs next.
- Raise only the active PC's card: rejected, players also want to see which monster is up.
