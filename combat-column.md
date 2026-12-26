# The Combat column that folds and drags wider

For PR #476 (spec #378, tickets #392 and #393), from the running app at commit 3a3fb56, at 1280x800 and 1920x1080. Everything in the pictures is invented or the app's own sample. Click a picture to see it in full. The pictures you chose earlier: [at 1280x800](https://github.com/joepboumans/dnd-splitter/blob/prototype/combat-fit/prototypes/combat-fit/chosen-1280.jpg) and [at 1920x1080](https://github.com/joepboumans/dnd-splitter/blob/prototype/combat-fit/prototypes/combat-fit/chosen-wider-1920.jpg).

## Choices to judge

### 1. A Character Sheet's sections fold outside Combat too

At 1280x800 the saves need a scroll, in and out of Combat, since the Combat options come first (#413).

![A Character Sheet's sections, in and outside Combat](choices/1-sheet-folds.png)

### 2. At 340 px, ability modifiers stand under their scores, and outside Combat the ±HP box stands above HP

In Combat the ±HP box stays beside HP.

![Ability modifiers under their scores, and the ±HP box](choices/2-modifiers-and-hp.png)

### 3. With the tracker closed, a small bar replaces the Turn box

The Details of a selected Token come below it, without tabs. The Table View rectangle's label can lie partly under the bar at 1280.

![The closed tracker](choices/3-closed-tracker.png)

### 4. A small icon marks the turn's tab

When you select the Token whose turn it is, both tabs have the same name, and only the icon and the ✕ tell them apart.

![The turn's tab](choices/4-turn-tab.png)

### 5. On a dragon's turn at 1280x800, the seventh row is only partly in view

Bram is the seventh of 8 Combatants, with the lower part of the name cut off; the eighth needs a scroll. At 1920x1080 all 8 show.

![The seventh row](choices/5-seventh-row.png)

### 6. At 1280 the Send box stands above the Hotbar

In the picture you chose it stands beside it.

![The Send box above the Hotbar](choices/6-send-box.png)

### 7. "PC's turn" and "Lair's turn" share a line with the reaction and Conditions

The Round is only in the tracker's header and in the closed tracker's bar.

![The line under the name](choices/7-turn-line.png)

### 8. The + for a Condition always keeps its place

It shows when you point at a row or select it. So PC and Lair names have about 24 px less room, and in a wide column there is a gap before the Conditions. The tracker has a thin scrollbar.

![The place of the +](choices/8-plus-and-scrollbar.png)

### 9. At 1280x800 the notice that a PDF changed needs a scroll

It stands with the sheet, below the Combat options, so nothing shows it when you select the PC. At 1920x1080 it is in view at once.

![The notice about a changed PDF](choices/9-pdf-changed.png)

### 10. With few rows, there is empty space under the turn order

The turn order has a least height. With 6 rows at 1920x1080 this leaves about 60 px empty outside Combat, and 20 px in Combat.

![Empty space under the rows](choices/10-empty-space.png)

## The column at 1280x800, at its real size

![The column at 1280x800](sheets/01-column-1280.jpg)

## A PC's Character Sheet at 1280x800, at its real size

![A Character Sheet at 1280x800](sheets/02-character-sheet-1280.jpg)

## Whose turn it is, at both sizes

![Whose turn it is](sheets/03-turns-both-sizes.jpg)

## A selected Token and many Conditions, at both sizes

![A selected Token and many Conditions](sheets/04-selected-and-conditions-both-sizes.jpg)

## The column at its widest, and the closed tracker, at both sizes

![The widest column and the closed tracker](sheets/05-widest-and-closed-both-sizes.jpg)

## A PC's Character Sheet in Combat, at both sizes

![A Character Sheet in Combat](sheets/06-character-sheet-in-combat.jpg)

## A PC's Character Sheet outside Combat, at both sizes

![A Character Sheet outside Combat](sheets/07-character-sheet-outside-combat.jpg)

## Every picture

Each window in full: [1280x800](1280x800) and [1920x1080](1920x1080), made by `e2e/combatColumnPictures.spec.ts` and `e2e/sheetPictures.spec.ts`. The ones in [extra](extra) were made for this page only, to show choices 2, 3, 4, 8 and 9 and a PC with a Character Sheet on its own turn.
