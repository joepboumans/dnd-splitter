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

/**
 * Has `npm run dev` prepare the DM View's modules while Electron still starts. Vite's own `server.warmup` begins too soon: when its
 * cache is empty it holds up Vite's search for the packages to bundle, and that start takes longer (docs/research/load-times.md).
 */
export const prepareDmView = (): Plugin => ({
  name: 'prepare-dm-view',
  apply: 'serve',
  configureServer(server) {
    server.httpServer?.once('listening', async () => {
      // Finding a package waits for that search to end. With a filled cache there is none.
      await server.pluginContainer.resolveId('react', resolve(server.config.root, 'src/dm/main.tsx'))
      await server.warmupRequest('/src/dm/main.tsx')
    })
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
    plugins: [react(), onlyUsedIcons(), prepareDmView()],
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
