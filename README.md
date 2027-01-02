# DnD Splitter

A two-screen battlemap for in-person D&D. The DM controls the Map in the **DM View**. A monitor laid flat on the
table runs the **Table View**, which shows only the revealed Areas at **Table Scale**, one Square per inch, so
physical minis fit the Grid. See `GLOSSARY.md` for vocabulary and `docs/adr/` for key decisions.

## Using it

The Map fills the DM View's window, and the panels lie over it, never over each other; opening one never moves the Map.
Drag a panel's inner edge to make it wider or narrower, as far as the others leave room. The Hotbar at the
bottom centre holds undo and redo, then the tools. The options of the tool in hand show right above it, or the controls
of the Effect Marker you just selected. The Dock at the top right has a button for On this Map (the lists of Areas and Effect
Markers), the Combat Tracker, Vault, Settings, File and Help. On this Map opens
under it, and so do the details of the Area you select, until you deselect it. Settings and File
open over them, one at a time; Esc or a click anywhere outside closes only that. Settings has a page for the Table View, the
Appearance, the folders, updates and the guided tour. The Combat column on
the left holds the Combat Tracker, with the Details of the selected Token or PC under it, or during Combat whose turn it
is; closed during Combat, it leaves a small bar with whose turn it is and Next turn. It can be as wide as the room beside
the Hotbar, so that whole names and action lines fit. The Map tabs are right of it. The Send box at the bottom right holds Revert,
Send and the Table Zoom, amber when it is not 1×. Hover an icon to see its name,
shortcut and how to use it. The **Help** button (? icon) at the end of the Dock, or the `?` key, lists every shortcut and mouse control; Esc, `?` again or a click outside closes it.

1. Open **File** (folder icon in the Dock) and use **Import Map…** to load a PNG or JPG, or a Dungeondraft `.dd2vtt`
   file. The app reads the Grid Calibration from a `.dd2vtt` file. Then pick where to save the Project. The app
   autosaves everything to that `.dndsplit` file and reopens the last Project on launch. File also has
   **New Project**, **Open…**, **Open sample** and **Save as…**.
2. Fit the Grid: open the ▾ menu on the Map's tab (or right-click the tab) and pick **Calibrate…**. Its options show
   above the Hotbar; Esc goes back to Select. There are three ways to do it:
   - Type the battlemap's size in Squares, such as 21 × 27, and press **Fit Grid**. The larger number goes on the
     image's longer side.
   - Type the pixels per Square and the offset in the tool's options.
   - Click two Grid corners on the Map, enter how many Squares apart they are, and press **Apply**.

   To build a Map from several images, use **Add Map Piece…** in File, or **Map Pieces…** in the same tab
   menu. Drag a Map Piece to move it in whole Squares, right-click it to turn it 90° clockwise (while dragging it too),
   and press Delete to remove it.
3. Draw Areas with **Polygon** (P) or **Rectangle** (B). **Edit corners** (E) moves the corners of the selected
   Area. Corners snap to the Grid. To place a corner Off-Grid, Shift-click it while drawing a Polygon, or Shift-drag
   it in Edit corners. Right-click or Backspace removes the last Polygon corner. If one Area is selected, new
   Shapes join it. Otherwise each new Shape makes a new Area. New Areas start hidden. A hidden Area's outline has small
   ticks on the side it hides, and an Inverse Area's outline is dashed.
4. In play, double-click an Area to reveal or hide it with the **Select** tool (S, the default). A single click only
   selects. Shift-click selects several Areas so you can reveal them together from the panel under the Dock. Drag empty space
   to pan.
   On a Map with lots of cover, clear Fog by hand instead with the **Fog** tool (F): drag a Grid-snapped rectangle,
   or press F again for the round **Fog brush** (drag to paint, click for one circle, `[` and `]` for its size).
   Shift+drag brushes Fog back over these **Clearings**; it never fogs a revealed Area. **Fog everything** in the
   tool's options removes them all. Clearings wait for Send like Reveal State.
   Both screens draw a **Fog Edge** along Areas and Clearings, always inside what is revealed. Each Map has its own:
   **Fog Edge and Backdrop…** in **Settings**, Table View, opens a menu over the Map to pick its style (Plain, Ragged,
   Curling mist or Tendrils), softness, reach, speed and density, and the Backdrop colour. It waits for Send too.
