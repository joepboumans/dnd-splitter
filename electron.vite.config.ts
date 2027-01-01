import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

/**
 * Takes each Phosphor icon from its own file in a build. The package's main file names all 1512 icons, and a build reads
 * every file it names before it drops the ones the app never shows (docs/research/load-times.md). Only in a build: for
 * `npm run dev` Vite makes one file of the whole package, once.
 */
export const onlyUsedIcons = (): Plugin => ({
  name: 'only-used-icons',
  apply: 'build',
  transform(code, id) {
    if (id.includes('node_modules') || !code.includes('@phosphor-icons/react')) return null
    const own = code.replace(/import\s*\{([^}]*)\}\s*from\s*["']@phosphor-icons\/react["'];?/g, (_, names: string) =>
      names
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
        // `XIcon` or `XIcon as Close`; X.es.js exports XIcon. Only IconContext is no icon.
        .map((name) => `import { ${name} } from '@phosphor-icons/react/dist/${/^IconContext\b/.test(name) ? 'lib/context' : `csr/${name.replace(/(Icon)?( as .*)?$/, '')}`}';`)
        .join(' '),
    )
    return { code: own, map: null }
  },
})

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    plugins: [react(), onlyUsedIcons()],
    // `npm run dev` prepares the DM View's modules while Electron still starts.
    server: { warmup: { clientFiles: ['./dm.html'] } },
    build: {
      rollupOptions: {
        input: {
          dm: resolve(__dirname, 'src/renderer/dm.html'),
          player: resolve(__dirname, 'src/renderer/player.html'),
        },
      },
    },
  },
})
