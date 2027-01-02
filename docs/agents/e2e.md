# E2E tests

The DM judges the app by what the screen shows. A test that only finds text stays green while the screen is broken: in
v1.2, green tests shipped a full-width light hover card, clipped search rows, missing Handout images and a 0 px icon.
So every UI test asserts the **looks** of what it changes, as well as its behaviour.

## What to run when

The full suite is too slow for the owner's PC, which all worktrees share, so it runs on GitHub, on every push to a PR.

| When | Run |
|---|---|
| While working | the spec in hand: `npm run test:e2e:hidden -- e2e/<name>.spec.ts` |
| Once, before opening the PR | `npm run test:e2e:core`, and the specs you touched or that cover the same screens |
| After opening the PR | nothing: wait for its pipeline (`.github/workflows/pr.yml`), which runs everything |
| The pipeline is red | only the failed specs; fix them and push |
| The owner asks for a full local run | `npm run test:e2e:parallel` |

- **The agent that opened the PR gets its pipeline green.** After three failed attempts it stops and tells the owner
  what fails and what it tried.
- **The core set** is 20 tests tagged `@core`, one or two for each part of the app, that show the app still works. It
  takes about a minute on one screen and stays that long: a new core test replaces an old one.
- **Tests tagged `@local` don't run in the pipeline**, which has no graphics card and a 1920×1080 screen: they count
  frames of an animation, judge an edge or a letter to the pixel, take a screenshot during a drag, or need a bigger
  screen. `escapeWindowed.spec.ts` waits for #472. The summary of its run lists them. Run them yourself when you change
  what they cover. A new test gets this tag only when it can't pass there.
