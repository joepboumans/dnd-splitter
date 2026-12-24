# The combat tracker reaches players live; Token moves still wait for Send

_Builds on ADR-0004 (native tracker), ADR-0008 (live Effect Markers) and ADR-0010 (Tokens wait for Send)._

_Amended by [#158](https://github.com/joepboumans/dnd-splitter/issues/158): in the HP box a plain number or `-5` damages and only `+5` heals._

_Amended by ADR-0025: players also see Custom Conditions; free-text tags stay hidden._

_Amended by ADR-0031: lair actions can also be added from Lair Actions kept in the Library._

_Amended by ADR-0032: Tokens show a Condition Icon for each Condition players see, on both screens, in place of the DM Screen's Condition dots ("Token marks" below)._

_Amended by [#194](https://github.com/joepboumans/dnd-splitter/issues/194): a monster's Token shows Wounds for its Health Description, Hurt included, on both screens, in place of the Bloodied and Looking Rough marks; Dead keeps its cross ("Token marks" below)._

_Amended by [#269](https://github.com/joepboumans/dnd-splitter/issues/269): a monster Token's HP ring (DM only), Wounds and Dead cross follow its HP in or out of Combat; outside Combat players see them on Send. Health hidden belongs to the Token and lasts across Combats. A Dead Token starts Start combat sitting out._

_Amended by [#192](https://github.com/joepboumans/dnd-splitter/issues/192): a Concentrating Combatant's Token shows the Concentration ring on both screens ("Token marks" below)._

_Amended by [#277](https://github.com/joepboumans/dnd-splitter/issues/277): a PC is a name and, if the DM imports one, a Character Sheet that only the DM sees; players still track their own HP ("Combatants" below)._

The combat tracker lives in the DM Screen's right panel while combat is active, and every tracker change reaches the
Player Screen at once, without Send: the Turn Order Strip, whose turn it is, Health Descriptions, Conditions and Effect
Markers placed from a Stat Block. Combat moves fast and players watch the strip to know when they're up, so a Send after
every hit would get in the way. Moving, hiding and deleting a Token still waits for Send (ADR-0010), so an ambush can
still be set up in secret. A Combatant whose Token has not been Sent yet doesn't appear on the strip.

## Decisions

- **Combatants** are monster Tokens, PCs and at most one Lair. PCs are a name only (players use minis and track their
  own HP) and stay in the Project between fights. Start combat adds the selected Tokens, or else the Tokens players can
  see; more can be added at any time.
- **Initiative**: monsters roll d20 + Dex modifier, the DM types PC rolls, and every value can be edited or dragged.
  Each Token rolls on its own, with an option to group Tokens of one Stat Block into one turn. Ties go to the higher
  Dex modifier, then PCs before monsters. Next turn (N), Previous turn, a round counter; Dead monsters are skipped.
- **HP** for monsters only: current, max and temp, with one box where `-7` damages and `+5` heals; temp HP soaks damage
  first. HP stays on the Token after combat ends; Conditions clear.
- **Health Descriptions**, monsters only, shown by default and hideable per Combatant: Healthy (90% or more), Hurt
  (below 90%), Bloodied (50% or less), Looking Rough (20% or less), Dead (0). A Dead monster stays on the Map with a cross
  and stays greyed on the strip until the DM removes it.
- **Conditions**: the 15 5e conditions plus free-text tags. A duration ends at the start or end of a chosen Combatant's
  turn after N rounds; it is removed automatically with a notice. Players see the 5e conditions as icons on the strip,
  never free-text tags.
- **Stat Block**: the Library drawer's view, plus one line of all six saves (the listed save, else the ability
  modifier; proficient saves bold). Selecting a Token expands its turn-order row to its Stat Block; a selected Token not
  in combat shows its Stat Block with "Add to combat". Reaction-used ticks and legendary action counters are tracked.
- **Lair**: one Lair Combatant at initiative 20 (losing ties). Its list joins the lair actions of every NPC in the fight
  whose Stat Block has the optional `lairActions` field, headed by the NPC's name, plus standalone lair actions the DM
  types. One "used this round" tick.
- **Area effects**: an action, trait or spell with an area gets a "place" button that makes a labelled Effect Marker,
  coloured by damage type. Cones and lines start at the caster's Token; spheres and cubes follow the mouse (_amended by #441 and #442_: a PC has
  no Token, so all it casts from its Character Sheet follows the mouse, with the PC as the caster). Areas come
  from an optional schema field, else the action text, else a built-in SRD 5.1 spell table copied at build time from
  5e-bits/5e-database (MIT, SRD content under the OGL 1.0a); cylinders draw as circles. Instantaneous effects clear when
  the turn moves on; others can expire like Conditions, with a notice. The DM can always delete one early.
- **Token marks**: the DM Screen shows an HP ring, Condition dots and the active-turn highlight. Players see the
  highlight and the Bloodied, Looking Rough and Dead marks, unless that Combatant's Health Description is hidden.
- **Turn Order Strip**: fixed width on one physical edge of the Player Display, picked by the DM in the Player Screen
  settings (default a short edge), reading upright for that edge. It stays put when the Player Viewport rotates. It shows
  order only (no initiative numbers): Token Label and image or colour, PC names, the Lair, health words, Condition icons
  and the round. When full, the active Combatant, the one before and the next two show full-size, a quarter of the way
  in, and the rest overlap like stacked cards.
- **Saving and undo**: a combat in progress is saved in the Project, and tracker changes share the Map's one Undo
  history. An undone tracker change reaches players at once, as Effect Markers do.

## Considered options

- Tracker changes wait for Send like Tokens: rejected, a Send after every hit slows the table down.
- Strip turns with the Player Viewport like Token Labels: rejected, a fixed edge keeps it in one place for players.
- Lair actions only on a monster's Stat Block, or only typed per fight: both kept, merged into one Lair Combatant so the
  strip stays short.
- Fetch spell areas from an online API: rejected, the app works offline.
