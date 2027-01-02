---
type: object
cluster: project
universe: live
status: verified: 2027-01-02 8abb2fc8
title: Project file
entity: src/core/projectFile.ts
description: "The self-contained .dndsplit format and its versions (ADR-0005)."
---

# Project file

The `.dndsplit` file: a zip of `project.json` (`{ formatVersion, state }`) and the images the Project uses.

## Why this shape

Self-contained (ADR-0005): a Project opens on another machine with every image it needs. Each shape change bumps
`FORMAT_VERSION` and adds a `MIGRATIONS` step, so `readProjectFile` hands Session only current-format state, and a
file from a newer app is refused instead of misread.

## Shape

- `FORMAT_VERSION = 32`; `MIGRATIONS[n]` turns format n into n + 1.
- Zip entries: `project.json`, `map-images/`, `token-images/`, `condition-icons/`, `handout-images/`,
  `marker-textures/`.
- Format 31 adds `windowArrangement` (#401): names of Notes and Library items, and all the text of a Feature Template whose window is open, as
  that is its id (#398), readable by whoever gets the file. A kind of item or a section that a version does not know is left out as it opens, so
  adding one needs no new format
  (`src/core/projectFile.ts:253`, `src/core/windowArrangement.ts:18`, `src/core/session/state.ts:320`).
- Format 32 adds to it where each Story Board was left (#530): `view` of a window, and `closedBoards`. An older file has neither and needs no change, but an older app would drop
  them at its next save, so the number went up.
- `writeProjectFile` / `readProjectFile`; Session's `save()` keeps only images still in use.

Citations: `src/core/projectFile.ts:9`, `:21`, `:259`, `:265`, `:298`, `:319`, `:329`; `src/core/session/index.ts:526`, `:594`.

## Connected to

- **owns:** nothing; it is the saved form of [Project](project.md).
- **owned-by:** [Session](session.md) (`save` / `load`, the only importer of this file).
- **joins:** `src/main/index.ts` reads and writes it (`:109`, `:403`, `:1092`); `src/main/projectStore.ts` autosaves.
- **looks-like-but-is-not:** the Library folder ([Library](../library/library.md)), which has its own schema.

## If you change this

- **Hits:** `FORMAT_VERSION` and a new `MIGRATIONS` entry, `src/core/projectFile.test.ts`, every older saved file.
- **Does not hit:** the Library, settings, or the Notes folder.

## Surfaces

| Surface | Role |
|---|---|
| DM | opens and saves `.dndsplit` files |
| main process | writes atomically, autosaves |
| outside: files from other machines and versions | migrated on read; newer formats refused |

## See

- Source: [`src/core/projectFile.ts`](../../../../src/core/projectFile.ts)
- As built: [ADR-0005](../../../adr/0005-self-contained-project-file.md)
