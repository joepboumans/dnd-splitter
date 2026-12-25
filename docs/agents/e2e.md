# E2E tests

The DM judges the app by what the screen shows. A test that only finds text stays green while the screen is broken: in
v1.2, green tests shipped a full-width light hover card, clipped search rows, missing Handout images and a 0 px icon.
So every UI test asserts the **looks** of what it changes, as well as its behaviour.

## Running

- `npm run test:e2e:hidden -- e2e/<name>.spec.ts` runs the named specs on a hidden screen, so the DM's own windows
  keep their focus. It works on Linux (a 1920×1080 Xvfb screen; needs `xvfb` and `openbox`) and on Windows (a separate
  desktop as big as the real one; needs nothing extra). Write tests that fit 1920×1080: a DM's laptop is no bigger.
- `npm run test:e2e:parallel` runs the whole suite in 12 shards, each on its own hidden screen, 4 at a time (about
  4 minutes; `E2E_SHARDS=<n>` to change the count). Each shard's own output is in `test-results/shard-<n>.log`.
  Run it after merging into an integration branch and before marking a PR ready. While working, run the specs you
  touched and the ones covering the same screens with `test:e2e:hidden`.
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

## Writing a UI test

1. **Red first.** Write the test, run it on the code without your change, and watch it fail on the DM's symptom.
2. **Behaviour.** Find things by role and name, and assert what a click, key or drag does.
3. **Looks.** For everything the change draws, assert each that applies:
   - **Size**: `boundingBox()` within bounds: a popup no wider than its maximum, an icon wider than 0 px.
   - **Colour**: the computed background and text colour come from the theme (`toHaveCSS('background-color', …)`),
     not the browser's default white.
   - **Place**: inside the window; after, below or beside what it should follow; in the right order.
   - **Overlap**: neighbouring boxes are disjoint, and each row is at least as tall as its text, so nothing is clipped.
   - **Every host**: a thing shown in two places (Notes drawer and Note window, DM View and Table View window) is
     checked in both.
   - **Canvas**: the Map and Table View window are drawn on a canvas; read their pixels with `e2e/pixels.ts`.
4. **Screenshot.** Save one with `E2E_SHOTS` and open the PNG yourself.

Done when every visible change has a looks assertion that goes red when it breaks, and you have looked at its
screenshot.

Prior art: `noteViewPolish.spec.ts` (a hover card's width, colour and place, in the drawer and in a Note window),
`searchAll.spec.ts` (layout order, rows that don't overlap), `panelResize.spec.ts`, `appearance.spec.ts`. Helpers:
`withApp` in `e2e/electronApp.ts` starts the app with its own user data; `solidPng` in `e2e/pngFixture.ts` makes
images.

## Known flaky tests

These fail now and then with no change behind it. When one fails, run that spec alone: a pass there means the flake.
Any other failure is real.

- `tableView.spec.ts`: "the DM can show and hide the Table View window…"
- `tableView.spec.ts`: "Enter Sends…", under the load of a parallel run on Windows: 5 s was too short for the Table
  View's first model, once (8 of 8 alone)
- `notePins.spec.ts`: dragging tree items onto the Map, about 1 run in 5; "the DM pins Notes from the tree…" (line 8)
  failed in 4 of 7 full runs on Windows, with 4 apps at once as well as with more
- `fogEdge.spec.ts`: one failure seen at line 193
- `fogEdge.spec.ts`: "Curling mist moves on the Table View window…", one failure in 240 runs on Windows: the Map on
  the DM View seems to have shifted between two screenshots, cause unknown
- `areaEffects.spec.ts`: "the DM gives a placed marker a duration…", under the load of a parallel run
- `arrowKeys.spec.ts`: "in the Table View tool the arrow keys nudge…", under the load of a parallel run
- `markerTextures.spec.ts`: "a Spell is aimed as a blue placer…", under the load of a parallel run: the Map's canvas, which waits
  for the graphics to start, was not there within 5 s
- `motion.spec.ts`: "a control responds to hover and press in 80 ms", under the load of runs in other worktrees
- `ruler.spec.ts`: "reads on a light Map…" runs past its 60 s under the load of a parallel run on Windows (13 s alone)