5. Move the Table View rectangle with the **Table View** tool (V) or the arrow keys. Rotate it in the Table View
   tool's options above the Hotbar. Set the Table Display's diagonal in inches or cm in **Settings** (the gear in the
   Dock), Table View. The default is 58 cm, about 23 inches. The app detects the Table Display's resolution in physical
   panel pixels, ignoring the OS display scaling. Type another resolution to override it, or press **Use detected** to
   go back. When the Table View window is Windowed, the app uses the typed resolution. These settings apply at once.
6. Place Effect Markers with the **Sphere**, **Cone**, **Line** and **Cube** tools. M cycles through them. Drag from
   the Origin. The drag's length sets the size and its direction sets the rotation. Hold Shift to place the marker
   Off-Grid with free rotation. A click places a marker at the default size. To edit a marker, select it and use the
   box above the Hotbar. You can also:
   - drag it to move it, holding Shift to move it Off-Grid,
   - drag the handle at its far end, or a sphere's edge, to resize it and turn it about its Origin,
   - turn it with the ↺ and ↻ buttons or the degrees field in its box,
   - press Delete to remove it. Backspace also removes it, unless you are drawing a Polygon.

   Effect Markers reach the Table View window as you change them, without a Send, and fade in and out as they appear and
   disappear. Players see a drag while it happens, and pressing Esc mid-drag restores their screen. While you aim a
   new marker, both screens show it as drifting mist with a solid edge, in the Theme's colour for it; its own colour comes
   once you place it. Turn on **Hidden from players** to prepare a marker out of sight.

   A placed marker grows in from its Origin; a line or cube stretches out from that side at full width. One from a spell or
   action that deals fire, cold, lightning, acid, necrotic, radiant, poison or psychic damage has that as its moving
   outline: flames, ice crystals, bolts, slime, fog and so on, drawn from the edge of its area outward, so the edge is where the area ends.
   The outline is narrower on small markers, such as a 5 ft wide line, to leave the Squares beside them in sight.
   **Animations** in Settings, Table View, turns both off, and stills the mist, on both screens at once.

   To change the outlines, open **Marker Textures** in the Vault and click a damage type. Each can have any of the ten built-in ones,
   Darkness and Smoke included, or a plain line where that is its default. Its colour field repaints it, for green or blue
   fire: dark parts stay dark and the brightest stay white, and **Original** brings its own colours back. The preview shows
   a colour while you pick it; markers on both screens change once you close the picker. A marker still in its default
   colour is filled with the picked colour too, so blue fire has a blue fill, also with Animations off; one you gave another
   colour keeps that, until you press **Use the default colour** beside it. To use your own art, press
   **Upload…** on a damage type: pick a PNG sprite sheet with its frames in one row or one column (or a single picture for
   a still), type how many frames it has, check the preview and press **Save**. An upload keeps its own colours. It
   stays in the list as **Your upload** while you use a built-in texture, so you can choose it again; a new upload replaces
   it. ↺ goes back to the damage type's default and deletes the upload. The default then stays, also when you open an
   older Project that had another texture.

   A Spell can have a texture of its own, which wins over its damage type's: edit it and set **Texture** to **Built-in**,
   for one of the ten in any colour, or to **Own** for an upload. **From damage type** takes it off again, for older
   Projects too. The built-in
   Spells Darkness and Fog Cloud come with the Darkness and Smoke textures; as with any built-in Spell, editing one makes
   a copy in your Library, which starts with that texture and is used for the markers you place from then on. A
   Project carries the textures and colours it uses to another computer.
7. Measure a distance with the **Ruler** (R): drag from one point to another. Each end snaps to the nearest Square centre,
   corner or edge midpoint. Both screens show the line and its length in feet at once, over Fog too, with a bar every
   15 ft; every second diagonal Square counts 10 ft, and a started Square counts whole. Hold Shift to measure Off-Grid,
   in a straight line to 0.1 ft. Then you are back in Select: drag an end or the line to change the Ruler, and
   press Delete, Esc or its ✕ to remove it. There is one at a time, and it is never saved.
8. In Settings, Table View, pick the Table Display or Windowed. Then press **Show and Send** in the Send box: the Table View
   window opens with the Map you have open, under Fog wherever you revealed nothing. From then on press **Send to
   table** whenever players should see your changes. Apart from Effect Markers, the Ruler, Pings, Combat and
   the Theme, the Table View window changes only on Send. After you hide it, **Show Table View** is in Send's place and opens it with the last Send.
   **Show Table View** in Settings never Sends: before the first Send it opens a black window, to put it on the right monitor. The window goes black again when
   you open a Project or import a Map. Effect Markers come back once the next Map is shown. The Send box counts your Unsent Changes; point at the
   count to read what they are. Above it stands in amber when Send switches players to another Map, or when players are
   still off Table Scale. The Areas list tags Areas that players can't see yet as *unsent*. **Revert** puts your
   screen back to what players see and leaves Effect Markers as they are.

