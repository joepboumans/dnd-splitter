# Turn Order Strip cards take their side's colour, and turn when the Strip is full

_Amends ADR-0014 (0.75 in of a card shows), ADR-0027 (cream cards with a side band, the active card's dark outline, dark
Group cards) and ADR-0032 (Conditions always as written lines). Edge, flip, Strip size, the hand and the slide-out stay.
Specified in [#365](https://github.com/joepboumans/dnd-splitter/issues/365), from the prototype in
[#353](https://github.com/joepboumans/dnd-splitter/issues/353) with two later changes by the DM: the side's colour and the
turned text._

Players read the Strip from across the table. A side band next to a health fill gave every card two colours that both asked
to be read, and in a full hand the cards and Conditions covered the names, which matter most.

## Decisions

- **The side fills the card**: a PC's own colour, red for an NPC, green for a Friendly one, grey for the Lair. There is no
  band. The name stands at the start, in near-black or white, whichever has the most contrast with that colour.
- **Health fills the rest**: a monster's Health Description, as a word on its colour, fills the card below the name, with a
  dark line between the two. PCs, the Lair and a monster with a hidden Health Description have no such part. A monster
  whose hidden Health Description is Dead is not faded or struck through either, so its card gives nothing away.
- **Why the side's colour now**: ADR-0027 rejected filling a PC's card with its colour because it competed with the health
  colours. In use the separate band proved noisier than that. A dark line now keeps side and health apart, also an enemy's
  red and Looking Rough's red, and only monsters have both.
- **Edge**: a thin light edge inside a dark one, so a card of any colour stands out on a light and a dark Map. The card
  taking its turn has the Theme's turn ring colour (ADR-0037) instead of the light edge, and a point toward the Map, so
  it and the turn ring of its Token belong together. Side, health and flash colours are the same in every Theme.
- **Concentrating** is ◎ on a blue disc with a white edge, readable on any card colour.
- **The health flash** is a glow around the card, as red inside a red card would not show. A waiting card glows around the
  part of it that shows, over the edge of the next card.
- **Conditions**: the card taking its turn writes them all out. A waiting card writes one, and shows two or more as square
  Condition Icons with their turns left, so they never push the name away. Turned cards always use icons.
- **Groups** have their side's colour too: a health-coloured chip per member while waiting, a row per member on its turn.
  - A chip says the Token Label's number when only that tells the members apart ("1" for G1), so that it can be large, and
    else the whole Token Label. Dead ones are struck through, Concentrating ones have ◎. One with a hidden Health
    Description has no colour of its own, also when it is Dead.
  - Many chips go on to a second line, then get smaller. A waiting member's Conditions do not show.
  - A row has the chip, the Health Description and the Condition Icons; rows share the height below the name, so many are
    small. Up to four rows with Conditions have the icons below the Health Description, more have them beside it.
  - The member taking its turn has its row filled with the Theme's turn ring colour. An outline, as before, was
    too thin between small rows.
- **Room**: the card taking its turn has its full width to itself: the card before it ends where it starts, the next one
  starts where it ends, and the others share the rest. Its name is larger, and larger still in the middle
  when nothing else is on the card.
  - That name always shows whole, a Group's too: it goes on to more lines between words, and is made smaller until its
    longest word and all its lines fit. It gets smaller than a waiting card's name only when it would not fit whole at that
    size, and ends in "…" only below half of it, for a name of an absurd length.
  - ◎ stands beside a short name and goes below any other, so that it takes no room from a word.
- **Turning**: when less than three quarters of each
  waiting card would show, all waiting cards turn their text a quarter and show 1.15 in instead of 0.75, as wide as their
  share of the edge, so that none covers another. The raised card and the Round card stay upright.
  - Whether they turn depends on how many cards there are and on the edge, not on whose turn it is: a raised card at an end
    of the hand leaves a little more room, and the cards must not turn and turn back every Round.
  - Below 0.66 in a card, name, health word and icons no longer fit side by side: the health word goes and its colour stays,
    on every waiting card, so that words do not come and go with Conditions. It goes by the share left beside a
    raised card, also while none is raised, as in the turn of a monster players have not seen: words must not come and go
    within a Round either. Icons and chips shrink to the room left.
  - Below 0.4 in a card, the cards furthest from the turn pile up, under the nearest one of them.
  - How far a card is from the turn is counted round the whole order, both ways: after the last card comes the first. So
    whoever is next always shows whole, also in the last card's turn, when that is the first card, at the other
    end of the edge. The cards stay in turn order, so in the middle of the order there is a pile at each end of the hand, and
    near an end of it one pile between the cards that are next and those that just had their turn.
  - While no card is raised players cannot see who is next, and the pile is at the end of the hand.
  - A turned card's glow reaches less far, as the next card's name is near its edge.

## Considered options

- The earlier "Hand" of the prototype, dark cards with a side band: rejected by the DM for the noise of the band.
- "Now and next" and "Queue", other ways to lay out the Strip: rejected in #353, every card stays on the screen.
- Letting a full hand cover more of each card, as ADR-0014 did: rejected, players could not read who is next.
- Turning only the cards that do not fit: rejected, players read all waiting cards the same way.
