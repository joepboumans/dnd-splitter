---
type: object
cluster: combat
universe: live
status: verified: 2026-12-23 f7b2c6e
title: Character Sheet
entity: src/core/characterSheet.ts
description: "A PC's stats, features and spells, imported from an MPMB PDF for the DM to read (#277)."
---

# Character Sheet

A copy of a player's More Purple More Better (MPMB) sheet on a PC (`Pc.sheet`), read-only in the PC's Detail window.

## Why this shape

The Project keeps a copy, so it works without the PDF; the PDF's path is kept only to import again. The PDF and the
Project may both be someone else's, so neither is trusted: the reader parses and never runs what a sheet holds, main
follows only a stored path that is a local `.pdf`, and `storedCharacterSheet` blanks what a damaged file holds. No window
may name a path: `importCharacterSheet` is a main-only Command. Best effort: what could not be read is listed in
`unreadFields`, never an error. DM-only, with no HP to track.

## Shape

- `CharacterSheet`: `data` (header, abilities, skills, attacks, features, feats, limited features, spells), `sheetVersion`,
  `unreadFields`, `pdfPath`, `importedAt`. `null` in it means blank or unread.
- Command `importCharacterSheet` (`pcId`, or null for a new PC named by `characterName`): replaces the sheet, one undo step.
- `importSheetFile`, `sheetChanged` (modified time after `importedAt`; false when the PDF is gone), `storedPdfPath`.
- `readCharacterSheet` throws `CharacterSheetError` with a message for the DM.
- IPC: `sheet:import`, `sheet:reimport`, `sheet:changed`.

Citations: `src/core/characterSheet.ts:113`, `:120`, `:133`; `src/core/types.ts:155`; `src/core/session/combat.ts:274`;
`src/core/session/index.ts:593`; `src/main/characterSheetFiles.ts:14`, `:36`, `:42`, `:50`;
`src/main/characterSheetReader.ts:23`; `src/main/index.ts:378`, `:945`.

## Connected to

- **owns:** nothing.
- **owned-by:** a PC (`PrepState.pcs`) of the [Project](../project/project.md); no card of its own.
- **joins:** nothing: its spells and attacks are text, not [Spell](../library/spell.md)s.
- **looks-like-but-is-not:** a [Stat Block](../library/stat-block.md), which is a monster's and has HP and actions to use.

## If you change this

- **Hits:** `storedCharacterSheet` (a new field must be read there or loading drops it), `FORMAT_VERSION`,
  `src/main/characterSheetReader.ts` and `characterSheetSpells.ts`, `src/renderer/src/dm/CharacterSheetView.tsx`,
  `src/core/characterSheetSession.test.ts`, `src/main/characterSheetReader.test.ts`, `src/main/characterSheetFiles.test.ts`,
  `e2e/characterSheet.spec.ts`.
- **Does not hit:** the Player Screen, the Turn Order Strip, [Combat](combat-and-combatant.md) or the Library.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | imports from the Detail window or beside Add PC; reads it in the Detail window |
| main process | asks for the PDF, reads it, checks whether it changed |
| Player Screen | none |
| outside: the player's PDF | its field names, corrected against one v13 sheet (#255, #268) |

## See

- Source: [`src/core/characterSheet.ts`](../../../../src/core/characterSheet.ts)
- Spec: #277, decided in #263.
