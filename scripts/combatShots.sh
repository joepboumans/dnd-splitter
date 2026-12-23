#!/bin/bash
# combatShots.sh <checkout> <folder> ["A Fold|B Rail@wide"]
# PROTOTYPE (#356): copies this checkout to WSL's own disk, builds once, takes each variant's pictures on its own hidden screen.
src=$1; out=$2; dir=/tmp/combat-fit
mkdir -p $dir "$out"
rsync -a --delete --exclude node_modules --exclude .git --exclude out --exclude '.proto-*' "$src/" $dir/
cd $dir || exit 1
ln -sfn "$HOME/projects/dnd-splitter/node_modules" node_modules
find scripts -type f -exec sed -i 's/\r$//' {} +
npx electron-vite build > build.log 2>&1 || { tail -20 build.log; exit 1; }
IFS="|" read -ra names <<< "${3:-As #354|A Fold|B Rail|C Tabs}"
for n in "${names[@]}"; do
  v=${n%@wide}; wide=; [ "$v" != "$n" ] && wide=1
  while [ "$(jobs -rp | wc -l)" -ge 2 ]; do wait -n; done
  ( log="$dir/run-${n// /_}.log"
    E2E_WIDE=$wide E2E_SHOTS="$out" E2E_HIDDEN=1 xvfb-run -a -s "-screen 0 1920x1080x24" sh scripts/with-window-manager.sh sh scripts/playwright.sh test e2e/combatFitProto.spec.ts -g "$v" --output "$dir/res-${n// /_}" > "$log" 2>&1
    grep -vE '^\s*$' "$log" | head -45 ) &
done
wait
