# The Combat Tracker moves to the left, with a detail window beside it, and Groups are made by hand

_Amends ADR-0013 (combat tracker is live) and replaces ADR-0014's DM Screen part (Tracker Bar, Combatant panel).
ADR-0014's Player Screen part (edge, flip text, hand of cards), resizable panels and the Place button stay.
ADR-0016 amends the Start combat screen and the reveal rule. ADR-0018 amends where a member dragged out of its Group
lands._

_Amended by ADR-0024: Next and Previous no longer select the new active Combatant; the Turn banner shows the turn._

_Amended by ADR-0033: the header is one row, the Round then icons for Add PC, Lair, Group, End combat and ✕; Previous
and Next turn sit at the tracker's foot; swap side for the Turn Order Strip is left to the Player Screen settings. The
Library drawer opens in the right panel's place, not over it._

_Amended by ADR-0038, from v1.5: the Detail window goes; the Turn box and the Details share one place under the Combat
Tracker, and the Library drawer becomes the Vault._

_Amended by [#158](https://github.com/joepboumans/dnd-splitter/issues/158): in the `-7`/`+5` HP box a plain number or `-5` damages and only `+5` heals._

_Amended by [#216](https://github.com/joepboumans/dnd-splitter/issues/216): the Map follows its column as the tracker, the
docked Detail window, another panel or a resize of the window changes it. Until the DM pans or zooms, the whole Map is
fitted again; after that the view keeps its distance from the column's left edge. A press on the Map holds it still
until the drag ends or a double-click is no longer possible, so the second click lands on what the first did.
Before, the Map kept its place on the screen and the tracker covered its left part._

_Amended by [#389](https://github.com/joepboumans/dnd-splitter/issues/389): rows are short. Initiative, name, AC, HP and the
±HP box share one line; a monster's saves and reaction go under it, with the Conditions beside them where there is room, else
below. A PC has no saves and takes one line._

_Amended by [#392](https://github.com/joepboumans/dnd-splitter/issues/392): the tracker's width is the Combat column's, dragged from 280 px until just
before the Hotbar, no longer to 700 px._

The Tracker Bar made the DM Screen tidy, but it showed too little in play: no initiative, no saves, and the DM had to
open each monster to see anything. The DM needs to see whose turn it is, the turn order and every monster's key numbers
at once, and still read the active monster's Stat Block without losing the turn order.

## Decisions

### DM Screen layout

- **Combat Tracker** on the left, between the tool rail and the Map. It lists every Token in the Project and the PCs,
  at all times, not only during Combat. It opens by itself when the first Token is placed. It has a close button and
  T toggles it; once closed it stays closed until the DM opens it again, except that Start combat always opens it. Its
  width can be dragged, about 280 to 700 px, remembered app-wide.
- **A row** shows: initiative (during Combat only), image or colour and name, AC, an HP readout with the `-7`/`+5` HP
  box on the row itself, the six saves in one line (proficient saves bold), Condition chips, and reaction
  pips. Legendary action pips stay in the Turn box and the Detail window, not on the row (PR #236). HP stays editable outside Combat, so damage from a trap before the fight counts.
- **Header**: Round, Previous, Next, Add PC, Lair, swap-side for the Turn Order Strip, Group (G) and End combat, or
  Start combat outside Combat. The Tracker Bar is removed.
- **Detail window**: selecting a row, or a Token on the Map, opens a window docked just right of the Combat Tracker
  with the full Stat Block and the controls the row has no room for (initiative edit, Conditions with durations,
  health toggle, counters, take out of combat). The Combat Tracker never moves or hides. Esc or a click on empty Map
  closes it. Its width can be dragged like the tracker's; if the Map would get narrower than about 400 px, the window
  floats over the Map's left edge instead of pushing it. Next and Previous select the new active Combatant, as in
  ADR-0014.
- **Library drawer** moves to the right side, over the right panel while open, so the DM can place monsters and watch
  them appear in the Combat Tracker. The right panel's Tokens list is removed; it keeps Areas, Effect Markers and tool
  options.

### Starting and running Combat

- **Every Token takes part by default**, including ones players cannot see yet: they may act unseen.
- **Start combat screen**: a dialog with one row per Token and PC: a Takes part / Sits out toggle (a checkbox until PR #236), initiative (monsters
  pre-rolled with a Reroll button, PCs empty to type, Tab moves down), and the Lair as a row (ADR-0016). Grouping works here too.
  Begin starts Round 1. Tokens that sit out go to a collapsed "Not in combat" section of the tracker, each with "Add to
  combat".
- **Initiative bonus**: a Stat Block may carry its own initiative bonus (2024 stat blocks print one). A roll uses it
  when present, else the Dex modifier.
- **Tokens placed during Combat** join at once with a rolled initiative and a "new" mark until the DM touches them.

### Groups

- A **Group** is a set of monster Combatants the DM picks by hand: select rows with Ctrl/Shift-click, then the Group
  button (labelled with its key, G) or G. Drag a row onto a Group to add it, out of a Group to take it out; Ungroup
  splits it. A monster that leaves a Group during Combat goes right after it. Nothing is grouped automatically; this
  replaces ADR-0013's "group by Stat Block" switch.
- A Group rolls once: d20 plus the average of its members' modifiers (initiative bonus, else Dex), rounded up.
- On the DM Screen a Group is a header row with each member as a full row below it, each with its own HP, saves and
  Conditions.
- **Turns**: when a Group's turn comes, all its rows are highlighted and the first living member is active. Next moves
  to the next living member, and after the last one to the next Combatant; Previous walks back the same way. Each
  member has its own turn, so Condition durations work per member. Clicking another member's row only changes what the
  detail window shows.
- **Name**: by default from its Stat Blocks ("Goblins", "Goblins & Wolves"); the DM can rename it. Players see it.
- Groups dissolve at End combat.

### Player Screen

- **Revealing**: a Combatant's card appears on the Turn Order Strip once players can see its Token: under a revealed
  Area, not hidden by its own switch, and Sent. Once shown, it stays until End combat, even if the Token goes back
  under Fog; a card vanishing would give away where the monster went.
- **Group card**: one card with the Group's name and one line per revealed member, Token Label plus Health
  Description ("G1 Hurt"). The active member's line is highlighted; a Dead member stays crossed out until removed.

## Considered options

- Keep the Tracker Bar and add more to the chips: rejected, chips wide enough for saves and initiative bring back the
  clutter of ADR-0013 in a worse place.
- Show the Stat Block in place of the tracker (as ADR-0013's expanding row did): rejected, the DM loses the turn order
  exactly when a monster acts.
- Library drawer on the left over the tracker: rejected, placing monsters while watching the tracker fill is useful.
- Only Tokens players can see take part: rejected, monsters act unseen; the reveal rule keeps them off the strip.
- Pre-group Tokens of one Stat Block: rejected, the guess is wrong about half the time and fixing it is more work than
  grouping by hand.
- One initiative per Group using the first member's Dex: rejected for the average, which is fair to mixed Groups.
- A Group's turn as one turn: rejected, the DM runs each monster in turn and needs its Stat Block in front of them.
