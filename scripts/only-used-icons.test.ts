import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { build, type Rollup } from 'vite'
import { onlyUsedIcons } from '../electron.vite.config'

/** Builds one source file as the app's are built, and gives the built code and the icon files that were read for it. */
async function built(source: string) {
  const entry = resolve(__dirname, '../src/renderer/src/dm/icons-test.tsx')
  const read: string[] = []
  const output = (await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [onlyUsedIcons(), { name: 'one-source', resolveId: (id) => (id === entry ? id : null), load: (id) => (id === entry ? source : null), moduleParsed: ({ id }) => void read.push(id) }],
    build: { write: false, minify: false, lib: { entry, formats: ['es'] }, rollupOptions: { external: ['react'] } },
  })) as Rollup.RollupOutput[]
  return { code: output[0].output[0].code, icons: read.filter((id) => id.includes('@phosphor-icons')).map((id) => id.split('/dist/')[1]) }
}

test('a build reads only the icons the app imports, also one under another name', async () => {
  const { code, icons } = await built(`
    import { IconContext, MinusIcon as Less, XIcon, type Icon } from '@phosphor-icons/react'
    export const shown: Icon[] = [XIcon, Less]
    export { IconContext }
  `)
  expect(icons.sort()).toEqual(['csr/Minus.es.js', 'csr/X.es.js', 'defs/Minus.es.js', 'defs/X.es.js', 'lib/IconBase.es.js', 'lib/context.es.js'])
  expect(code).toContain('displayName = "XIcon"')
  expect(code).toContain('displayName = "MinusIcon"')
}, 60_000)

test('an icon that does not exist fails the build', async () => {
  await expect(built(`import { NoSuchIcon } from '@phosphor-icons/react'\nexport const shown = NoSuchIcon`)).rejects.toThrow(/NoSuch/)
}, 60_000)
