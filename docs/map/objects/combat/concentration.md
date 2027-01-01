---
type: object
cluster: combat
universe: live
status: verified: 2027-01-01 ab5a0ff8
title: Concentration
entity: src/core/concentration.ts
description: "A Combatant holding a concentration spell: save DCs and the markers it cast."
---

# Concentration

The Concentrating mark on a Combatant holding a concentration spell (`Concentration`): at most one each, optionally
naming the spell, ending like a Condition.

## Why this shape

The app reminds, it never decides: damage to a Concentrating monster raises a save notice with its DC, and the mark
ending offers the Effect Markers that Combatant cast for removal. Nothing is removed by itself. A new mark replaces
(and so ends) the old one. Placing a concentration Spell's marker in Combat marks its caster: the Combatant of the Token,
or of the PC when placed from its [Character Sheet](character-sheet.md) (#442). A PC takes damage outside the app, so it gets
no save notice.

## Shape

- `Concentration`: `id`, `combatantId`, `spell?`, `ends?`.
- `ConcentrationNotice`: `save` (`dc`) or `markers` (`markerIds`).
- `concentrationSaveDc`: half the damage, at least 10. At 0 HP the mark ends.
- `concentrationOfSpell`: the concentration a Spell or a PC's version of one takes, with the Rounds of its duration ("Up to 1 minute" is 10),
  or null. Only rounds and minutes give the mark an end.
- Session: `afterHpChange`, `markConcentrating`, `concentrateOn`, `endConcentration`, `offerCastMarkers`; Commands
  `setConcentration`, `loseConcentration`, `clearConcentration`, `setConcentrationDuration`,
  `dismissConcentrationNotice`.

Citations: `src/core/concentration.ts:8`, `:20`, `:25`; `src/core/areaEffects.ts:251`;
`src/core/session/combat.ts:228`, `:679`, `:691`, `:704`, `:717`, `:726`.

## Connected to

- **owns:** its notices.
- **owned-by:** [Combat](combat-and-combatant.md) (`concentration`, `concentrationNotices`).
- **joins:** [Effect Marker](../effects/effect-marker.md) (`casterTokenId`, `casterPcId`), [Spell area](../effects/spell-area.md)
  (`concentration`), [Health and Wounds](health-and-wounds.md) (damage).
- **looks-like-but-is-not:** a [Condition](condition.md).

## If you change this

- **Hits:** `src/core/session/combat.ts`, the tracker's notices, `src/renderer/src/render/concentrationRing.ts`, `src/renderer/src/dm/ConcentrateButton.tsx`,
  `src/core/concentrationSession.test.ts`, `concentrationSpellSession.test.ts`, `pcConcentrationSession.test.ts`, `areaEffects.test.ts`, `pcSpells.test.ts`,
  `e2e/concentrationRing.spec.ts`, `e2e/characterSheet.spec.ts`.
- **Does not hit:** Effect Markers' own lifetime.

## Surfaces

| Surface | Role |
|---|---|
| DM View | marks, notices, ring on the Token |
| Table View window | ring on the Token |

## See

- Source: [`src/core/concentration.ts`](../../../../src/core/concentration.ts)