9. **Vault** (vault icon in the Dock, or L) opens a window over the Map with your Notes and all your Stat Blocks, Spells, Lair Actions
   and Conditions. Search the section you are in, or everything in All (which shows the first few of each kind, and the rest with **Show more**), and narrow the Stat Blocks and Spells with
   **Filters**. Click a row to read it, press **Place** and click the Map, or drag a Stat Block's row onto the Map. A Spell
   without an area has no **Place**: it is there to read, with its level, casting time, range and save. In a
   window under 1600 px wide the Vault folds to its title bar when you open an item; its fold button, or L, unfolds it.
   The Vault and all open Item windows, such as a Note's or a PC's Character Sheet, are saved in the Project, and are back when you open it, also on another computer.
   **Notes** (J opens the Vault there) shows this Project's Notes folder, a folder of Markdown files such as an Obsidian vault: click a Note to read
   and edit it, and pin it, an image or a Story Board to a spot on the Map with **Pin on Map** or by dragging it there. Each folder shows how many Notes and files are in it. Right-click for New Note, New Story Board, Rename, Move to…,
   Delete, Add files here… and Import from Notion…. Only you see Notes and their pins, until you show one to players. A Story Board is never shown to them.
   **New Story Board** makes one: a large board on which you drag Notes and images from the Vault and arrange them. Double-click an empty spot to write a text there,
   or a Note's card to type in the Note itself. Each change is saved at once, in a `.canvas` file that Obsidian opens too.
   It can fill the whole DM View (**Full screen**, or double-click its title bar), and opens again where you left it.

   All but the Notes are your **Library**, which every Project shares. On first use it holds a sample of SRD 5.1 creatures. A
   monster or NPC opens as its Stat Block, laid out in sections: ability scores, details, traits, actions, reactions and
   legendary actions. The **+** beside the search makes a new item of the section you are in: its editor opens in a window of
   its own, and once you save it, its card shows there and its row in the list. **Edit**, **Duplicate** and the bin on a card change what is
   there; Tokens already placed keep their copy. Behind the line stand the Feature Templates, which fill a Feature's numbers in from a Stat Block; the Marker Textures; and **Import
   and export**: import from Open5e, 5etools or Improved Initiative, and export everything or only the Stat Blocks you tick with **Choose Stat Blocks**.

   **Choose Library folder** in Import and export, or **Choose…** in Settings, Folders, picks another Library folder; the app remembers it. Edit
   `library.json` in that folder by hand (see [docs/library-schema.md](docs/library-schema.md)), then press **Reload** beside the search. An image given as a web URL is
   downloaded, shrunk to 512 px and stored as WebP in the folder's `images/`, so the Library works offline.
10. During Combat, put a Condition on a Combatant with the **+** on its Combat Tracker row, or **+ Condition…** in its
    Details. The Conditions box lists Concentrating, the 15 5e conditions, your Custom Conditions and the
    Combatant's Tags; type to filter it. Text that matches none is offered as a Tag (DM only) first, then as a new
    Custom Condition, which the Library keeps with its optional description. Pick how long it lasts, then press
    **Put on** or Enter. Choosing one already on takes it off; choosing Concentrating again replaces its mark.
