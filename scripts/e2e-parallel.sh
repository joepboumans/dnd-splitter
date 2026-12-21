#!/bin/sh
# Runs the e2e suite as E2E_SHARDS shards at once (default 6), each on its own hidden X screen, so the apps cannot
# take each other's focus. Extra arguments go to every shard (e.g. spec files). Prints one merged report.
set -e
shards=${E2E_SHARDS:-6}
blobs=test-results/blobs
rm -rf "$blobs"
npx electron-vite build
pids=""
i=1
while [ "$i" -le "$shards" ]; do
  PLAYWRIGHT_BLOB_OUTPUT_FILE="$blobs/shard-$i.zip" E2E_HIDDEN=1 \
    xvfb-run -a -s "-screen 0 1920x1080x24" sh scripts/with-window-manager.sh \
    sh scripts/playwright.sh test --shard="$i/$shards" --reporter=blob --output="test-results/shard-$i" "$@" >/dev/null 2>&1 &
  pids="$pids $!"
  # xvfb-run -a picks a free display; starting them all at once can race for the same one.
  sleep 1
  i=$((i + 1))
done
status=0
for pid in $pids; do wait "$pid" || status=1; done
sh scripts/playwright.sh merge-reports --reporter=line "$blobs" || status=1
exit $status
