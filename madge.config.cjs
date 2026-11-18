/** @type {import('madge').MadgeConfig} */
module.exports = {
  fileExtensions: ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'],
  tsConfig: 'tsconfig.json',
  excludeRegExp: [
    'node_modules',
    '(^|[\\\\/])out([\\\\/]|$)',
    '(^|[\\\\/])release([\\\\/]|$)',
    '(^|[\\\\/])dist([\\\\/]|$)',
    '(^|[\\\\/])\\.rendered([\\\\/]|$)',
    '(^|[\\\\/])docs[\\\\/]architecture[\\\\/]\\.tools([\\\\/]|$)',
    '\\.(test|spec)\\.',
    '(^|[\\\\/])e2e([\\\\/]|$)',
    '__tests__',
    '(^|[\\\\/])testing\\.ts$',
    'Fixtures\\.ts$',
  ],
  detectiveOptions: {
    ts: { skipTypeImports: false },
    tsx: { skipTypeImports: false },
  },
}