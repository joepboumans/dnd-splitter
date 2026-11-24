#!/usr/bin/env bash
# [DEBUG-139] Runs `npm run dev` with an input-event recorder attached, for "Highlighting text breaks every input field".
# Use it instead of `npm run dev`. Closing the app ends the session, and the log is analysed for lost keystrokes.
# Local only: listed in .git/info/exclude, never committed. Delete the folder once the bug is diagnosed.
set -u
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$DIR/../.." && pwd)"
LOG="$DIR/logs/$(date +%Y-%m-%d-%H%M%S).log"
cd "$REPO"
setsid npm run dev -- --remoteDebuggingPort 9223 > "$DIR/logs/last-dev-output.txt" 2>&1 &
DEV=$!
cleanup() { kill -- "-$DEV" 2>/dev/null; }
trap cleanup EXIT INT TERM
echo "Recording to $LOG (close the app to stop)"
ELECTRON_RUN_AS_NODE=1 "$(node -e "console.log(require('electron'))")" "$DIR/recorder.mjs" "$LOG"
node "$DIR/find-lost-keys.mjs" "$LOG"
