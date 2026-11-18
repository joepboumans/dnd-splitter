import path from 'node:path'
import { toPosix } from './common.mjs'

/** @typedef {{id:string,outDir:string,depcruise?:object,madge?:object,tplant?:object}} Scope */

const hl = 'docs/architecture/high-level/generated'
const m = (mod) => `docs/architecture/modules/${mod}/generated`

export const scopes = [
  {
    id: 'high-level',
    outDir: hl,
    depcruise: [
      {
        out: `${hl}/deps-high-level.mmd`,
        args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '^src/(core|main|preload|shared|renderer)', '--include-only', '^src/(core|main|preload|shared|renderer)', 'src'],
      },
    ],
    madge: [
      { out: `${hl}/madge-high-level.mmd`, entry: 'src', focus: '^src/(core/index|main/index|preload/index|shared/api|renderer/src/(dm/main|player/main))$' },
    ],
    tplant: [],
  },
  {
    id: 'core',
    outDir: m('core'),
    depcruise: [
      { out: `${m('core')}/deps-core-overview.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '4', '--include-only', '^src/core', 'src/core'] },
      { out: `${m('core')}/deps-core-session.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '3', '--include-only', '^src/core', 'src/core/session.ts'] },
      { out: `${m('core')}/deps-core-combat.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '3', '--include-only', '^src/core', 'src/core/combat.ts', 'src/core/combatSetup.ts', 'src/core/conditions.ts', 'src/core/groups.ts', 'src/core/turnExpiry.ts', 'src/core/turnOrderStrip.ts'] },
      { out: `${m('core')}/deps-core-library-converters.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '4', '--include-only', '^src/core', 'src/core/library.ts', 'src/core/libraryFeatureTemplates.ts', 'src/core/spells.ts', 'src/core/open5eWeb.ts', 'src/core/featureTemplates.ts', 'src/core/featurePicker.ts', 'src/core/templatePlaceholders.ts', 'src/core/spellDraft.ts', 'src/core/statBlockDraft.ts', 'src/core/featureTemplateDraft.ts', 'src/core/converters'] },
    ],
    madge: [{ out: `${m('core')}/madge-core.mmd`, entry: 'src/core', focus: 'src/core' }],
    tplant: [
      { out: `${m('core')}/domain-types.puml`, inputs: ['src/core/types.ts'] },
      { out: `${m('core')}/session-contracts.puml`, inputs: ['src/core/session.ts', 'src/core/projectFile.ts'] },
    ],
  },
  {
    id: 'main',
    outDir: m('main'),
    depcruise: [
      { out: `${m('main')}/deps-main.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '3', '--include-only', '^src/(main|core|shared)', 'src/main'] },
      { out: `${m('main')}/deps-main-shell.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '3', '--include-only', '^src/(main|shared)', 'src/main'] },
    ],
    madge: [{ out: `${m('main')}/madge-main.mmd`, entry: 'src/main', focus: 'src/(main|shared)' }],
    tplant: [{ out: `${m('main')}/main-structures.puml`, inputs: ['src/main/projectStore.ts', 'src/main/libraryStore.ts', 'src/main/displays.ts'] }],
  },
  {
    id: 'preload',
    outDir: m('preload'),
    depcruise: [{ out: `${m('preload')}/deps-preload.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '3', '--include-only', '^src/(preload|shared)', 'src/preload'] }],
    madge: [{ out: `${m('preload')}/madge-preload.mmd`, entry: 'src/preload', focus: 'src/(preload|shared)' }],
    tplant: [],
  },
  {
    id: 'shared',
    outDir: m('shared'),
    depcruise: [{ out: `${m('shared')}/deps-shared.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '3', '--include-only', '^src/(shared|core)', 'src/shared'] }],
    madge: [{ out: `${m('shared')}/madge-shared.mmd`, entry: 'src/shared', focus: 'src/shared' }],
    tplant: [{ out: `${m('shared')}/shared-api.puml`, inputs: ['src/shared/api.ts', 'src/shared/panelWidths.ts', 'src/shared/displayNames.ts'] }],
  },
  {
    id: 'renderer-dm',
    outDir: m('renderer-dm'),
    depcruise: [
      { out: `${m('renderer-dm')}/deps-renderer-dm.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '3', '--include-only', '^src/(renderer/src/dm|renderer/src/api|renderer/src/render|shared|core)', 'src/renderer/src/dm'] },
      {
        out: `${m('renderer-dm')}/deps-renderer-dm-tools.mmd`,
        args: [
          '--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '3',
          '--include-only', '^src/(renderer/src/dm/(tools|MapView|selectTool|multiSelect|areaHit|placeEffect|spellSearch|contextPanel|stableView)|core/(types|grid|areaEffects|effectMarkers|geometry|mapPieces|playerZoom|spells|combat|conditions|turnOrderStrip|dragOrder|tokens))',
          'src/renderer/src/dm/tools', 'src/renderer/src/dm/MapView.ts',
        ],
      },
    ],
    madge: [{ out: `${m('renderer-dm')}/madge-renderer-dm.mmd`, entry: 'src/renderer/src/dm', focus: 'src/renderer/src/(dm|api|render)|src/(shared|core)' }],
    tplant: [{ out: `${m('renderer-dm')}/dm-controllers.puml`, inputs: ['src/renderer/src/dm/MapView.ts', 'src/renderer/src/dm/tools/context.ts', 'src/renderer/src/dm/tools/liveMarkerDrag.ts', 'src/renderer/src/dm/tools/markerDrag.ts', 'src/renderer/src/dm/combatTrackerRules.ts'] }],
  },
  {
    id: 'renderer-player',
    outDir: m('renderer-player'),
    depcruise: [{ out: `${m('renderer-player')}/deps-renderer-player.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '3', '--include-only', '^src/(renderer/src/player|renderer/src/api|renderer/src/render|shared|core)', 'src/renderer/src/player'] }],
    madge: [{ out: `${m('renderer-player')}/madge-renderer-player.mmd`, entry: 'src/renderer/src/player', focus: 'src/renderer/src/(player|api|render)|src/(shared|core)' }],
    tplant: [{ out: `${m('renderer-player')}/player-structures.puml`, inputs: ['src/renderer/src/player/layout.ts', 'src/renderer/src/player/strip.ts', 'src/renderer/src/player/transition.ts'] }],
  },
  {
    id: 'renderer-render',
    outDir: m('renderer-render'),
    depcruise: [{ out: `${m('renderer-render')}/deps-renderer-render.mmd`, args: ['--config', '.dependency-cruiser.cjs', '--output-type', 'mermaid', '--collapse', '3', '--include-only', '^src/(renderer/src/render|core)', 'src/renderer/src/render'] }],
    madge: [{ out: `${m('renderer-render')}/madge-renderer-render.mmd`, entry: 'src/renderer/src/render', focus: 'src/renderer/src/render|src/core' }],
    tplant: [{ out: `${m('renderer-render')}/render-structures.puml`, inputs: ['src/renderer/src/render/fog.ts', 'src/renderer/src/render/tokens.ts', 'src/renderer/src/render/mapPieces.ts', 'src/renderer/src/render/inverseRegion.ts', 'src/renderer/src/render/mistFilter.ts'] }],
  },
]