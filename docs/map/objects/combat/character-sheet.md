---
type: object
cluster: combat
universe: live
status: verified: 2027-01-01 cd6294ca
title: Character Sheet
entity: src/core/characterSheet.ts
description: "A PC's stats, features, spells and Combat options, imported from an MPMB PDF for the DM to read (#277, #413)."
---

# Character Sheet

A copy of a player's More Purple More Better (MPMB) sheet on a PC (`Pc.sheet`), which the DM reads in the
PC's Details or whole in an Item window, and never edits, and beside it what the DM tracks on it there (`Pc.tracking`): spent Charges and
prepared spells. Its Combat options are in the
Turn box too, on the PC's turn.

## Why this shape

The Project keeps a copy, so it works without the PDF; the PDF's path is kept only to import again. The PDF and the
Project may both be someone else's, so neither is trusted: the reader parses and never runs what a sheet holds, main
follows only a stored path that is a local `.pdf`, and `storedCharacterSheet` blanks what a damaged file holds. No window
may name a path: `importCharacterSheet` is a main-only Command. Best effort: what could not be read is listed in
`unreadFields`, never an error. DM-only, with Charges but no HP to track.

## Shape

- `CharacterSheet`: `data` (header, abilities, skills, attacks, features, feats, limited features, action lines, spells), `sheetVersion`,
  `unreadFields`, `pdfPath`, `importedAt`. `null` in it means blank or unread, but
  `data.actionLines` and a spell's `key` are null only on a sheet imported before the app read them (#435, #436).
- `SheetSpell`: name, level, `key` (its stable name) and, in the sheet's words, casting time, range, save, duration and
  description (`readDetails`). A spell that is only in the sheet's memory has a key and no details. Its other parts (#488) are left out
  when there is nothing to say:
  - `source`: the sheet's key of what gives the spell ("cleric", "magic initiate"); a PC can have a spell from two, with other details.
  - `fullName`: when `name` and `key` do not give the full name; `fullSpellName` has it for every spell, also of an older sheet.
  - `base`: what the spell was before the PC's features changed its row, for the details (level, time, range, duration) of which the row
    says something else, or nothing, in the tooltip's longer words. `sameDetail` (`src/core/spellWording.ts`) tells; a row in words it
    can't read counts as something else. Never the save, which no feature changes.
  - `changedBy`: the features the sheet names, each with the details of `base` its words speak of. Some change a row without being named.
- `readSpellTooltip` reads the tooltip of a spell's description, which the sheet builds from the unchanged spell; `changesTold`
  compares it with the row. Read from the sheet's source code and not yet checked against a filled-in PDF, so anything unexpected
  counts as no tooltip. `SpellTexts`, the full rules texts in them, go beside the sheet (`ImportedSheet`) and never into the Project.
- Of a 2024 sheet, the rows that explain the spell above them (`EXPLANATION_ROW`) are no spells, and the ◉ comes off a name.
- `combatOptions`: the Combat options, worked out from the sheet each time and never stored: slots, then `parts`. A
  limited-use feature goes with the attacks and action lines of its name, else the action lines of the same `sources`,
  else with the spells shown of its name (`isNamedAfter`), else under Other features (`linesOf`). `featureCharges` gives a
  feature's Charges and `chargesLine` words them. `needsReimport` asks the DM for a Re-import.
- The PC's version of a spell (#488): `pcSpells(sheet, librarySpells, tracking)` (`src/core/pcSpells.ts`) gives for each row the
  [Spell](../library/spell.md) it follows, the details to show, which of them a feature changed (its name, or "this PC") and the texts. Worked
  out each time, never stored. Its `listed` is the name with the sheet's "(R)", for lists and buttons; `toPlace` is the Spell with an area to place, for the PC's duration and concentration.
  - `baseVersions` is what a row was before the PC's features: the row with its `base` over it. A magic item's row without a tooltip goes by another row of its key.
  - `spellMatcher` finds its Spell: by key, then full name, then printed name, without case, accents and punctuation. Of several of one name it is the one
    that agrees most with the base version: most details the same, then fewest that differ, then the first (`mostAgreeing`).
