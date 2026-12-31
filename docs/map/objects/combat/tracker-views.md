---
type: object
cluster: combat
universe: live
status: verified: 2026-12-26 be2c334
title: Combat Tracker and Turn Order Strip
entity: src/core/session/combatViews.ts
description: "The views built from combat state for each screen (ADR-0014, 0015, 0027, 0039)."
---

# Combat Tracker and Turn Order Strip

Read-only views of [Combat](combat-and-combatant.md), built in `src/core/session/combatViews.ts`: the DM's Combat
Tracker (`combatView`) and the players' Turn Order Strip (`stripView`), plus Conditions and Token marks.

## Why this shape

They change nothing; Session puts them in its screen models. The Strip is live but shows only monsters whose Token
players have seen as Sent, and keeps a monster's card until End combat once seen (`shownIds`), so a vanishing card
never gives away where it went. It never shows initiative; sides and Health are drawn in colour (ADR-0039), and a
hidden Health Description also hides that a monster is Dead.

## Shape

- `combatView`, `combatConditions`, `tokenConditions`, `playerTokenWithMarks`, `stripView`, `healthMark`.
- DM: `src/renderer/src/dm/CombatTracker.tsx`, `TurnBox.tsx`, `Details.tsx`, `TurnBar.tsx`, `CombatTabBar.tsx`, `StartCombatDialog.tsx`. The first
  five are the Combat column (ADR-0038): during Combat the Details have a tab beside the Turn box's while a Token, PC or Lair is
  selected (`combatTabs.ts` decides which is open and when there are tabs, held by `useCombatTabs.ts` in `App`), and the Turn bar stands in for a closed tracker during Combat. The Turn box (`src/core/turnBox.ts`) shows a PC's Combat
  options from its [Character Sheet](character-sheet.md) on its turn. Which of its sections are open is in
  `src/core/turnFolds.ts` (pure), held by `useTurnFolds.ts` in `App`, so it outlives the Turn box; it is not saved. Their bars are `FoldBar.tsx`, which a Character Sheet's sections share.
  The Round is only in the tracker's header and the Turn bar. When what is under the tracker takes room from it, the row the DM clicked, else the active row, stays in view (`useRowInView`).
  A row's + for a Condition always keeps its place, unseen until hover, selection or focus.
  Outside Combat the tracker's header can rest all PCs (`restAllPcs`). A tracker row is one line of numbers and, for a
  monster, one with its saves and reaction (#389); the `.tracker-row` rules in `styles.css` decide what goes beside what.
- Players, in `src/renderer/src/player/`: `stripLayout.ts` places the cards (`handLayout`), `stripLook.ts` decides colours,
  sizes and names (`SIZES`, `raisedName`), `strip.ts` draws them, on whole pixels of the screen so that they stay sharp on every edge, and `cardFlashes.ts` flashes them.

Citations: `src/core/session/combatViews.ts:1`, `:77`, `:88`, `:150`, `:162`, `:189`, `:242`; `src/core/combat.ts:218`;
`src/core/turnBox.ts:47`; `src/core/turnFolds.ts:24`; `src/core/session/combat.ts:301`; `src/renderer/src/player/stripLayout.ts:56`; `stripLook.ts:18`, `:246`;
`strip.ts:166`; `cardFlashes.ts:15`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Session](../project/session.md) (screen models).
- **joins:** [Combat](combat-and-combatant.md), [Condition](condition.md), [Health and Wounds](health-and-wounds.md),
  [Condition Icon](../library/condition-icon.md).
- **looks-like-but-is-not:** Combat state itself.

## If you change this

- **Hits:** `CombatView` / `TurnOrderStripView` in `src/core/types.ts`, the DM and player components above,
  `src/core/turnFolds.test.ts`, `src/renderer/src/dm/combatTabs.test.ts`, `e2e/combatTabs.spec.ts`, `e2e/combatColumn.spec.ts`, `e2e/combatColumnWidth.spec.ts`, `e2e/combatColumnPictures.spec.ts` (the DM's pictures of it), `e2e/trackerRows.spec.ts` (the rows at 280 px, 340 px and wide),
  `e2e/turnBoxFolds.spec.ts`, `src/core/turnOrderStripSession.test.ts`, `e2e/turnOrderStrip.spec.ts`, `e2e/turnOrderStripPictures.spec.ts` (the DM's
  pictures of the Strip).
- **Does not hit:** Combat rules or saved state.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Combat Tracker, Turn box, Turn bar, Details |
| Table View window | Turn Order Strip |

## See

- Source: [`src/core/session/combatViews.ts`](../../../../src/core/session/combatViews.ts)
- As built: [ADR-0014](../../../adr/0014-tracker-bar-and-hand-of-cards.md), [ADR-0027](../../../adr/0027-turn-order-strip-shows-sides-and-health-in-colour.md), [ADR-0039](../../../adr/0039-strip-cards-take-their-sides-colour.md)
