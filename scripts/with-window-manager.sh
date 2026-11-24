#!/bin/sh
# Runs a command on the X screen in $DISPLAY with a window manager, so windows can be maximized there.
# Used by `npm run test:e2e:hidden` inside xvfb-run, whose bare X screen has no window manager of its own.
# Usage: with-window-manager.sh <command> [args...]
set -e
if ! command -v openbox >/dev/null 2>&1; then
  echo "with-window-manager.sh: openbox is not installed (sudo apt install openbox)" >&2
  exit 1
fi
openbox --sm-disable --config-file "$(dirname "$0")/openbox-e2e.xml" >/dev/null 2>&1 &
wm=$!
trap 'kill $wm 2>/dev/null' EXIT INT TERM
# Wait until openbox has claimed the screen.
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if xprop -root _NET_SUPPORTING_WM_CHECK >/dev/null 2>&1; then break; fi
  sleep 0.2
done
"$@"