11. Do your players use More Purple More Better character sheets? Select a PC in the Combat Tracker and press **Import
    sheet…** in its Details, or press **PC from sheet…** under Add PC to make a PC from the PDF; during Combat that
    PC joins it, with the cursor in its initiative box. Players never see any of it. The Details then show the PC's
    Combat options first, in and out of Combat, and the rest of the Character Sheet below them: its saves and attacks open,
    and Skills, Class features, Feats and Spells each a bar that opens on a click. **Open sheet** shows the whole Character
    Sheet in a window over the Map, every part open and only to read, until you close it; click a spell in either to open it. On the PC's turn
    the Turn box under the Combat Tracker shows the same Combat options, above any Legendary and Lair actions.
    - **Its spells and the Library.** After an import the app asks which of the sheet's spells to add to the Library, and which of the Library's to
      fill in with details they lack, such as a range; all are ticked. **Add** adds the ticked ones, **Add none** adds nothing, and about neither
      it asks again. Then **Resolve duplicates** shows the spells that the sheet and the Library give otherwise, such as another range, side by side: **Keep both**
      leaves the Library as it is and lets this PC keep the sheet's, **Skip** gives the PC the Library's, and **Replace the Library's** changes the Library.
      **Set all to** gives every one of them the first or the second, before you change a few and press Apply.
      Nothing is added or changed before you say so. Close a window to decide later: the next import of that sheet asks again.
    - **Charges.** The Combat options are the PC's spell slots, actions, bonus actions, reactions and other limited-use
      features, each with its Charges and when they come back. Up to 6 Charges are round pips: click one to spend, click the
      last filled one to restore it. More than 6 are a number of what is left, with − and + and a box to type in. Spent
      Charges stay with the PC in the Project, between Combats and after a Re-import.
    - **Rests.** **Short rest** and **Long rest** below the Combat options restore the Charges the sheet says come back then,
      a long rest every spell slot too. A short rest restores spell slots only for a PC with no slots but a warlock's;
      re-import a warlock's sheet that you imported before the app had rests. Anything else, such as a feature that comes back
      at dawn, you restore by hand, and prepared spells stay ticked. Outside Combat, the tent in the Combat Tracker's header
      rests all PCs at once, as one Undo step.
    - **Spells.** The PC's spells are small buttons by level under their casting time; click one for its range, save, duration
      and text, and again (or press Esc) to close it. You read each as that PC casts it: as your Library has the spell, so an edit
      there shows at once, with what the PC's own features changed and why beside it, such as "300 ft · Spell Sniper". Where the
      sheet names no feature it says "this PC". Spells that take a minute or longer are not among the buttons, nor are those the PC
      only could prepare until you tick them: open **Spells**, then **Can prepare**, and tick the box before what the player
      prepared today. The Project keeps the ticks between Combats, and a Re-import keeps those of spells still on the list. When
      neither the sheet nor the Library gives a casting time for a spell, the Combat options say one is missing.
    - **Place.** A spell that is built in or in your Library also has a crosshair, **Place**: its area follows the mouse until
      you click, whichever Token is selected, and Esc goes back to the tool you had. Turn a cone or line afterwards by the
      handle at its end. Placing spends no spell slot.
    - **Concentrating.** During Combat, placing a concentration Spell marks the PC as Concentrating on it; a spell without a
      Place button, such as Bless, has **Concentrate** among its details, which does the same. The mark replaces the one
      before, and ends by itself after a duration in rounds or minutes. The Combat Tracker then offers to remove the Effect
      Markers the PC placed for it.
    - **Re-import.** The Project keeps a copy of the sheet, so it works without the PDF. When the PDF changed since, the Details
      say so; **Re-import** reads it again. A PDF on another computer is not checked for changes: the Details say that too,
      and Re-import asks for the file. A sheet imported before the app read all of this says that a Re-import fills in the
      rest.

**Enter** Sends, the same as the **Send to table** button, unless you are typing in a field, a dialog is open or the Table
View window is hidden. While you draw a Polygon, Enter finishes it instead if it has at least 3 corners, and does nothing otherwise. Enter also
does nothing mid-drag or between Grid calibration clicks. So after drawing, the first Enter finishes the Polygon and
the second one Sends.

Ctrl+Z and Ctrl+Shift+Z undo and redo prep edits and Revert. Undo never takes back a reveal.

The Table View window starts Hidden. Pick the Table Display in Settings, Table View. **Identify** flashes each
monitor's number in its top-left corner to help you choose. The app remembers your choice. **Show Table View** and
**Show and Send** open the window Fullscreen on the Table Display, or Windowed next to the DM View. Picking another Table Display while the window
is shown moves it there. Escape on a Fullscreen Table View window switches it to Windowed. Players keep the Map meanwhile.

**Appearance** in Settings picks the Theme: Default, Dark, Light, Parchment or High contrast. It colours the DM
View and, on both screens at once, what is drawn on the Map. A first
start is in Default, and an update from v1.3.0 or older moves you from Dark to Default once; pick Dark again and it stays.
**Customise** makes a copy to edit: four main colours, and the rest under **On the Map** and **All colours**, which fold
open. While you pick a colour only the DM View follows; players see the colour you end on, once you close the picker.
**Export…** and **Import…** share a Theme as a `.theme.json` file; colours
missing from a file are Dark's. The Theme is kept on this computer, not in the Project.

**Folders** in Settings shows where your Library and this Project's Notes are. **Choose…** picks another folder, and **Open
folder** shows it in your computer's file browser. **Updates** sets whether the app looks for a newer version when it starts,
or only when you press **Check now**. **Guided tour** starts the tour again, as Help does.

## Development

Needs Node 18+.

