---
type: process
status: verified: 2027-01-02 da906386
title: App update
description: "Checks GitHub Releases at start, downloads in the background, installs on quit or Restart now."
consumes: []
produces: []
---

# App update

The app updates itself from GitHub Releases (#281) with electron-updater.

## Input → Movement → Output

A published GitHub Release (from `.github/workflows/release.yml`). Three seconds after the DM View's page is there, unless the DM
turned it off, the app checks; a newer version downloads in the background. Output: `updateReady` in the status,
installed on quit or when the DM picks Restart now.

## Why this shape

Never restarts by itself: a DM mid-session must not lose the table. Offline or any failure shows nothing and the next
start tries again. Prereleases are never offered. In `npm run dev` nothing is checked (#329).
electron-updater is loaded at the first check, and never when the app is not packaged: loading it held up every start
(#513). The release workflow refuses to overwrite assets of an already published release, and publishes a draft the owner
reviews.

## Steps

1. `new Updates(load, …, app.isPackaged)`: the first check calls `load` (the next one again, if that failed), then sets auto-download, install on quit, no prereleases
   (`src/main/index.ts:105`; `src/main/updates.ts:15`, `:38`).
2. `updates.start(settings.checkForUpdates)` after the DM View's page is there (`UPDATE_CHECK_DELAY_MS`;
   `src/main/index.ts:70`, `:1115`; `src/main/updates.ts:54`).
3. `update-downloaded` → `readyVersion` → `sendStatus` (`src/main/updates.ts:44`).
4. DM: `dm:check-for-updates` → `check()`; `dm:restart-to-install` → `quitAndInstall`; `dm:set-check-for-updates`
   (`src/main/index.ts:503`, `:505`, `:497`).
5. Release: tag `v*` → workflow builds a draft (`.github/workflows/release.yml:1`, `:8`, `:37`); feed: `package.json` `build.publish`.

## If you change this

- **Hits:** `src/main/updates.ts`, `src/main/updates.test.ts`, `package.json` `build`, the release workflow, the
  Updates page of Settings in the DM View (`src/renderer/src/dm/settingsPages.tsx`).
- **Does not hit:** Projects, the Library, or core.

## Surfaces

| Surface | Role |
|---|---|
| GitHub Releases | the feed (outside the tree) |
| DM | Check for updates, Restart now |

## See

- Source: [`src/main/updates.ts`](../../../src/main/updates.ts)