- **The pipeline tries a failed test once more**, and lists the ones that needed it under "Flaky" in the summary of its
  run. Add a new one to the known flaky tests below. Local runs try once. A retry that always passes is no proof of a flake: Mesa,
  which draws there, compiles each shader when it is first used and keeps it on disk, so a hold-up of seconds is gone in the retry (#502).

## Running

- `npm run test:e2e:hidden -- e2e/<name>.spec.ts` runs the named specs on a hidden screen, so the DM's own windows
  keep their focus. It works on Linux (a 1920×1081 Xvfb screen; needs `xvfb` and `openbox`) and on Windows (a separate
  desktop as big as the real one; needs nothing extra). Write tests that fit 1920×1080: a DM's laptop is no bigger.
- `npm run test:e2e:parallel` runs the whole suite in 12 shards, each on its own hidden screen, 4 at a time (6 to
  10 minutes; `E2E_SHARDS=<n>` to change the count). Each shard's own output is in `test-results/shard-<n>.log`.
- The picture tours below are tagged `@pictures`, and the measurement of a Story Board `@measure`. They run only when you name their spec, never in a full run.
- Within one screen, specs run one at a time (`workers: 1`): each launches the app, and two apps on one screen take
  each other's focus.
- All hidden runs on this computer, from every worktree, share 4 places (`E2E_APPS=<n>` to change it; #455). A run that
  finds them taken waits before its tests start, so no test's time is lost; a run that ends or is killed gives its place
  back. A branch without `scripts/e2e-places.mjs` ignores the places: merge `main` into it before testing beside others.
- The tests' apps draw the Map at most 30 times a second, not at the monitor's rate, which kept a CPU core busy for each
  app. `withApp`'s `maxFps` sets another rate. So a change can reach the canvas a moment after the DOM: read pixels
  through `e2e/pixels.ts`, which waits for the Map to be drawn.
- `E2E_SHOTS=<folder>` makes specs that support it save screenshots there:
  ``if (shots) await locator.screenshot({ path: `${shots}/<name>.png` })`` with ``const shots = process.env.E2E_SHOTS``.
- **The style tour** saves pictures of every screen, menu, dialog and window, for the DM to judge the style by eye:
  `E2E_SHOTS=<empty folder> npm run test:e2e:hidden -- e2e/styleTour.spec.ts` (3 to 4 minutes; add `-g 1280x800` for one
  size). The pictures land in `<folder>/1280x800` and `<folder>/1920x1080`, named by the size of the DM View's window,
  frame included; the second needs a screen at least that big. It judges nothing itself, and fails only when it can't
  reach a screen: that picture is called `…-FAILED-…`. Without `E2E_SHOTS` it is skipped. When you add a screen, menu or
  dialog, add a stop for it.
- **Whether the panels fit**: `e2e/frameFits.spec.ts` opens every tool's options beside everything under the Dock, in and out of
  Combat, with the longest texts, and fails when one panel covers another or cuts off a text. A new fixed panel goes in its list.
- **The Map's pictures** are the same for what is drawn on the Map, on both screens, a light and a dark Map and every
  ready-made Theme: `E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/forgedMapPictures.spec.ts` (3 to 8 minutes). Look
  at the contact sheets in `<folder>/sheets`. When you add something drawn on the Map, put it in one of its scenes.
- **The floating frame's pictures** are the same for the DM View's fixed panels: every place, Combat with 8 Combatants, each tool's
  options, the Send box, an empty Project and the guided tour, at both sizes:
  `E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/floatingFramePictures.spec.ts` (2 minutes).
- **The Combat column's pictures** are the same for a dragon's, a PC's, the Lair's and a Group member's turn, a selected Token,
  many Conditions, the closed tracker and the column at its widest, at both sizes:
  `E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/combatColumnPictures.spec.ts` (1 minute). When you add a part to the
  column, add a picture of it.
- **The Turn Order Strip's pictures** are the same for the Strip on the Table View window: fights of 5, 14 and 20
  Combatants and one with Groups, on every edge, flipped, upright and turned:
  `E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/turnOrderStripPictures.spec.ts` (2 minutes). When you change what a
  card shows, put it on one of its fighters.

- **The Character Sheet's pictures** are the same for a PC's Character Sheet in the Details and in its window: a PC with a full sheet, one without and
  one whose PDF changed, in and out of Combat, at both sizes with the column 340 px wide:
  `E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/sheetPictures.spec.ts` (half a minute).
- **The Note's pictures** are the same for a Note's window at 280×200, 360, 440 and 780 px, in the Themes Default and Light, and at 440 px in Parchment:
  its text with a table, an image and long code, being edited, the / menu, and beside the Notes tree. In Default also its header with every button and
  faint, the cursor in the small gap under a heading, in a list and in an Embed, and the menus of its formatting bar in a window at the bottom. At both sizes:
  `E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/noteText.spec.ts -g pictures` (1 minute). Without `-g pictures` its other tests run too, and add
  a code block in a list, a Handout, an Embed and a Link preview. When you change how something in a Note is drawn, put it in its Note.
- **The Notes tree's pictures** are the same for the Vault's Notes, at its first width and its narrowest, with deep folders and long names, at the
  top and scrolled, searched, and with a Note dragged onto a folder, in a dark and a light Theme, at both sizes:
  `E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/notesTree.spec.ts` (1 minute; its other tests run too).
- **The Vault's pictures** are the same for the Vault and what opens from it: each section, searched, with its filters and folded, one Reading window and
  three windows in and out of Combat, each editor, a Character Sheet, no Notes folder and the guided tour's Monsters step, at both sizes:
  `E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/vaultPictures.spec.ts` (2 minutes). Look at the contact sheets in `<folder>/sheets`. When you add a
  section or an editor, add a picture of it.
- **The Settings and File pictures** are the same for File and every page of Settings, at both sizes:
  `E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/settingsPictures.spec.ts` (half a minute). When you add a page, add a picture of it.
- **How smoothly a Story Board moves**: `npm run test:e2e:hidden -- e2e/storyBoardSpeed.spec.ts` (over a minute) pans and zooms a made-up board of
  200 cards with real Notes, drags them and prints a table of the time between frames. Run it when you change what draws a board, put the table in the PR,
  and keep the 95th percentile under 34 ms with a graphics card. Work of others on this computer makes frames longer, so run it at a quiet moment:
  it prints how busy the processor was. `CI=1` before it draws in software, which has no limit. To look at that board yourself, `node scripts/bigBoard.mjs <empty folder>`
  writes its Notes folder.

## Writing a UI test

1. **Red first.** Write the test, run it on the code without your change, and watch it fail on the DM's symptom.
2. **Behaviour.** Find things by role and name, and assert what a click, key or drag does.
3. **Looks.** For everything the change draws, assert each that applies:
   - **Size**: `boundingBox()` within bounds: a popup no wider than its maximum, an icon wider than 0 px.
   - **Colour**: the computed background and text colour come from the theme (`toHaveCSS('background-color', …)`),
     not the browser's default white. Meaning colours, such as health words, are the exception: they are fixed, the
     same in every Theme (ADR-0037).
   - **Place**: inside the window; after, below or beside what it should follow; in the right order.
   - **Overlap**: neighbouring boxes are disjoint, and each row is at least as tall as its text, so nothing is clipped.
   - **Every host**: a thing shown in two places (the Vault and an Item window, DM View and Table View window) is
     checked in both.
   - **Canvas**: the Map and Table View window are drawn on a canvas; read their pixels with `e2e/pixels.ts`. On Linux a screenshot
     of part of the DM View moves the mouse, so take one of the whole window while the mouse drags or aims something.
4. **Screenshot.** Save one with `E2E_SHOTS` and open the PNG yourself.

Done when every visible change has a looks assertion that goes red when it breaks, and you have looked at its
screenshot.

Prior art: `noteViewPolish.spec.ts` (a hover card's width, colour and place),
`searchAll.spec.ts` (layout order, rows that don't overlap), `panelResize.spec.ts`, `appearance.spec.ts`. Helpers:
`withApp` in `e2e/electronApp.ts` starts the app with its own user data; `solidPng` in `e2e/pngFixture.ts` makes
images; `withNotes` in `e2e/notesFolder.ts` makes a Notes folder; `withSheets` in `e2e/sheets.ts` makes PCs with a Character Sheet;
`addSpells` in `e2e/newItems.ts` saves Spells in the Library.
Importing a sheet asks about its spells, in a dialog over the DM View: a spec about something else calls `leaveSpellsUndecided`
(`e2e/sheets.ts`) after each import, which waits for it and closes it (`withSheets` does so itself; a sheet without spells
asks nothing). Reach the tools and their options, the Vault, its Notes,
File, the pages of Settings, the Areas and Effect Markers lists and the Details of a selected Token through
`e2e/dmPanels.ts`, never by naming the Hotbar, the Dock, what is under it or the Combat column: when one of those moves,
only that file changes. A spec about one of them itself may name it.

## Waiting

A busy computer takes seconds over what takes milliseconds alone, so wait for the thing itself, never for a time:

- **Where the Map is**: `mapFit` and `mapPoint` wait until the Map has followed its panels. Expect a panel you opened to
  show first, and measure again after the next one opens or closes.
- **What players see**: `followSends` gives a wait for the last Send to arrive and its reveal, glides and fades to end.
- **A window of another size**: `resizeDm` also waits until the DM View's panels are in place. Its page has the new width a moment before
  the frame that moves them, and a box measured in between is of a page nobody sees.
- **Where a Story Board is**: Show all and Full screen move it in the frame after the press. Press them with `pressToMove` (`e2e/storyBoards.ts`), or a zoom or
  place read right after is the old one. `openBoard` gives a board in its place.
- **A window that is up**: `withApp` and `windowFor` give the DM View with its Map's canvas, and the Table View window once players
  see it, with what was Sent (#514).
- **An animation**: move the clock it follows instead of waiting it out, with `growthClock`, `textureClock`, `mistClock` and
  `ringClock` (Concentration rings) in `e2e/clocks.ts`, or `markersFullSize` for Effect Markers that need not grow in; keep a real
  wait where a test is about nothing happening.
- **Text and Wounds on Tokens** are drawn for their size a moment after the last zoom or move: `tokensSharp` in `e2e/electronApp.ts`.
- **An answer from main that got lost**: "Resulting promise was garbage collected" comes when main clears its memory in the middle of a long stretch of
  work, as with large pictures of a window (90 answers lost in 91 such stretches). Have main do such work in short parts, with `setImmediate` between them,
  and ask what may be asked twice through `ask` (`e2e/electronApp.ts`).
- **The app's own end**: an app that ends at a click or a key can be gone before it answers that. Click with `clickToEnd` (`e2e/electronApp.ts`), which waits
  for the end and still fails when the app ended before the click.
- **An app that hangs** until the test's time is over may be showing the box of an error in main that nothing caught, which nobody sees on a hidden screen.
  Have `withApp`'s `before` write down `process.on('uncaughtExceptionMonitor', …)` (#525).
- **Pixels on both screens**: assert both on one reading. A reading is the slowest step, the more so the further apart
  its points are, as `pixelsAt` takes a picture of only the part they are in (#470).

## Known flaky tests

These fail now and then with no change behind it. When one fails, run that spec alone: a pass there means the flake.
Any other failure is real.

- `fogEdge.spec.ts`: "Curling mist moves on the Table View window…", one failure in 240 runs on Windows: the Map on
  the DM View seems to have shifted between two screenshots, cause unknown
- `areaEffects.spec.ts`: "the DM gives a placed marker a duration…", `arrowKeys.spec.ts`: "in the Table View tool the
  arrow keys nudge…" and `motion.spec.ts`: "a control responds to hover and press in 80 ms", each seen once or twice
  beside other worktrees' runs. None failed in 28 to 52 repeats of each since, with 4 and 8 apps at once: cause unknown
- `frameLimit.spec.ts`: "the first picture of the Table View window at a new size is right…, at 175%", on Windows 7 of 16 runs with
  v1.5.0 and 6 of 16 after #502: always 52 pixels at 1300×700 that change after the first picture, cause unknown
- `frameLimit.spec.ts`: "the first picture of the DM View at a new size is right…, at 100%", once in the PR pipeline (#507): the page was still
  520 px off the window's width 5 seconds after the window was unmaximized; cause unknown
- `turnOrderStrip.spec.ts`: "the cards lie on the pixels of the screen…, at 150%", on Windows with 4 apps at once 16 of 36 runs before #514
  and 21 of 36 after: always at its first step, "5 cards on the left edge". It may look before the Strip has moved to that edge; not checked
- `tableViewAppears.spec.ts`: "the Table View window appears Fullscreen with its Map and Fog on it…", once on Windows with 4 apps at once (#518): the app
  hung until the test's 60 seconds were over. 42 other runs of it passed, and 34 of 34 before #518; cause unknown
- `motion.spec.ts`: "what opens inside a panel, a dialog or a window opens in 180 ms…", once in the PR pipeline, whose
  drawing is slow (#469)
- `appIcon.spec.ts`: "the tray icon and its Show DM View bring the DM View back…" (the DM View came back without the focus) and
  `forgedFit.spec.ts`: "the Table View tool's four rotations stay inside its options…" (200 px past them), once each in
  the PR pipeline (#479)
- `markerTextures.spec.ts`: "with Animations off the previews are still pictures too…", 7 of 14 on two processor cores without a graphics
  card on `main` before #398, and 4 of 24 since: then the built-in texture's preview in the Item window was still empty after 5
  seconds; cause unknown
- `forgedFit.spec.ts`: "the Details show their whole HP row at every width…", once in the PR pipeline (#487): the HP numbers were
  17.6 px under the ±HP box instead of more than 25, right after the Details got narrower; cause unknown
- `ping.spec.ts`: "K picks the Ping tool, and each click pings", once on Windows in a run of 61 specs (#487), 60 of 60 alone: a Ping lasts
  2.5 seconds, so on a busy computer the Table View's may be over before the test looks
- `embedWhileEditing.spec.ts`: "an Embed being edited shows its raw text…", once in the PR pipeline (#496): the Library card ended 26 px
  past the bottom of the Item window's body instead of more than 120 above it; cause unknown
- `vault.spec.ts`: "the Vault lists every item of each kind in its section…", once in the PR pipeline (#497), 24 of 24 on Windows: the Vault draws
  its list a moment after the section's button is pressed in, and the test waits only for the button, so it can read the list before
- `sheetWindow.spec.ts`: "a long spell list reads well at 440 px and wider…", four times in the PR pipeline (#497, #499, #501, #533): solved, and the app's
  fault. A press on the corner that resizes a window also held down the arrow of the scrollbar under it, so the sheet scrolled 40 px or more while the test
  measured a level's name and then its rows. Nothing overlapped. Now the corner only resizes: a new failure has another cause
- `markerTextures.spec.ts`: "a colour repaints all of Cold…", once in the PR pipeline (#499), 10 of 10 on Windows: 28% of the crystals in the
  force colour were light on the Table View window instead of more than 35%; cause unknown
- `sendBox.spec.ts`: "the Unsent Changes can be read in full by pointing at their count…", once in the PR pipeline (#501), 12 of 12 on Windows:
  the box with all Unsent Changes held its text, but was not on the screen for the 5 seconds after; cause unknown
