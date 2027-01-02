# DnD Splitter

A two-screen battlemap for in-person D&D. The DM controls the map on one screen, and a second monitor laid flat on the table shows the players only what the DM has revealed.

## Screens

**DM View**:
The window the DM works in. It shows the whole Map, hidden Areas included, and holds every control.
_Avoid_: DM Screen (its old name), admin view, GM view, main window

**Table View**:
What players see of the Map. On the DM View it is a rectangle, positioned by the DM and sized by Table Scale and the Table Zoom; on the table it is a display-only window showing the Map inside that rectangle, with Fog over hidden Areas. Moving the rectangle is an Unsent Change, so until the next Send the window still shows the old place. Where either could be meant, say "the Table View rectangle" or "the Table View window". Players never interact with it.
_Avoid_: Player Screen, Player Viewport (its old names), player view, second screen, TV view, camera

**Table View Mode**:
Whether the Table View window is Hidden (not open, as at startup), Windowed (a normal window the DM can move, resize, minimise, maximise or close, next to the DM View) or Fullscreen (filling the Table Display).
_Avoid_: Open/closed, visible

**Send**:
Making the Table View window show the DM View's current state. Its button reads "Send to table", or "Show and Send" while the window is Hidden and nothing was Sent yet, which also shows the window; everywhere else it is just Send. Apart from Effect Markers, Combat, Pings, the Ruler and the Theme, the window changes at no other time.
_Avoid_: Push, sync, update player view

**Unsent Changes**:
Edits on the DM View that players cannot see yet because the DM has not Sent them. Effect Markers never have Unsent Changes.
_Avoid_: Pending, draft, dirty

**Revert**:
Discarding all Unsent Changes so the DM View matches what players see again. Revert leaves Effect Markers as they are.
_Avoid_: Reset, discard, rollback

**Map box**:
A small box right above the Hotbar on the DM View, holding the controls of the thing selected on the Map, such as an Effect Marker. It shows only while that thing is selected and closes with ✕, Esc or a click on empty Map. Taking another tool shows that tool's options there instead: one thing at a time, what the DM did last. Map Pieces and Calibrate light no button in the Hotbar, so they keep their options there whatever the DM selects. Its pop-ups open above it. Players never see it.
_Avoid_: Popup, toolbar, HUD, floating panel, bar

**Free area**:
What the fixed panels leave uncovered of the Map, which fills the whole window of the DM View. The Map is fitted to it, and a click on a Combat Tracker row brings its Token into it. The Send box counts when it stands above the Hotbar. Floating windows don't count (ADR-0038), so it is not the free spot a new Item window opens in, which is clear of those too.
_Avoid_: Map column, visible area, viewport

**Hotbar**:
The bar at the bottom centre of the DM View with Undo and Redo, then the tools. The options of the tool in hand, or a
Map box, sit right above it. When the panels leave too little room it moves aside or wraps (ADR-0038).
_Avoid_: Tool Rail (the old bar on the left), toolbar, action bar

**Dock**:
The row of buttons at the top right of the DM View: On this Map, Combat Tracker, Vault, Settings, File and Help. One
thing at a time is open under it: On this Map, the Fog Edge and Backdrop menu, or the selected Areas, which cover the
others until they are deselected (ADR-0038).
_Avoid_: Menu bar, top bar, Tool Rail (the old bar on the left)