- What an import asks the DM: `sheetSpellQuestions(sheet, texts, librarySpells, answers)` (`src/core/sheetSpellIntake.ts`) compares each base version with the
  Library and gives `offers` (new ones and fill-ins, for yes or no) and `clashes` (for Resolve duplicates). `answerSheetSpells` turns the choices into one
  new Library text and the `SpellAnswer`s to keep. A new Spell's area is what `areaInSheetWords` reads in the sheet's words, the range cell first. A
  new spell of which the sheet has only the name and level is in `nameOnly`: there is nothing to ask about it, and the window says how many there are.
- Asking it: `SheetSpellAsking` (`src/main/sheetSpellAsking.ts`) holds the questions of one import at a time and the imports that wait; `imported` adds one, `follow`
  drops a question whose PC or sheet is gone (after every `broadcast`), `answer` goes through `settleSheetSpells`, which leaves out what the Library says otherwise
  since it was asked. `SheetSpellQuestions` in the DM View shows the offers with a tick each, then the clashes in Resolve duplicates, and sends the choices of both at once.
  App waits with it until the import is done and nothing else lies over the DM View, so that the initiative box gets the cursor back after it.
- The PC's version is what the DM reads, in the Combat options and in the Character Sheet: `PcSpellDetails` draws an open spell in all of them, with the
  feature's name or "this PC" beside a detail (`co-why`). Both get the Library's Spells from `LibrarySpellsContext` and keep what they worked out while
  nothing of it changes (`useKept`), since every change on the Map gives them a new sheet.
- `SheetTracking` (`Pc.tracking`): what the DM tracks on the sheet, beside it and not in it, so that a Re-import can replace the
  sheet and keep this. `trackingAfterImport` drops what the sheet no longer has, after an import and on loading a Project.
  - `spentSlots` by level and `spentCharges` by `bareName`, the feature's name in lower case without brackets at the end.
    Features with one such name share their Charges, as many as the one with the most has. `chargesOf` counts them; uses that
    are no plain number from 1 to 999 have no count and stay text.
  - `prepared`, the keys of the `canPrepare` spells the DM ticked. `combatOptions` treats a ticked spell as a known one;
    `takesLong` lets `CanPrepare` say beside a spell that it is never there. Command `setSpellPrepared` refuses a key that is
    not in `canPrepare`.
  - `spellAnswers`: what the DM answered about a spell, by its `source`, `key` and what the sheet `said` of its base version, so two rows of one source
    and key that say different things are two questions. `own` are the details that are the PC's. An answer stays while its spell is off the sheet, and is asked for
    again when the sheet says something else. Command `rememberSpellAnswers` keeps them without an undo step of its own, so undoing the import takes them back with it.
- Command `setChargesSpent` (`pcId`, `of` a level or feature, `spent`): one undo step; players get nothing of it.
- Commands `restPc` (`pcId`, `rest`) and `restAllPcs` (`rest`, refused during [Combat](combat-and-combatant.md)), by `withRest`: `recovery` with
  "short rest" or "SR" comes back on both rests, "long rest" or "LR" on a long one, as whole words; anything else stays spent. Of shared
  Charges at least as many are left as the features that come back then have. Slots come back on a long rest, and on a short
  one when `spells.slotsBackOnShortRest` is set: at import, warlock was the only class with a `factor` in the sheet's memory
  (`slotsGiven`; `spellsTable: false` there only means it has no slot table of its own).
- The spells in `parts`: those in `known`, by level, under each part of a turn the PC's version takes (`turnPartsOf` its casting time); one of a minute or longer is
  left out, one without a known casting time is counted in `untimedSpells`, never guessed. `distinct` makes two rows one when the DM would read the same of both.
