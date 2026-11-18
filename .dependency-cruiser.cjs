/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'warn',
      comment: 'Architecture graphs should surface cycles but W1 check must not fail on existing cycles.',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules|^out|^release|\\.rendered|\\.git|^docs/architecture/\\.tools',
    },
    exclude: {
      path: 'node_modules|(^|/)out($|/)|(^|/)release($|/)|(^|/)dist($|/)|(^|/)\\.rendered($|/)|(^|/)docs/architecture/\\.tools($|/)|\\.test\\.|\\.spec\\.|(^|/)e2e($|/)|__tests__|(^|/)testing\\.ts$|Fixtures\\.ts$',
    },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    combinedDependencies: true,
    reporterOptions: {
      dot: {
        collapsePattern: [
          'node_modules/(@[^/]+/[^/]+|[^/]+)',
          '^src/renderer/src/dm/tools($|/)',
          '^src/renderer/src/dm($|/)',
          '^src/renderer/src/player($|/)',
          '^src/renderer/src/render($|/)',
          '^src/core/converters($|/)',
        ],
      },
      archi: {
        collapsePattern:
          '^(src/core/converters|src/core|src/main|src/preload|src/shared|src/renderer/src/dm/tools|src/renderer/src/dm|src/renderer/src/player|src/renderer/src/render|node_modules/(@[^/]+/[^/]+|[^/]+))',
      },
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  },
}