**Settings**:
The pop-up under the Dock with what the DM sets once, a page each: Table View (the Table View window, its Table Display and what players see on it), Appearance (the Theme), Folders (where the Library and the Project's Notes are, each with Open folder), Updates and Guided tour. It lies over the panels and floating windows and dims nothing, so the DM sees the Map change. It opens on the page last used, on Table View after a start, and Esc or a click outside closes only that. The Fog Edge and Backdrop belong to a Map and are not in it; its Table View page only opens their menu.
_Avoid_: Preferences, options, Table View settings (its old dialog), Appearance dialog

**File**:
The pop-up under the Dock with what is done with a Project: Import Map, Add Map Piece, New Project, Open, Open sample and Save as, and where the Project is saved. It opens and closes as Settings does, and only one of the two is open at a time. Its Dock button has a warning dot while saving fails.
_Avoid_: File dialog (its old form), Project menu

**On this Map**:
The lists of the open Map's Areas and Effect Markers, opened from the Dock.
_Avoid_: Right panel (its old place), sidebar, layers

**Send box**:
The box at the bottom right of the DM View, one line (ADR-0038): how many Unsent Changes there are, Revert, Send, and the Table Zoom, which is amber when it is not 1×. Pointing at the count shows what the Unsent Changes are, or why they can't be Sent. Two warnings always stand above it in amber: that Send switches players to another Map, and that players are still off Table Scale while the DM is back at 1×. With the Table View window hidden, Show Table View is in Send's place, or Show and Send while nothing was Sent yet. When players see everything it shrinks to a pill that keeps the Table Zoom, and without a Map to one that only says there is nothing to Send yet, with no Table Zoom and no Show Table View. Undo and Redo are in the Hotbar. Players never see it.
_Avoid_: Send bar, top bar, toolbar, status box

**Frame rate graph**:
A small graph of how smoothly the DM View drew the Map over the last 30 seconds, so the DM can find out what makes it stutter. F7 shows and hides it, at the bottom right above the Send box. Only the Map's own drawing counts, so it has gaps where nothing moved, and it says nothing about the Table View window. Clicks go through it to what is under it. It is hidden after every start, and players never see it.
_Avoid_: FPS counter, performance panel, debug overlay

**Theme**:
The colours of the app: the DM View's panels, text, buttons and accents, and what either screen draws on the Map, such as Area outlines, the Path, the turn ring, Condition Icons, and Tokens and Effect Markers whose colour nobody picked. A picked colour always wins, a Stat Block's included; for an Effect Marker that is first the marker's own, then its Marker Texture's, and only then the default of its damage type or the Theme. It never colours the Fog, the Backdrop, the Grid, the Ruler, or colours that carry meaning, such as health, damage types, PC colours and Concentration, and fonts and shapes are the same in every Theme. Each computer keeps its own Theme, and a change shows on both screens at once, without Send. The DM picks a ready-made Theme (Default, Dark, Light, Parchment, High contrast) or a custom Theme copied from one and edited, and can export a Theme to a file and import it on another computer.
_Avoid_: Skin, colour scheme, style, background

**Table Display**:
The physical monitor, laid flat on the table, that the Table View window runs Fullscreen on. The DM picks it in Settings, and it is remembered.
_Avoid_: Player Display (its old name), second monitor, table screen

**Identify**:
Briefly showing a large number in the top-left corner of every connected monitor so the DM can tell which one is which when picking the Table Display.
_Avoid_: Highlight, test pattern

**Table Scale**:
The rule that one Square measures one inch on the Table Display's glass. The app works it out from the display's diagonal and resolution, and detects the resolution from the Table Display unless the DM overrides it. Table Scale is the default and the combat mode. Only a Table Zoom other than 1× departs from it.
_Avoid_: Display scale (the operating system's own setting), zoom, real scale

**Table Zoom**:
An explicit override of Table Scale for showing off the Map. 1× is Table Scale, and ½× shows twice as many Squares each way. It snaps to notches from 2× down to ⅛×, and Fit Map sets the zoom that shows the whole Map.
_Avoid_: Player Zoom (its old name), zoom (alone), scale

## Map

**Project**:
One saved file holding one or more Maps, plus what they share: the PCs, the lair actions, Combat, the Table Display settings and the Window arrangement.
_Avoid_: Scene, encounter, save, campaign

**Map**:
One named battlemap in a Project, made of one or more Map Pieces laid on one Grid, with its own Areas, Reveal State, Effect Markers, Tokens and Table View. Its edge is the bounding rectangle of its Map Pieces. The DM works on the open Map; players see the Map last Sent.
_Avoid_: Battlemap, background, level, floor, scene

**Open Map**:
The Map the DM View shows and edits. Opening another Map is not an edit: it is never undone and never an Unsent Change.
_Avoid_: Current map, active map, selected map

**Shown Map**:
The Map players see: the one last Sent. Send makes the open Map the shown Map; until its images are there, for 5 seconds at most, players still see the Map from before.
_Avoid_: Live map, player map, displayed map

**Map Piece**:
One imported image that forms part of the Map, with its own Calibration. It is scaled so its Squares match the Grid and placed in whole Squares, turned in steps of 90°. Map Pieces may overlap, and the newest is drawn on top unless the DM reorders them. Adding, moving, turning, reordering and removing a Map Piece are Unsent Changes.
_Avoid_: Tile, section, map image, layer

**Grid**:
The 5 ft Squares laid over the Map.

**Off-Grid**:
A Shape corner, Effect Marker Origin, Token or end of the Ruler the DM placed or moved with Shift, kept exactly where it was put instead of snapping. Otherwise a Shape corner snaps to the nearest Grid intersection, an Origin and an end of the Ruler to the nearest half-Square point (a Grid intersection, the midpoint of a Square edge or a Square centre), and a Token to its Squares.
_Avoid_: Free placement, unsnapped, detached

**Square**:
One 5 ft by 5 ft cell of the Grid.
_Avoid_: Tile, cell, hex

**Calibration**:
The fit of the Grid to one Map Piece's image, as pixels per Square plus an offset. The app reads it from a `.dd2vtt` file, or the DM sets it.
_Avoid_: Alignment, grid setup

## Visibility

**Area**:
A named part of the Map that the DM reveals or hides as one unit. It is made of one or more Shapes.
_Avoid_: Room, region, zone, fog area

**Shape**:
A polygon or rectangle that forms part of an Area. Its corners snap to the Grid, except Off-Grid corners.
_Avoid_: Polygon (when the Area is meant)

**Inverse Area**:
An Area that covers the Map outside the union of its Shapes instead of inside them. Where it reaches past the Map edge, the Backdrop shows. Its outline on the DM View is dashed.
_Avoid_: Outside area, negative area, inverted mask

**Backdrop**:
The flat colour shown beyond the Map edge, with the Grid continuing over it, where a revealed Inverse Area reaches past the Map, and in gaps inside the Map edge that no Map Piece covers. Defaults to the average colour of the Map's outermost Squares.
_Avoid_: Background (reserved for the app's own window colours), border, padding

**Reveal State**:
Whether an Area is revealed or hidden. There is no third state. On the DM View a hidden Area's outline has ticks on the side it hides.
_Avoid_: Explored, dimmed, visibility level

**Clearing**:
A part of the Map the DM has cleared of Fog by hand with the Fog tool (a Grid-snapped rectangle or an Off-Grid round brush), for Maps where drawing Areas around every bit of cover is too slow. It belongs to no Area, has no name and no Reveal State: it stays clear until the DM brushes Fog back over it. Each Map has its own Clearings, and they wait for Send. Brushing Fog back removes only Clearings and never fogs part of a revealed Area (ADR-0030).
_Avoid_: Hole, painted fog, explored area, revealed patch

**Fog**:
The animated dark mist covering every part of the Map that is in neither a revealed Area nor a Clearing. It is opaque on the Table View window and a translucent tint on the DM View.
_Avoid_: Fog of war, mask, black-out

**Fog Edge**:
How the Fog ends along an Area or a Clearing that players see. It only ever reaches inward, over what is revealed, and never thins the Fog over hidden Map (ADR-0035). Each Map has its own, made of a style (**Plain**, **Ragged**, **Curling mist** or **Tendrils**), a softness that applies to every style, a reach, a speed for the styles that move, and a density for Tendrils; it waits for Send. It is only a look: what players count as seeing follows the outlines of Areas and Clearings. The Map edge has none.
_Avoid_: Soft Edge (its old name), feather, blur, glow, fade (the reveal animation)

## Tokens

**Token**:
A monster or NPC placed on the Map from a Stat Block, drawn as a dark disc with a Token Label, or as its Token Image, in a band of its colour. It covers Squares by its 5e size, and a Tiny Token is 2.5 ft across, centred in its Square. On its turn in Combat it has the turn ring, a ring with four points outward, on both screens. Player characters have no Tokens; they use physical minis. Token changes wait for Send. Players see a Token once any part of it overlaps a revealed Area or a Clearing, unless it is hidden on its own (ADR-0016).
_Avoid_: Mini, piece, figure, monster (for the thing on the Map)

**Token Label**:
The short name drawn on a Token, such as G1 for Goblin 1. Players see the Token Label but never the full name or Stat Block.
_Avoid_: Tag, initials

**Token Image**:
The picture of a Stat Block, shrunk to at most 512 px and stored as WebP. The Library holds one per Stat Block and a Project holds one per Stat Block it uses, however many Tokens share it.
_Avoid_: Portrait, avatar, artwork

**Ping**:
A short animation the DM sets off on a Token or any point of the Map to draw the table's eye to it. It shows on both
screens at once, without Send, and is never saved. Players see it only where they could see a Token there: never on a
hidden or Fogged Token or point, and not while the open Map is not the shown one.
_Avoid_: Highlight, flash, beacon

**Path**:
The route the DM plans for a Token, waypoint by waypoint, measured in feet with every second diagonal Square counting 10 ft. On the next Send, players see the Token travel along it (ADR-0026).
_Avoid_: Route, trail, movement line

**Ruler**:
A straight line the DM drags over the Map to measure the distance between two points in feet, with every second
diagonal Square counting 10 ft, as for a Path, and a started Square counting as a whole one. Each end is at a Square's
centre, corner or edge midpoint, or Off-Grid. It shows on both screens at once, without Send and over Fog, stays until
the DM takes it off or measures again, and is never saved.
_Avoid_: Measure tool, measuring tape, distance line

**Stack picker**:
The small list that opens on the DM View to choose which thing a click meant: when a click lands on more than one Token, or on more than one Effect Marker where it picks markers (an Alt+click, or a click with no Token under it). A click on one Token over Effect Markers selects the Token. It lists every Token and Effect Marker under the click: Tokens first on a plain click, Effect Markers first on an Alt+click.
_Avoid_: Menu, popup, chooser

## Vault

**Vault**:
Everything the DM keeps, in one place in the app: the Library, shared by all Projects, and the Notes of the open
Project's Notes folder. It is not a folder of its own: the two stay separate on disk. Without a Notes folder it still
holds the Library.
_Avoid_: Library (which is only the shared part), Obsidian vault (which can be a Notes folder), compendium

**Vault window**:
The one window over the Map that lists the Vault in sections, Notes first; the app calls it the Vault. Behind a line stand
what the others are made with: Feature Templates, Marker Textures, and the Library's import and export. A row opens its
item in an Item window; a new one, by the + beside the search, opens its editor in one; a Stat Block or Spell is placed from its row, and a Note, image or Story Board is pinned from its row there (see **Notes tree**). Its search is over
the section that shows, or over everything in All, the best match of the name first, Notes by name or folder; a search in All shows the first few of each kind, and the rest on request. While
the DM places something it fades with the Item windows, and clicks go through them to the Map. Esc closes it after the
Reading window. It folds to its title bar by a button there, and on a DM View under 1600 px wide by itself when an item
opens from it; that item opens right under the bar.
_Avoid_: Library drawer (its old place), Library (which is only the shared part), browser, sidebar

## Library

**Library**:
The DM's collection of Stat Blocks, Spells, Lair Actions, Custom Conditions, Feature Templates and Marker Textures, the shared part of the Vault, kept in one folder outside any Project: a `library.json` in the Library Schema plus its images. It is shared by all Projects, and the app remembers where it is.
_Avoid_: Vault (which also holds the Notes), bestiary, compendium, database, monster list

**Resolve duplicates**:
The window that asks about what has the name of a Library item but says something else: the Stat Blocks and Lair Actions of a Project just opened, or the spells of a Character Sheet just imported. It shows both versions side by side, and for each the DM picks Keep both, Skip or Replace the Library's (ADR-0036, ADR-0041).
_Avoid_: Conflict, merge, clash window

**Library Schema**:
DnD Splitter's own versioned JSON format for the Library. Other formats, such as 5etools, Open5e and Improved Initiative, are converted to and from it.
_Avoid_: Library format, import format

**Stat Block**:
One kind of monster or NPC in the Library: its name, size, AC, HP, speed, optional colour and Token Image, and free-text rules. Placing a Token copies its Stat Block into the Project; each Token keeps the copy it was placed with, and Tokens placed from the same unchanged Stat Block share one copy.
_Avoid_: Creature, monster entry, template (that is a Feature Template)

**Feature**:
One named entry in a section of a Stat Block, such as a trait, an action, a bonus action, a reaction, a legendary action
or a lair action: its name and text, and optionally its area and its Feature Template.
_Avoid_: Ability (that is Str, Dex and so on), entry, power

**Feature Template**:
A Feature's wording with placeholders, such as `{atk:dex}` or `{dmg:1d6+str}`, that the app fills in from a Stat
Block's ability scores, challenge and name, and fills in again when they change (ADR-0019). Some are worked out from the
Features already in the Library, others are written by the DM and kept in the Library. A Stat Block keeps its own copy
of each one it uses.
_Avoid_: Ability template, macro, linked ability

**Creature Type**:
One of the 14 5e creature types, read from a Stat Block's type line, or "Other" when it names none. A swarm has the type of what it is a swarm of (ADR-0023).
_Avoid_: Monster type, category, kind

**Library filters**:
The Filters panel under the search over the Stat Blocks, in the Vault window: Creature Type, CR range, size and Source. Picks within one filter are OR, filters together are AND. They last until the app restarts (ADR-0023). The Vault's section All does not follow them. The Spells have the like, by whether they have an area, level, Shape, damage type, Source and Concentration: the Spells filters.
_Avoid_: Facets, tags

**Identical Stat Block**:
Two Stat Blocks that describe the same monster: equal once their id, Source and Token Image are left out. An import skips an entry identical to a Stat Block already in the Library and reports it as "Already in the Library"; a same-named entry that is not identical is added as a copy (ADR-0020).
_Avoid_: Duplicate (a duplicate is a copy the DM makes on purpose), same name

**Source**:
Where a Stat Block or Spell came from, as free text on it, such as "SRD 5.1 · CC-BY-4.0, via Open5e" or "Monster Manual p. 166". Filled by imports when the format says, editable by the DM, and ignored when deciding whether two Stat Blocks, or two Spells, are identical (ADR-0020, ADR-0021, ADR-0028). The Spell search shows it after the name when two Spells share one. The Library filters group it by the part before the first " · " (ADR-0023). A Stat Block or Lair Actions added to the Library from a Project has "Project · <the Project's name>" (ADR-0036).
_Avoid_: Origin (that is an Effect Marker's point), book, document (for the field)

**Spell**:
A named spell the DM can find with the Spell search: a built-in SRD 5.1 one, or one kept in the Library, made by the DM or imported, with its Source. It may hold its level, casting time, range, save, duration and text. One with an area can be placed as an Effect Marker; one without is only there to read (ADR-0041). A Library Spell with the same name as an SRD spell replaces it; two Library Spells may share a name when their Sources differ.
_Avoid_: Custom effect, preset, template

**Base version**:
A spell as it is without any PC's features, such as a range of 120 ft. It is what the Library holds, and what a PC's Character Sheet is compared with (ADR-0041). See **PC's version**.
_Avoid_: Default, original, unaltered spell

## Effects

**Effect Marker**:
A 5e area-of-effect shape (sphere, cone, line, cube) the DM places on the Map, shown on both screens unless hidden from players. It is strongest at its edge and fades inward. Every change reaches the Table View window as it happens, without a Send, so players can watch it being placed.
_Avoid_: Area marker, template, AoE (to keep it distinct from Area)

**Placer**:
The ghostly shape both screens show in place of a new Effect Marker while the DM aims it or drags it out: its shape, size and place, with a solid edge and drifting mist in the Theme's colour for it, without the marker's own colour or Marker Texture. The mist stands still while Animations are off. On the click or release it goes and the real marker grows in; cancelling just takes it away.
_Avoid_: Preview, ghost, template

**Marker Texture**:
The animated texture drawn as an Effect Marker's outline, on both screens, while Animations are on: the one its Spell
has, else the one for its damage type, else none (a plain line). There are ten built-in ones: Fire, Cold, Lightning,
Acid, Necrotic, Radiant, Poison, Psychic, Darkness and Smoke. In the Vault the DM chooses any of them for a damage type or for one Spell,
in its original colour or one of their own, or uploads one. A damage type's upload is kept while a built-in one is chosen, to choose again. A default the DM puts back is a choice as well: an
older Project does not change it. The built-in Spells Darkness and Fog Cloud have Darkness and Smoke of their own. A built-in one reaches from the edge of the marker's area outward; an uploaded one lies over that
edge. An Effect Marker nobody coloured is filled with its built-in texture's picked
colour; a colour picked for the marker wins. When placed, the marker grows from its Origin to full size.
_Avoid_: Spell effect, animation, skin

**Origin**:
The point an Effect Marker is measured from: the centre of a sphere, the tip of a cone, the start of a line, the face-centre of a cube.
_Avoid_: Anchor, pivot

**Spell search**:
The fuzzy search in the Vault window's Spells section, over every Spell, built-in and the Library's own, with the Spells filters. Of equal matches those with an area come first. Enter places the top one, or opens it when it has no area. Placing a Spell from it starts placing its Effect Marker, from the selected Token or, in Combat, from the Token whose turn it is (ADR-0031). Search all (Ctrl+Space) finds Spells by name only, and places them the same way.
_Avoid_: Spell picker, spell browser, quick find

**Recent Spells**:
The Spells most recently placed from the Spell search, a row of the Vault window or Search all, most recent first, kept per Project (at most 10). With the Spell search empty, they are listed first.
_Avoid_: History, favourites

## Combat

**Combat**:
The stretch between Start combat and End combat, while the Combat Tracker shows the turn order and the Turn Order Strip
is on the Table View window. Tracker changes reach players live, without Send (ADR-0013, ADR-0015).
_Avoid_: Encounter, fight mode

**Combatant**:
A monster, PC or Lair in the turn order. A monster Combatant links to its Token and may belong to a Group. A PC
Combatant is a name and, if the DM imported one, a Character Sheet, kept in the Project between fights.
_Avoid_: Creature, entity, unit

**Character Sheet**:
A copy of what a player's More Purple More Better sheet holds (stats, saves, skills, attacks, features and spells),
attached to a PC so the DM can read it in its Details. The DM imports it from the sheet's PDF and imports it again
when the player levels up; the Charges spent and the spells the DM ticked as prepared stay. After each import the app asks which of its
spells to add to the Library, and remembers the answers with the PC. Players never see it here;
they keep their own sheets. It has no HP to track. Its sections fold to bars with a count; saves and attacks are open at first.
Open sheet shows all of it, unfolded and only to read, in an Item window that is kept open. In both a click on a spell opens the **PC's version** of it.
_Avoid_: Stat Block (which is a monster's), character, PC sheet

**Charge**:
One use of a limited-use feature or one spell slot on a Character Sheet, either left or spent. The DM spends and restores
Charges by hand, and a short or long rest restores those the sheet says come back then.
_Avoid_: Use, resource, spell point

**Combat options**:
What a PC can do in a fight, taken from its Character Sheet: its spell slots, actions, bonus actions and reactions, the
spells it can cast as one of those, and its other limited-use features. A spell the PC only could prepare is not among
them until the DM ticks it as prepared.
_Avoid_: Actions (which are only one part), abilities, moves

**PC's version**:
A spell as one PC casts it: the Library's base version, with the details that PC's features changed or the DM kept as the PC's own, such as a
range of 240 ft. It is worked out from the Library and the Character Sheet each time it is shown, never kept as a Spell (ADR-0041).
_Avoid_: Altered spell, override, sheet version

**Lair**:
The one Combatant at initiative 20 that lists the lair actions of every NPC in the fight that has them, plus any the DM
typed for the place itself or added from Lair Actions.
_Avoid_: Lair action entry, environment

**Lair Actions**:
A named list of lair actions kept in the Library, such as "Haunted Crypt", for the DM to add to the Lair of any
Project. Adding copies them into the Project, headed by the list's name; changing the list later never changes a
Project (ADR-0031). The Vault window's Lair Actions section also shows the lair actions on Stat Blocks.
_Avoid_: Lair (that is the Combatant), lair set, lair template, environment

**Round**:
One pass through the turn order, counted from 1 when Combat starts.
_Avoid_: Turn (which is one Combatant's part of a Round)

**Health Description**:
The word players see for a monster's HP: Healthy (90% or more), Hurt (below 90%), Bloodied (50% or less), Looking Rough
(20% or less) or Dead (0). PCs have none, and the DM can hide it per monster Token; the hiding lasts across Combats.
_Avoid_: HP bar, health status, Defeated

**Wounds**:
The scratches, blood and cracks drawn on a monster's Token, in or out of Combat, building up with its Health Description:
none while Healthy, scratches when Hurt, blood too when Bloodied, cracks too when Looking Rough, and the same under the
Dead cross. No two Tokens wear them alike, but a Token always looks the same at the same Health Description. Players see
them unless the DM hides that monster's Health Description: during Combat at once, outside Combat on Send.
_Avoid_: Damage marks, health status, battle damage

**Condition**:
One of the 15 5e conditions, a Custom Condition or a Tag, on a Combatant. It can end at the start or end of a chosen
Combatant's turn after a number of Rounds; until then it shows how many of those turns are left. Players see the 5e
conditions and Custom Conditions on the Combatants they can see, never Tags.
_Avoid_: Status, effect, buff

**Custom Condition**:
A Condition the DM names, with an optional one-line description, that players see. Once used it is kept for reuse in
every Project, and a Project carries the ones it uses. The DM can delete it from the Library; chips already on Combatants stay. The DM can give it a Condition Icon from an image.
_Avoid_: Custom status, homebrew condition

**Condition Icon**:
The small picture for one of a Combatant's Conditions, drawn on its Token and on its Turn Order Strip card, during Combat: there next to
the Condition's name, or on a waiting card with two or more as a square with the turns left. Each 5e condition has a built-in one, which the DM
can replace with an image; a Custom Condition has the image the DM uploaded for it, if any. Players see the Condition Icons of the 5e conditions and
Custom Conditions on Tokens they can see and on the Strip; a Tag never has one. On a Token it is a rounded square, never smaller than the
Condition Icon size the DM sets for the Project, a share of a Square.
_Avoid_: Condition marker, status icon, badge

**Tag**:
A one-off free-text note the DM puts on a Combatant as a Condition. Only the DM sees it, and it is not kept for reuse.
_Avoid_: Note, label, Custom Condition

**Concentrating**:
The mark on a Combatant that is holding a concentration spell, at most one at a time, optionally naming the spell and
ending like a Condition. Players see only that it is there. Damage to a Concentrating monster reminds the DM of the
Concentration save it calls for. Placing a concentration Spell from a caster during Combat sets it, naming the Spell.
A PC's Character Sheet sets it likewise, also for a concentration spell with nothing to place.
Its Token shows it as a ring around the Token on both screens.
_Avoid_: Concentration condition

**Turn Order Strip**:
The hand of cards on one physical edge of the Table Display, picked by the DM, that shows the turn order, Health
Descriptions and the Conditions players see while Combat is active. Each card is its side's colour, which tells PCs (each in its PC
colour, which the DM picks, else blue), enemies and Friendly monsters apart; below the name a monster's Health Description
fills the rest of its card in its own colour (ADR-0039). A Group's card has a chip in that colour per member players have
seen, and on its turn a row for each. Cards sit half off the screen and the active one slides out,
with its full width to itself, outlined in the Theme's turn ring colour with a point toward the Map. When they no longer
fit, all but the active one turn their text a quarter and stand out further, so that they can be narrow without covering
one another. Its text can
be flipped to face the other side of the table, and its Strip size draws it up to 3× bigger on top of Table Scale. It
stays on that edge when the Table View rotates.
_Avoid_: Initiative bar, sidebar

**Friendly**:
A monster Combatant, or a whole Group, fighting on the players' side. Players see it marked as such on the Turn Order
Strip.
_Avoid_: Ally, neutral, companion

**Combat Tracker**:
The list at the top of the Combat column on the DM View, with a row for every Token and PC, at all times. During Combat it
is the turn order, with the Round in its header and Previous and Next turn at its foot (ADR-0015, ADR-0033, ADR-0038).
A row is one line with initiative, name, AC and HP; under it a monster has its six saves and its reaction.
Closed during Combat, it leaves the Turn bar.
_Avoid_: Tracker Bar, initiative list, Tokens list

**Turn box**:
The box under the Combat Tracker in the Combat column during Combat that shows what the DM can do this turn: the active
Combatant with its Conditions, its Actions and Traits, one line each, or for a PC its Combat options, and every Legendary and Lair action,
one line each. Traits, Legendary and Lair fold to a bar with their count; the DM opens them, and Legendary opens by itself
on a turn without Actions or Combat options, Lair on the Lair's turn. While something is selected it shares its place
with the Details, each in a tab; a turn change changes neither the selection nor the open tab (ADR-0024, ADR-0038).
_Avoid_: Turn banner, turn card, action bar

**Turn bar**:
The small bar at the top of the Combat column during Combat while the Combat Tracker is closed: whose turn it is, Previous
and Next turn, and a button that opens the tracker. The Turn box is closed with the tracker; the Details still open, under
the bar (ADR-0038).
_Avoid_: Mini tracker, turn banner

**Combat column**:
The one panel on the left of the DM View: the Combat Tracker, and under it the Turn box or the Details,
during Combat in two tabs while there are both. With the Combat
Tracker closed it holds the Details of what is selected, under the Turn bar during Combat, and goes when there is neither.
The DM drags its right edge, from 280 px until just before the Hotbar (ADR-0038).
_Avoid_: Left panel, sidebar

**Details**:
The part of the Combat column for the selected Token or Combatant: its full Stat Block, or a PC's Character Sheet, and the
controls a row has no room for. During Combat it has a tab beside the turn's until the DM deselects, and folds the name,
colour, hide, delete and move to a bar (ADR-0038).
_Avoid_: Detail window (the window it replaced), selection panel, Combatant panel, expanded row

**Start combat screen**:
The dialog Start combat opens: who takes part, initiatives sorted highest first (monsters pre-rolled, PCs typed, the
Lair at 20), Groups, and Add PC. Rows can be dragged to change the order (ADR-0015, ADR-0016, ADR-0018).
_Avoid_: Initiative dialog, setup screen

**Group**:
Monster Combatants the DM joined by hand to share one initiative roll and one card on the Turn Order Strip. Each member
still takes its own turn, one after the other. Groups end with Combat.
_Avoid_: Pack, squad, grouped turn

**Grip**:
The ⋮⋮ handle at the start of a row or Group header on the Start combat screen and in the Combat Tracker; the only
place a drag starts. A drag changes the order, never an initiative, and joins or leaves a Group by where the row lands
(ADR-0018).
_Avoid_: Drag handle, handle

## Notes

**Notes folder**:
The folder of Markdown files, with any subfolders, that a Project keeps its Notes in. Each Project remembers its own; a
new Project starts with the last one used. An Obsidian vault can be a Notes folder.
_Avoid_: Vault (which also holds the Library), notebook, wiki

**Note**:
One Markdown file in the Notes folder. Notes link to each other by name; renaming or moving a Note in the app updates
those links. Players never see a Note unless the DM shows it as a Handout.
_Avoid_: Page, document, entry

**Notes tree**:
The Vault window's Notes section: the Notes folder's files and subfolders, which the DM opens, makes, renames, moves,
deletes and adds there, with an Undo of its own for each Notes folder until the app quits. A folder's count is of every Note and other file in it, subfolders too. A Note opens from it in an Item window, as one live view: it reads rendered and the
DM edits it in place. Pin on Map on its row, or dragging the row onto the Map, makes a Note Pin, also for an image or a Story Board.
_Avoid_: Notes drawer (its old place), Notes panel, sidebar, journal

**Embed**:
Another Note, or one heading's section of it, shown inside a Note as a framed, read-only block with the other Note's
name on top; written `![[Note]]` or `![[Note#Heading]]`. Editing happens in the other Note.
_Avoid_: Transclusion, include

**Link preview**:
The card that shows a linked Note, or its section, when the DM rests the pointer on a link in a Note. For a Note with
properties (such as an item in a folder of item Notes) it shows them and the first paragraph. Never shown to players.
_Avoid_: Tooltip, hover card

**Library reference**:
A link in a Note to a Stat Block, Spell, Lair Actions or Condition in the Library, written `[[@Name]]` (with the kind
added when two items share a name, as in `[[@Fireball (Spell)]]`). Written `![[@Name]]` it shows the item's card in the
Note.
_Avoid_: Library link, mention

**Story Board**:
A file in the Notes folder on which the DM lays out the story by hand: cards with a Note, an image, a short text or a web
page, joined by lines that can carry a text. It opens in an Item window of its own that is always kept open, and can fill
the DM View. Cards come from the tool column at its left, from its right-click menu, or dragged from the Vault. The DM types in a card where it lies: in its Note itself, or in the text on the card. Each change is saved at once, and the board has an Undo of its own until its window closes;
what is typed in a Note is not in it. Only the DM sees it; a Note Pin can pin it to a Map.
_Avoid_: Mind map (a Map is a battlemap), canvas, graph, whiteboard

**Frame**:
A titled box on a Story Board around the cards that belong together, such as a chapter or a place. A card dragged into it
is in it and moves with it until it is dragged out again; deleting the Frame leaves its cards where they are.
_Avoid_: Group (which is for Combat), section, container

**Note Pin**:
A Note, image or Story Board from the Notes folder placed at a spot on a Map, drawn as a slip of paper with a folded corner. Only the DM sees it; the file itself stays in the
Notes folder. One file can be pinned more than once. The DM can show a Note's or an image's pin to players as a Handout, a Story Board's never.
_Avoid_: Marker (which is for Effect Markers), bookmark

**Item window**:
A floating window on the DM View that shows one item of the Vault, a Note, Stat Block, Spell, Lair Actions, Condition, Feature Template or
Marker Texture, and edits it there. It can also show a PC's Character Sheet, only to read, which is no item of the Vault. A row of the Vault window,
a Note Pin, Search all, a Library reference or, for a Character Sheet, Open sheet in the PC's Details opens it. It is either the Reading window or kept open;
an item is open in one window at a time. A new one opens right under the Vault window when that folded for it, else in a free spot, as near as can be to an open Vault window, where it covers no other window, the Vault window or a fixed panel,
smaller if needed; only when nothing fits does it overlap. It always shows whole in the DM View, below the Dock.
A Story Board's is large and always kept open, and can fill the DM View (full screen): it then covers the Map and every panel, and the Vault window and the other Item windows lie on it.
_Avoid_: Note window (its old name), popup, pinned window

**Reading window**:
The one Item window that the next opened item replaces, at the same place and size; Back goes to the Notes read in it before. Keep open turns it into a window that
stays, as do unsaved edits, and the next item then opens in a new Reading window. Esc on the Map closes it, never a window
that is kept open.
_Avoid_: Preview, pinned window (a pin is a Note Pin on the Map)

**Window arrangement**:
The Vault window and the Item windows as the DM has them: what each shows, its place, size and order, which are kept
open, and whether the Vault window is open or folded and at which section. Of each Story Board it also has the spot in the middle of the window and the zoom, and where
it was left after it closed, for as long as its file is there. Full screen is no part of it. It is saved with the Project and comes back with
it, but it is no change of the Project: no Undo, no Unsent Change, and players never see it. A window whose Notes folder or
Library can't be found is not shown until that is back; one whose item is gone is left out, and so is a new item until the DM saves it.
_Avoid_: Layout, workspace, session, panel widths (which are kept per computer)

**Handout**:
What the players see of a Note Pin the DM shows: a card with the Note or image on the Table View window, at its own spot
on the Map, starting at its pin, turned like the Token Labels. It changes through Send and is saved with the Project.
_Avoid_: Reveal (which is for Areas), share, popup

**Notion import**:
Copying a Notion "Markdown & CSV" export into a subfolder of the Notes folder, as Notes. Each Note remembers the Notion
page it came from. Importing the same pages again writes to the same subfolder: a Note changed only in Notion is
updated, one changed only by the DM is kept, and one changed on both sides is listed for the DM to keep, replace or keep
both. There is no live link to Notion.
_Avoid_: Notion sync, Notion integration
