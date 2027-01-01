---
type: process
status: verified: 2026-12-27 19868fa
title: Save and Load
description: "Autosave, Save as, opening a Project and reopening the last one at start."
consumes: [../objects/project/session.md]
produces: [../objects/project/project-file.md]
---

# Save and Load

How a Project reaches disk and comes back: autosave after changes, Save as, Open, New, the sample, and reopening the
last Project at start.

## Input → Movement → Output

Session state goes through `save()` into `.dndsplit` bytes, written atomically to the Project's path, or to a
recovery file in `userData/unsaved/` when it has none. Load reads the bytes, migrates them to the current format and
builds a new Session that replaces the old.

## Why this shape

No Save button to forget: every saved change is written 800 ms later, and pending saves flush before quit and before
switching Projects. A temp file and rename mean a crash never leaves half a Project. An unsaved Project still has a
file, so nothing is lost. Opening another Project blacks out the Table View window (ADR-0006).

## Steps

1. `changed()` → `autosaver.schedule()`; `Autosaver` debounces by `AUTOSAVE_DELAY_MS` = 800 (`src/main/index.ts:69`, `:105`;
   `src/main/projectStore.ts:23`).
2. `saveNow` → `writeFileAtomic(savePath(), session.save())`; `savePath` makes a recovery file when there is no path
   (`src/main/index.ts:91`, `:107`; `src/main/projectStore.ts:7`).
   A change of the DM View's windows (`dm:arrange-windows`, #401) schedules a save without a broadcast (`src/main/index.ts:417`, `:421`).
3. `Session.save` keeps only images still in use → `writeProjectFile` (`src/core/session/index.ts:523`).
4. Open: dialog → `Session.load` → `blackOutTableViewWindow` → [Library intake](library-import.md) → `replaceSession`
   (flush, swap, remember the path, save, broadcast) (`src/main/index.ts:500`, `:183`).
5. `readProjectFile` refuses newer formats and runs `MIGRATIONS` (`src/core/projectFile.ts:316`, `:258`).
6. Start: `openLastProject` from `settings.lastProjectPath` (`src/main/index.ts:1125`); quit: `autosaver.flush()` (`:1171`).

## If you change this

- **Hits:** `src/main/index.ts` lifecycle, `src/main/projectStore.ts`, `FORMAT_VERSION` and `MIGRATIONS`,
  `src/main/projectStore.test.ts`, `src/core/projectFile.test.ts`.
- **Does not hit:** the Library folder, except through intake.

## Surfaces

| Surface | Role |
|---|---|
| DM | Open, New, sample, Save as |
| disk | the `.dndsplit` file, `userData/unsaved/`, `settings.json` |
| outside: `settings.json` | holds `lastProjectPath`, `libraryFolder`, `lastNotesFolder`, `playerDisplayId`, `appearance`, `movedToDefaultTheme`, `checkForUpdates`, `animations` |
| outside: `userData/unsaved/` | recovery files; reopened at start |

## See

- Objects: [Project file](../objects/project/project-file.md), [Project](../objects/project/project.md)
- Source: [`src/main/index.ts`](../../../src/main/index.ts)
- As built: [ADR-0005](../../adr/0005-self-contained-project-file.md)
