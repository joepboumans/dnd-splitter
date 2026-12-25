# Themes colour the Map, on both screens

_Amends ADR-0006 (what players see changes only on Send), ADR-0008 (the placer's "magic blue") and ADR-0010 (Tokens change
on the Player Screen only on Send). Decided in
[Which colours, fonts and shapes make up a Theme?](https://github.com/joepboumans/dnd-splitter/issues/349)._

A Theme used to stop at the DM View's own controls, so that a Project looked the same on any computer. It now also
colours what is drawn on the Map: Area outlines, the Path, the turn ring, Condition Icons and so on, plus every Token and
Effect Marker whose colour nobody picked. Those hold no colour of their own and follow the Theme of the computer that
shows them, on both screens at once and without Send, because a colour change reveals nothing. A picked colour, a Stat
Block's included, always wins.

The built-in Marker Textures (#447) add a step in between, for Effect Markers: a texture the DM repainted has a picked colour
too. An Effect Marker shows in the first of these there is:

1. the colour picked for the marker;
2. the colour picked for its Marker Texture;
3. its default: its damage type's colour, or the Theme's without one.

The second is the Library's, or else the Project's, so it is the same in every Theme.

## Considered options

- Saving the Theme's colour into each Token when it is placed, as before: rejected, one Map would mix the colours of
  every Theme used on it, and a new Theme would not reach what is already placed.
- Keeping the Theme in the Project: rejected, it is the DM's taste and eyesight, not part of the adventure.
- A Theme's own shades for damage types: rejected, players learn that a colour means poison or fire.

## Consequences

- The same Project can look different on another computer. A DM who wants a fixed colour picks one.
- Earlier Projects saved the default colours like picked ones. A Token or Effect Marker with exactly the old default
  counts as not picked, so one that was given that very colour by hand follows the Theme too. Its old default is what it
  was given when placed (#424): its Stat Block's or its damage type's colour, else `#b33a3a` or `#ff7a1a`. This is done
  once, when a Project from before format 29 is opened: later, that very colour can be picked and stays.
- Health, damage types, PC and side colours, the Concentration blue, the Grid, the Ruler, the Fog and the Backdrop are the
  same in every Theme. So are the dark edges of lines and rings, and the white of labels, which keep the rest readable on
  a light Map.
- The Table View window gets the Theme on a channel of its own, apart from Send. While the DM drags a colour in the Theme
  editor only the DM View follows; players see the colour it ends on.
- Only Default has Map colours of its own. The other ready-made Themes keep those from before Themes had any, and a Theme
  file without them gets Dark's, so they look as they did.
