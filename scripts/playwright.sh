#!/bin/sh
# Runs the Playwright CLI on Electron's bundled Node, which is new enough for Playwright even where the system Node is
# not (Playwright needs Node 20+). Usage: playwright.sh <playwright args...>, e.g. `playwright.sh test e2e/foo.spec.ts`.
set -e
here=$(cd "$(dirname "$0")" && pwd)
electron=$(node -e "console.log(require('electron'))")
ELECTRON_RUN_AS_NODE=1 NODE_OPTIONS="--require=$here/playwright-electron-node.cjs" exec "$electron" node_modules/@playwright/test/cli.js "$@"
