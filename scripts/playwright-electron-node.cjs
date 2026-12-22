// Loaded with --require when Playwright runs on Electron's Node (scripts/playwright.sh). The Electron app Playwright
// launches must start as Electron, so it must not inherit ELECTRON_RUN_AS_NODE or this NODE_OPTIONS; otherwise it fails
// with "bad option: --remote-debugging-port".
const cp = require('child_process')
const spawn = cp.spawn
cp.spawn = function (command, args, options) {
  if (Array.isArray(args) && args.some((a) => String(a).includes('electron/loader.js')) && options?.env) {
    const env = { ...options.env }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.NODE_OPTIONS
    options = { ...options, env }
  }
  return spawn.call(this, command, args, options)
}