```sh
npm install
npm start            # run the app; builds it first when something changed
npm run dev          # run with hot reload
npm test             # unit tests (Vitest)
npm run typecheck
npm run lint         # ESLint (needs Node 20+)
npm run test:e2e     # builds, then the whole Playwright Electron suite
npm run test:e2e:core  # about a minute: the tests that show the app still works, on a hidden screen
npm run measure:start  # how long the app takes to start, on a copy of your last Project (docs/research/load-times.md)
npm run dist:linux   # AppImage in release/
npm run dist:win     # NSIS installer in release/ (build on Windows)
```

**On game night**, use `npm start` or the released app. `npm start` opens the app right away when nothing changed since the
last build. After a pull, an edit or an install it builds first, and says so and why in the terminal. When the build fails it
stops there, so you never play with an older version without knowing. `npm run dev` is for working on the code.

To give the app arguments, put them behind `--`: `npm start -- --ozone-platform=wayland`.

`dist:*` never publishes. On Windows, `dist:win` needs Developer Mode or an admin shell, because electron-builder
extracts an archive that holds symlinks. The logo as supplied is `build/logo.png`; after changing it, run
`npm run icons` to make `build/icon.png` (Linux) and `build/icon.ico` (Windows) from it.

### Pull requests

`.github/workflows/pr.yml` runs lint, typecheck, the unit tests and the full e2e suite on every push to a PR.

### Releasing

```sh
npm version X.Y.Z && git push --follow-tags
```

The `v*` tag starts `.github/workflows/release.yml`. It fails if the tag differs from `package.json`'s version, then
builds the AppImage and the Windows installer on GitHub-hosted runners. It attaches them, with the auto-update files
(`latest.yml`, `latest-linux.yml`, `.blockmap`), to a draft Release with generated notes. Review the draft on GitHub
and publish it.

Code layout:

- `src/core/` is the Session core, written in plain TypeScript with no Electron, DOM or PixiJS. It takes commands,
  produces the DM View and Table View models, and saves and loads `.dndsplit` files. Most behaviour tests live
  here.
- `src/main/` is the Electron main process. It owns the Session, the windows and the tray icon, picks the Table Display,
  autosaves, and sends the models to both windows over IPC.
- `src/preload/` holds the `window.dndSplitter` bridge.
- `src/renderer/` holds the DM View (React and PixiJS) and the display-only Table View window (PixiJS).

### Display backend on Linux

Electron picks Wayland or X11 before any app code runs, so whatever starts Electron has to make the choice. The rule
is in `scripts/electronDisplay.mjs`, for `npm start` (`scripts/start.mjs`), `npm run dev` (`scripts/run-electron-vite.mjs`)
and the e2e tests. The AppImage starts through `scripts/linux-launcher.sh`, which holds the rule for the switches
once more in shell; a test compares the switches of the two. `scripts/after-pack.mjs` puts it in front of Electron when
electron-builder packs the app.

- Native Linux on a Wayland desktop, which is Ubuntu's default, runs through XWayland (`--ozone-platform=x11`).
  Under Wayland an app can't choose its monitor, so the Table View window couldn't go Fullscreen on the picked Table
  Display (ADR 0007). Pass `--ozone-platform=wayland` to the AppImage to stay on Wayland.
- WSL stays on Wayland. See the next section.
- The rule leaves X11 desktops, Windows and macOS alone.

### Running on WSL

Electron's X11 GPU path crashes on WSL with "X connection error received". `npm start`, `npm run dev` and the e2e
tests switch Electron to Wayland on WSL. To run Electron some other way on WSL, set `XDG_SESSION_TYPE=wayland` first.

By default, Electron on WSL also can't find the GPU, because there is no `/dev/dri`, and falls back to software
rendering at a few frames per second. So on WSL, `npm run dev`, `npm start` and the e2e tests also set
`GALLIUM_DRIVER=d3d12` and pass `--ignore-gpu-blocklist`, which renders through WSL's D3D12 driver. To try another
driver, set `GALLIUM_DRIVER` yourself; it is left alone.

With more than one GPU, add `MESA_D3D12_DEFAULT_ADAPTER_NAME=NVIDIA`, or part of your GPU's name, to pick one.

## Licence

DnD Splitter is under the MIT licence (`LICENSE`). The built-in spell areas come from the SRD 5.1 via
[5e-bits/5e-database](https://github.com/5e-bits/5e-database) (MIT; SRD content under the OGL 1.0a), and the sample
Library from the SRD 5.1 (CC-BY-4.0). The interface's icons are from [Phosphor](https://phosphoricons.com) (MIT) and
[Lucide](https://lucide.dev) (ISC). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); run
`node scripts/update-srd-spells.mjs` to regenerate the spell table.
