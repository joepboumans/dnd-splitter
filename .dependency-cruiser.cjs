/** @type {import('dependency-cruiser').IConfiguration} */
// Used by `npm run arch:module` (scripts/arch/module.mjs) to draw the import graphs.
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'warn',
      comment: 'Surface import cycles in the graphs without failing the run.',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules|^out|^release|\\.git',
    },
    exclude: {
      path: 'node_modules|(^|/)out($|/)|(^|/)release($|/)|(^|/)dist($|/)|\\.test\\.|\\.spec\\.|(^|/)e2e($|/)|__tests__|(^|/)testing\\.ts$|Fixtures\\.ts$',
    },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    combinedDependencies: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  },
}