- Place on a spell in the Combat options (#441): `pickSheetSpell` places `toPlace` from no Token, with the PC as `casterPcId`.
- Concentrating (#442): in Combat, placing a Spell that the PC's version says takes concentration marks the PC, and
  `ConcentrateButton`, in the details of a concentration spell without Place, sends `setConcentration` with the end that
  `concentrationOfSpell` gives; see [Concentration](concentration.md).
- `readActions`, `readSources`: the action lines, and what a tooltip says a row "was gained from".
- Command `importCharacterSheet` (`pcId`, or null for a new PC named by `characterName`): replaces the sheet, one undo step.
  A PC made this way joins a running [Combat](combat-and-combatant.md), as Add PC does (`addPc`), and App puts the cursor
  in its initiative box.
- `importSheetFile`, `storedPdfPath`, `sheetChanged` (`SheetChange`: `changed`, `no-change-seen`, also when the PDF is
  gone, or `not-followed`, which the Details tell the DM).
- `readSpells`: `known`, or `canPrepare` for a prepared caster; what the PC neither has nor can prepare (an unpicked
  cantrip, a spell outside the spellbook or of too high a level) is left out.
- In the Details its sections fold to bars (#393): `SheetSection` in `CharacterSheetView.tsx`, with the Turn box's `FoldBar`. Which
  are open is in `useSheetFolds`, held by `App`: one state for every PC, in and out of Combat, not saved. Who the PC is and the
  numbers under it (AC to passive Perception) never fold.
- Open sheet in the Details shows all of it in an [Item window](../screens/dm-view.md) that is kept open (#402): `CharacterSheetView` without
  `details`, so unfolded, with nothing to click but its spells and with what the Details leave to the Combat options (`TurnParts`, the slots in `Spells`).
  Without `actionLines` it asks for a Re-import, as the Combat options do (`ReimportNotice`).
  The window (`SheetItem` in `itemWindowList.ts`, `SheetWindowBox` in `ItemWindows.tsx`) holds only the PC's id and draws the PC there is
  now; `closeGoneSheets` closes it once the PC or its sheet is gone.
  It is saved with the Project by that id and comes back with the other windows (#401; `src/core/windowArrangement.ts:21`,
  `src/renderer/src/dm/savedWindows.ts:47`, `:78`).
- Spells are in both by name only, in columns, so that a long list reads well (`SpellNames`). A click on a name opens the spell under the row it is in, one at a time,
  only to read; the names after it still fill that row (`grid-auto-flow: dense`). `useOpenSpell` holds which, for each place that shows the sheet. Esc closes it: in the Details by
  `usePopoverEscape`, in the window by its `onEsc`, before the window. In `CanPrepare` the tick is a button of its own before the name.
- `readCharacterSheet` throws `CharacterSheetError` with a message for the DM.
- IPC: `sheet:import`, `sheet:reimport`, `sheet:changed`; `sheet:spells` (main to the DM View) and `sheet:answer-spells`.

Citations: `src/core/characterSheet.ts:90`, `:101`, `:108`, `:189`, `:202`, `:205`, `:211`, `:221`, `:247`, `:255`, `:260`, `:268`; `src/core/combatOptions.ts:61`, `:103`, `:108`, `:122`, `:131`, `:145`, `:159`, `:169`;
`src/core/sheetTracking.ts:8`, `:52`, `:62`, `:83`, `:99`, `:107`, `:114`, `:131`, `:145`; `src/core/types.ts:164`;
`src/core/session/combat.ts:282`, `:288`, `:293`, `:298`, `:303`, `:308`, `:765`; `src/core/session/index.ts:608`; `src/main/characterSheetFiles.ts:14`, `:20`, `:43`,
`:50`, `:58`, `:63`; `src/main/characterSheetReader.ts:9`, `:14`, `:162`, `:170`; `src/main/characterSheetSpells.ts:59`, `:96`, `:134`, `:185`, `:204`, `:317`;
`src/main/characterSheetTooltips.ts:26`, `:101`;
`src/main/index.ts:390`, `:1057`; `src/renderer/src/dm/App.tsx:540`, `:1112`; `src/renderer/src/dm/Details.tsx:71`, `:241`;
`src/core/characterSheet.ts:98`; `src/core/sheetSpellMatch.ts:8`, `:21`, `:37`, `:46`, `:65`; `src/core/pcSpells.ts:12`, `:46`; `src/core/spellAnswers.ts:16`, `:44`, `:50`;
`src/core/sheetSpellIntake.ts:70`, `:164`, `:221`; `src/main/sheetSpellAsking.ts:27`; `src/renderer/src/dm/SheetSpellQuestions.tsx:21`; `src/renderer/src/dm/ResolveDuplicates.tsx:94`; `src/core/sheetSpellArea.ts:42`; `src/renderer/src/dm/spellSearch.ts:32`;
`src/renderer/src/dm/ConcentrateButton.tsx:12`; `src/renderer/src/dm/CanPrepare.tsx:21`; `src/renderer/src/dm/PcSpellDetails.tsx:19`; `src/renderer/src/dm/SpellNames.tsx:38`; `src/renderer/src/dm/useOpenSpell.ts:6`; `src/renderer/src/dm/RestButtons.tsx:12`.

## Connected to

- **owns:** nothing.
- **owned-by:** a PC (`PrepState.pcs`) of the [Project](../project/project.md); no card of its own.
- **joins:** [Spell](../library/spell.md), by key or name (`spellMatcher`) each time its spells are drawn, never stored: its spells and attacks are
  text. So an edit in the Library shows at once.
- **looks-like-but-is-not:** a [Stat Block](../library/stat-block.md), which is a monster's and has HP and actions to use.

## If you change this

- **Hits, what a sheet holds:** `storedCharacterSheet` (a new field must be read there or loading drops it),
  `FORMAT_VERSION` and `MIGRATIONS` in `src/core/projectFile.ts`, `src/main/characterSheetReader.ts`,
  `characterSheetSpells.ts`, `characterSheetTooltips.ts` and `pdfFields.ts`, `CharacterSheetView.tsx` and `styles.css` in
  `src/renderer/src/dm/`.
- **Hits, what the Combat options show:** `src/core/combatOptions.ts`, `CombatOptionsView.tsx` in `src/renderer/src/dm/`
  (drawn first in `Details.tsx` and, on the PC's turn, in `TurnBox.tsx` with `pc` from `src/core/turnBox.ts`: they share
  one place, so only one shows at a time, and both must fit 280 px), `CombatSpells.tsx` (a spell's button and its
  Place buttons), `ConcentrateButton.tsx`, `styles.css`, `README.md` and the help overlay's list in `App.tsx`.
- **Hits, what Place does:** `src/core/sheetSpellMatch.ts`, `spellSearch.ts`, `placeEffect.ts` and `escape.ts` in
  `src/renderer/src/dm/`, `placeSheetSpell` in `App.tsx`; see [Spell area](../effects/spell-area.md).
- **Hits, what the DM reads of a spell:** `src/core/pcSpells.ts`, and in `src/renderer/src/dm/` `PcSpellDetails.tsx`, `SpellNames.tsx`, `useOpenSpell.ts` and
  `spellLine` in `spellSearch.ts`; `e2e/pcSpells.spec.ts` (Combat options, Turn box, and both faces of the sheet at 280 px and up).
- **Hits, a PC's version and what an import asks:** `src/core/sheetSpellMatch.ts`, `pcSpells.ts`, `sheetSpellIntake.ts`, `sheetSpellArea.ts`, `spellAnswers.ts`, `spellWording.ts`
  and `changeSpells` in `library.ts`, with their `*.test.ts` and `spellAnswersSession.test.ts`.
- **Hits, how an import asks it:** `src/main/sheetSpellAsking.ts` with its test, `sheetSpellQuestions` and `settleSheetSpells` in `src/main/libraryStore.ts`, `SheetSpellAsk` in
  `src/shared/api.ts`, `SheetSpellQuestions.tsx`, `ResolveDuplicates.tsx` (a Project's clashes too), `styles.css` and App's `spellsWait` in `src/renderer/src/dm/`,
  `e2e/sheetSpellQuestions.spec.ts`. Every e2e spec that imports a sheet gets the question: `leaveSpellsUndecided` in `e2e/sheets.ts` closes it.
- **Hits, what the DM tracks on it:** `src/core/sheetTracking.ts` (a new part must be read in `storedSheetTracking` and kept in
  `trackingAfterImport`, or it is lost), `Pc` in `src/core/session/state.ts`, `PcView` and the Commands
  `setChargesSpent`, `setSpellPrepared`, `rememberSpellAnswers`, `restPc` and `restAllPcs` in `src/core/types.ts`, `src/core/session/combat.ts`, `load` and
  `COMMAND_TRAITS` in `src/core/session/index.ts`; in `src/renderer/src/dm/` `Charges.tsx`, `CanPrepare.tsx`, `RestButtons.tsx`
  (in `Details.tsx` and `CombatTracker.tsx`) and
  `Pips.tsx`, which legendary actions share; `src/core/sheetTracking.test.ts`, `src/core/preparedSpells.test.ts`, `src/core/rests.test.ts`.
- **Hits, what both are drawn with:** `attackLine` and `byLevel` in `src/core/characterSheet.ts`, `levelLabel` and `Section` in
  `src/renderer/src/dm/characterSheetParts.tsx`.
- **Hits, a section of the sheet:** `SheetFold` in `useSheetFolds.ts`, `SheetSectionName` in `e2e/dmPanels.ts`, both faces of `CharacterSheetView.tsx`, `e2e/sheetWindow.spec.ts` (the window), `e2e/sheetFolds.spec.ts` (280,
  340 and 360 px) and `e2e/sheetPictures.spec.ts` (the DM's pictures); `FoldBar.tsx` and its styles are the Turn box's too.
- **Hits, how it is imported:** `importCharacterSheet` in `src/core/types.ts` (with `MAIN_ONLY_COMMANDS`),
  `COMMAND_TRAITS` and `load` in `src/core/session/index.ts`, `Pc` in `src/core/session/state.ts`,
  `src/core/session/combat.ts`, `src/main/characterSheetFiles.ts`, `registerCharacterSheetIpc` in `src/main/index.ts`,
  `src/shared/api.ts`, `src/preload/index.ts`, `docs/architecture/README.md`.
- **Hits, where the DM does it:** `PcCharacterSheet` in `src/renderer/src/dm/Details.tsx`, `PcFromSheet` in
  `CombatTracker.tsx`, `importSheet` and the help overlay's list in `App.tsx`, `README.md`.
- **Hits, tests:** `src/main/characterSheetFixtures.ts`, `src/core/characterSheetSession.test.ts`,
  `src/core/combatOptions.test.ts`, `src/core/sheetSpellMatch.test.ts`, `spellSearch.test.ts`, `src/core/turnBox.test.ts`,
  `src/main/characterSheetReader.test.ts`, `src/main/characterSheetSpells.test.ts` (what the tooltips say),
  `src/main/characterSheetFiles.test.ts`, `e2e/characterSheet.spec.ts`, `e2e/pcSpells.spec.ts`; a change
  to `PcView.sheet` also hits `combatTrackerRules.test.ts` and `trackerGroups.test.ts`.
- **Does not hit:** what players see (a PC on the Turn Order Strip is still a name and a colour), the turn order's rules, or
  the Library, but for the Spells the DM says yes to after an import.

## Surfaces

| Surface | Role |
|---|---|
| DM View | imports from the Details or beside Add PC, and answers what that asks about its spells; reads it in the Details, its Combat options first and the rest in sections that fold, and ticks prepared spells there; Open sheet shows all of it in an Item window, to read; the Combat options are in the Turn box too, on the PC's turn, and the DM spends Charges in both; rests one PC in the Details, all in the Combat Tracker outside Combat |
| main process | asks for the PDF, reads it, checks whether it changed |
| Table View window | none |
| outside: the player's PDF | its field names, corrected against one v13 sheet (#255, #268) |

## See

- Source: [`src/core/characterSheet.ts`](../../../../src/core/characterSheet.ts)
- Source: [`src/core/combatOptions.ts`](../../../../src/core/combatOptions.ts)
- Source: [`src/core/sheetTracking.ts`](../../../../src/core/sheetTracking.ts)
- Spec: #277, decided in #263; the Combat options in #413.
