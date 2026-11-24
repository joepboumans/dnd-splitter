# Graph Report - dnd-splitter  (2026-11-24)

## Corpus Check
- 419 files · ~309,361 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 40 file(s) not represented in the graph (top: .mmd 28, .puml 7, (none) 4)

## Summary
- 3240 nodes · 8669 edges · 154 communities (136 shown, 18 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 337 edges (avg confidence: 0.85)
- Token cost: 494,340 input · 0 output

## Community Hubs (Navigation)
- E2E Playwright Specs
- Combat Controls UI
- Library Editing
- DM App Shell & Keys
- Architecture Diagram Tooling
- Player Display Selection
- Agent Workflow Skills
- Combat Tracker Rows
- Spell Area Effects
- Context Panels
- DM MapView Controller
- Glossary & Combat ADRs
- Conditions
- Concentration Session Tests
- 5etools Converter
- Session Diff & Recent Spells
- Tracker Bar & Card Hand ADRs
- Combatant HP & Initiative
- Open5e Web Import
- Open5e Converter
- Map Tools & Calibration
- Electron & Send-Only ADRs
- Library Filters
- Library Store Images & IPC
- Preload API Surface
- Row Drag Ordering
- Shared DTOs & Library Schema
- Project Store & Autosave
- Token Glide Transitions
- Concentration Rules
- Library Transfer API
- Token Tool
- Tool Rail & Help
- Stat Block Drafts
- Combat Groups & Placement
- Effect Markers
- Feature Templates
- Marker Dragging
- Start Combat Dialog
- Player Layout & Entry
- Initiative Ordering
- Converter Contract
- Library Feature Templates
- Core Types
- Open5e Fixtures & Tests
- Feature Picker
- Custom Conditions
- Triage & Wayfinder Skills
- Project File Format
- Improved Initiative Converter
- Map Pieces Core
- Map Shapes & Callbacks
- Table Scale
- Library & Project ADRs
- Turn Strip Look
- Token Images
- Content IDs & dd2vtt
- Player Zoom
- Fog Regions
- Movement Measuring
- Multi-file Import ADR
- Group Tidying
- Geometry
- Groups Session Tests
- Turn Strip Cards
- Fog Layer Rendering
- Wizard Shell Library
- Map Pieces Session Tests
- Session Dispatch Tests
- Map Image Loading
- Card Flashes
- Teach Skill Formats
- High-level Architecture
- Spell Drafts
- TypeScript Config
- Issue Tracker Templates
- Map Pieces ADR
- Area Hit Testing
- Turn Banner
- Display Names
- Electron Builder Config
- Spell Search ADR
- Architecture Workstreams
- Dependency Graph Docs
- Player Screen Renderer Docs
- Package Dependencies
- Dev Dependencies
- Map Backdrop Colour
- Lair Combat Tests
- Combat Setup Rows
- Strip Size Settings
- Core Module Docs
- Identify Displays
- Movement Readout
- Start Combat Tests
- Turn Order Strip Edges
- TDD Skill
- npm Scripts
- Skills Setup & Labels
- Main Module Docs
- Place Area Tool
- Combat Session Tests
- Retro Skill
- Third-party Notices
- Strip Session Tests
- UI Prototype Skill
- Agent Brief Writing
- Player Zoom ADRs
- Map Size
- Domain Docs Setup
- ask-matt Agent Config
- grill-me Agent Config
- grill-with-docs Agent Config
- handoff Agent Config
- implement Agent Config
- implement-spec Agent Config
- improve-arch Agent Config
- retro Agent Config
- setup-skills Agent Config
- teach Agent Config
- to-questionnaire Agent Config
- to-spec Agent Config
- to-tickets Agent Config
- triage Agent Config
- wait-what Agent Config
- wayfinder Agent Config
- Electron Vite Build
- Unsent Changes Text
- Mocking Guidance
- code-review Agent Config
- codebase-design Agent Config
- diagnosing-bugs Agent Config
- HITL Loop Script
- domain-modeling Agent Config
- grilling Agent Config
- pr Agent Config
- prototype Agent Config
- research Agent Config
- tdd Agent Config
- wizard Agent Config
- writing-for-agents Agent Config
- Domain Docs Guide
- GitHub Issue Tracker
- IPC Command Flow
- Research Skill
- Stable View
- Electron Display Types
- Skills README
- Questionnaire Skill
- Wizard Skill
- Triage Labels
- Vite

## God Nodes (most connected - your core abstractions)
1. `Session` - 139 edges
2. `vitest` - 87 edges
3. `Point` - 74 edges
4. `DnD Splitter Glossary` - 66 edges
5. `isRecord()` - 58 edges
6. `App()` - 53 edges
7. `StatBlock` - 51 edges
8. `MapView` - 47 edges
9. `DndSplitterApi` - 46 edges
10. `solidPng()` - 40 edges

## Surprising Connections (you probably didn't know these)
- `Fog of war (Not yet specified)` --semantically_similar_to--> `Fog`  [AMBIGUOUS] [semantically similar]
  .claude/skills/wayfinder/SKILL.md → GLOSSARY.md
- `Built-in SRD 5.1 spell area table` --semantically_similar_to--> `src/core/srdSpellAreas.json`  [INFERRED] [semantically similar]
  docs/adr/0013-combat-tracker-is-live.md → THIRD_PARTY_NOTICES.md
- `Opinionated terms with _Avoid_ aliases` --semantically_similar_to--> `GLOSSARY.md (domain glossary)`  [INFERRED] [semantically similar]
  .claude/skills/teach/GLOSSARY-FORMAT.md → .claude/skills/setup-matt-pocock-skills/domain.md
- `Token` --conceptually_related_to--> `ADR-0010 Tokens change only on Send`  [INFERRED]
  GLOSSARY.md → docs/adr/0010-tokens-change-only-on-send.md
- `Session core (src/core)` --references--> `.dndsplit Project file (zip)`  [INFERRED]
  README.md → docs/adr/0005-self-contained-project-file.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Grilling interview family** — _claude_skills_grilling_skill, _claude_skills_grill_me_skill, _claude_skills_grill_with_docs_skill, _claude_skills_improve_codebase_architecture_skill [EXTRACTED 1.00]
- **Deep-module vocabulary** — _claude_skills_codebase_design_skill_deep_module, _claude_skills_codebase_design_skill_interface, _claude_skills_codebase_design_skill_seam, _claude_skills_codebase_design_skill_adapter, _claude_skills_codebase_design_skill_leverage, _claude_skills_codebase_design_skill_locality [EXTRACTED 1.00]
- **Main flow build and ship stage** — _claude_skills_implement_skill, _claude_skills_implement_spec_skill, _claude_skills_code_review_skill, _claude_skills_pr_skill [EXTRACTED 1.00]
- **Issue tracker backend templates** — _claude_skills_setup_matt_pocock_skills_issue_tracker_github, _claude_skills_setup_matt_pocock_skills_issue_tracker_gitlab, _claude_skills_setup_matt_pocock_skills_issue_tracker_local, _claude_skills_setup_matt_pocock_skills_skill_section_issue_tracker [EXTRACTED 1.00]
- **Teaching workspace state files** — _claude_skills_teach_skill_mission_md, _claude_skills_teach_skill_resources_md, _claude_skills_teach_skill_learning_records, _claude_skills_teach_skill_glossary, _claude_skills_teach_skill_lesson [EXTRACTED 1.00]
- **Wayfinding operations across trackers** — _claude_skills_setup_matt_pocock_skills_issue_tracker_github_wayfinding_operations, _claude_skills_setup_matt_pocock_skills_issue_tracker_gitlab_wayfinding_operations, _claude_skills_setup_matt_pocock_skills_issue_tracker_local_wayfinding_operations [INFERRED 0.95]
- **What reaches the Player Screen on Send vs live** — docs_adr_0006_player_screen_changes_only_on_send, docs_adr_0008_effect_markers_are_live, docs_adr_0010_tokens_change_only_on_send, docs_adr_0013_combat_tracker_is_live [EXTRACTED 1.00]
- **Player Display scale decisions** — docs_adr_0003_player_display_at_table_scale, docs_adr_0009_player_zoom_overrides_table_scale, glossary_table_scale, glossary_player_zoom [EXTRACTED 1.00]
- **Library and Project storage decisions** — docs_adr_0004_native_combat_tracker, docs_adr_0005_self_contained_project_file, docs_adr_0011_own_library_schema, docs_adr_0012_small_shared_token_images [INFERRED 0.85]
- **Evolution of the DM Screen combat layout** — docs_adr_0014_tracker_bar_and_hand_of_cards_tracker_bar, docs_adr_0014_tracker_bar_and_hand_of_cards_combatant_panel, docs_adr_0015_combat_tracker_on_the_left_combat_tracker, docs_adr_0015_combat_tracker_on_the_left_detail_window, docs_adr_0024_turn_banner_instead_of_detail_window_turn_banner [EXTRACTED 1.00]
- **Library import and duplicate handling** — docs_adr_0020_import_several_files_and_skip_identical_multi_file_import, docs_adr_0020_import_several_files_and_skip_identical_duplicate_rule, docs_adr_0021_import_from_open5e_on_the_web_open5e_web_import, docs_adr_0021_import_from_open5e_on_the_web_source_field, docs_adr_0023_library_filters_backfill_source [EXTRACTED 1.00]
- **DM content kept in library.json and copied into Projects** — docs_adr_0019_feature_templates_scale_to_the_stat_block_hand_made_templates, docs_adr_0022_spell_search_and_custom_spells_custom_spells, docs_adr_0025_players_see_custom_conditions_custom_conditions_library [INFERRED 0.85]
- **Send vs live Player Screen rule** — docs_architecture_high_level_readme_player_follows_last_send, docs_architecture_high_level_readme_effect_markers_combat_live, docs_architecture_modules_core_readme_prep_edits_undo, docs_architecture_modules_renderer_dm_readme_can_send, docs_architecture_modules_renderer_player_readme_receive_transitions [INFERRED 0.85]
- **IPC contract across shared, preload and main** — docs_architecture_modules_preload_readme_ipc_constants, docs_architecture_modules_preload_readme_dndsplitterapi, docs_architecture_modules_preload_readme_preload_bridge, docs_architecture_modules_main_readme_ipc_handler_groups [EXTRACTED 1.00]
- **Shared render layers used by DM and Player** — docs_architecture_modules_renderer_render_readme_fog_layer, docs_architecture_modules_renderer_render_readme_map_piece_layer, docs_architecture_modules_renderer_render_readme_token_layer, docs_architecture_modules_renderer_render_readme_draw_markers, docs_architecture_modules_renderer_dm_readme_mapview, docs_architecture_modules_renderer_player_readme_renderer_player [EXTRACTED 1.00]
- **Library format converters implementing LibraryConverter** — docs_library_schema_libraryconverter, docs_library_schema_5etools_converter, docs_library_schema_open5e_converter, docs_library_schema_improved_initiative_converter [EXTRACTED 1.00]
- **Area effect resolution for the place button** — docs_library_schema_effect_area, docs_library_schema_srd_spell_areas, docs_library_schema_spell, docs_library_schema_effect_marker [EXTRACTED 1.00]
- **Shared process contract (API, channels, DTOs)** — docs_architecture_modules_shared_readme_dndsplitterapi, docs_architecture_modules_shared_readme_ipc_channels, docs_architecture_modules_shared_readme_appstatus, docs_architecture_modules_shared_readme_libraryview, docs_architecture_modules_shared_readme_tagged_union_responses [EXTRACTED 1.00]

## Communities (154 total, 18 thin omitted)

### Community 0 - "E2E Playwright Specs"
Cohesion: 0.06
Nodes (67): adultRedDragon, placeFireBreath(), mapWithGoblin(), GREEN, MAP, newFight(), browserWindowShowing(), displayForTests() (+59 more)

### Community 1 - "Combat Controls UI"
Cohesion: 0.06
Nodes (76): react, parseHpChange(), concentrationLabel(), formatBonus(), CombatView, ConcentrationView, DmScreenModel, TurnDuration (+68 more)

### Community 2 - "Library Editing"
Cohesion: 0.06
Nodes (59): adderTo(), addSpell(), addStatBlocks(), canonicalJson(), checkedSpell(), comparable(), CR_DECIMALS, CR_FRACTIONS (+51 more)

### Community 3 - "DM App Shell & Keys"
Cohesion: 0.09
Nodes (47): areaEffectOfSpell(), Spell, App(), onKey(), canSend(), HELP_SECTIONS, sendLabel(), ADR-0009 (+39 more)

### Community 4 - "Architecture Diagram Tooling"
Cohesion: 0.07
Nodes (39): archRoot, ensureDir(), listFilesRecursive(), rel(), renderedRoot, repoRoot, toolsRoot, toPosix() (+31 more)

### Community 5 - "Player Display Selection"
Cohesion: 0.09
Nodes (51): usableResolution(), decidePlayerDisplay(), DisplayLike, physicalResolution(), PlayerDisplayDecision, tableScaleResolution(), autosaver, broadcast() (+43 more)

### Community 6 - "Agent Workflow Skills"
Cohesion: 0.05
Nodes (37): Phase Boundaries guide, Smart zone (~150k tokens), ask-matt skill (router over skills), On-ramps (triage, diagnosing-bugs, wayfinder), code-review skill, Fowler code smell baseline, Deepening guide, Dependency categories (in-process, local-substitutable, ports & adapters, mock) (+29 more)

### Community 7 - "Combat Tracker Rows"
Cohesion: 0.07
Nodes (46): Hp, Save, sixSaves(), CombatantView, GroupView, PcView, LairActionList(), lairCanBeAdded() (+38 more)

### Community 8 - "Spell Area Effects"
Cohesion: 0.07
Nodes (44): AREA_PATTERNS, AreaEffect, areaEffectsOf(), areaFromText(), AreaPlacement, CatalogueSpell, DAMAGE_COLOURS, damageColour() (+36 more)

### Community 9 - "Context Panels"
Cohesion: 0.09
Nodes (43): turnedBy(), drawsNewArea(), drawTarget(), PanelView, panelView(), shapeCommand(), shapeTarget(), boss (+35 more)

### Community 10 - "DM MapView Controller"
Cohesion: 0.08
Nodes (3): MapView, PlacingEffect, CanvasOrigin

### Community 11 - "Glossary & Combat ADRs"
Cohesion: 0.08
Nodes (49): Wait-what skill, ASD-STE100 Simplified Technical English, ADR-0002 Predefined Areas instead of painted fog, ADR-0013 Combat tracker reaches players live, ADR-0025 (Custom Conditions visible to players), Monster HP box (damage/heal, temp HP), Initiative rules (d20+Dex, ties by Dex then PCs), Issue #158 HP box amendment (+41 more)

### Community 12 - "Conditions"
Cohesion: 0.05
Nodes (44): ADR-0003, Condition, FIVE_E_CONDITIONS, FiveECondition, fiveELabel(), isFiveECondition(), PlayerCondition, playerCondition() (+36 more)

### Community 13 - "Concentration Session Tests"
Cohesion: 0.06
Nodes (40): vitest, arena(), cast(), concentrating(), ended(), fight(), goblin, notices() (+32 more)

### Community 14 - "5etools Converter"
Cohesion: 0.10
Nodes (48): ABILITY_NAMES, acOf(), ALIGNMENT_CODES, ALIGNMENT_WORDS, alignmentOf(), ATTACKS, bonusOf(), challengeOf() (+40 more)

### Community 15 - "Session Diff & Recent Spells"
Cohesion: 0.08
Nodes (12): pieceBounds(), recent(), changedCombatants(), playerFacing(), revertedAreas(), revertedTokens(), sameJson(), Session (+4 more)

### Community 16 - "Tracker Bar & Card Hand ADRs"
Cohesion: 0.06
Nodes (6): ADR-0014: Tracker Bar and hand of cards, ADR-0015: Combat Tracker on the left, ADR-0016: Start screen order and partial reveals, ADR-0018: Rows move with the pointer, ADR-0024: Turn banner instead of Detail window, ADR-0027: Turn Order Strip shows sides and health in colour

### Community 17 - "Combatant HP & Initiative"
Cohesion: 0.07
Nodes (36): applyHpChange(), Combatant, HEALTH_DESCRIPTIONS, healthDescription(), InitiativeKey, initiativeKey(), LAIR_INITIATIVE, LAIR_NAME (+28 more)

### Community 18 - "Open5e Web Import"
Cohesion: 0.07
Nodes (39): ImportReport, OPEN5E_SITE, SRD_DOCUMENTS, AddedStatBlocks, DUPLICATE_REASONS, LIBRARY_FILE, LIBRARY_IMAGES_DIR, creaturesUrl() (+31 more)

### Community 19 - "Open5e Converter"
Cohesion: 0.09
Nodes (42): ABILITY_FIELDS, challengeOf(), CR_NUMBERS, DETAILS, exportChallenge(), exportFeatures(), exportFile(), exportMonster() (+34 more)

### Community 20 - "Map Tools & Calibration"
Cohesion: 0.13
Nodes (26): snapToGrid(), frontPieceAt(), calibrateTool(), emptyPreview(), MapTool, offGridFlag(), run(), samePoint() (+18 more)

### Community 21 - "Electron & Send-Only ADRs"
Cohesion: 0.10
Nodes (31): Shortcut help-overlay update rule, ADR-0001 Electron over Tauri, Electron (bundled Chromium), Tauri (rejected), ADR-0006 Player Screen changes only on Send, ADR-0007 Native Linux runs through XWayland, XWayland (ozone-platform=x11), ADR-0008 Effect Markers reach the Player Screen live (+23 more)

### Community 22 - "Library Filters"
Cohesion: 0.10
Nodes (34): activeFilterCount(), challengeRating(), CR_VALUES, CREATURE_SIZES, CreatureType, creatureType(), crLabel(), filterOptions() (+26 more)

### Community 23 - "Library Store Images & IPC"
Cohesion: 0.14
Nodes (12): imageNeedsPreparing(), isImageUrl(), preparedImagePath(), withStatBlockImage(), bytesCall(), libraryCall(), libraryChange(), libraryEdit() (+4 more)

### Community 24 - "Preload API Surface"
Cohesion: 0.05
Nodes (3): SpellFields, StatBlockFields, DndSplitterApi

### Community 25 - "Row Drag Ordering"
Cohesion: 0.12
Nodes (33): Dragged, draggedKeys(), DragLine, dragLines(), DragPlan, DragRow, Drop, dropAt() (+25 more)

### Community 26 - "Shared DTOs & Library Schema"
Cohesion: 0.07
Nodes (34): ADR-0006 Send-only Player Screen, ADR-0007 XWayland, AppStatus DTO, scripts/arch/gen.mjs generated diagrams, DisplayChoice DTO, displayNames (monitor naming and labels), DndSplitterApi (window.dndSplitter), electronDisplay.mjs Linux display backend (+26 more)

### Community 27 - "Project Store & Autosave"
Cohesion: 0.08
Nodes (22): DiagonalUnit, Resolution, Autosaver, readSettings(), Settings, ADR-0011, ADR-0014, LABELS (+14 more)

### Community 28 - "Token Glide Transitions"
Cohesion: 0.08
Nodes (19): PlayerTokenView, easeInOutCubic(), Glide, GLIDE_MAX_MS, GLIDE_MS_PER_SQUARE, MARKER_FADE_MS, MarkerFades, samePath() (+11 more)

### Community 29 - "Concentration Rules"
Cohesion: 0.12
Nodes (15): Combat, Concentration, concentrationOf(), concentrationSaveDc(), oneMarkEach(), withoutOffersOf(), withoutSaves(), conditionLabel() (+7 more)

### Community 30 - "Library Transfer API"
Cohesion: 0.08
Nodes (32): FileImportReport, LibraryEntryError, LibraryFeatureTemplate, Open5eProgress, api, Window, EntryList(), LibraryTransfer() (+24 more)

### Community 31 - "Token Tool"
Cohesion: 0.12
Nodes (21): CreatureSize, Token, Point, TokenView, Pan, onKey(), StackPickerState, DRAG_THRESHOLD_PX (+13 more)

### Community 32 - "Tool Rail & Help"
Cohesion: 0.10
Nodes (27): lucide-react, HelpRow, HelpSection, toolHelp(), Hidden(), MarkerRow(), PickerRow(), Row (+19 more)

### Community 33 - "Stat Block Drafts"
Cohesion: 0.12
Nodes (30): rescaleDraft(), scalingSourceOfDraft(), goblinDraft(), scimitar, ADR-0019, ScalingSource, templateOf(), ABILITIES (+22 more)

### Community 34 - "Combat Groups & Placement"
Cohesion: 0.11
Nodes (12): CombatGroup, inGivenOrder(), placeByInitiative(), ConcentrationNotice, tidyGroups(), applyTokenChanges(), finitePoint(), lairActionText() (+4 more)

### Community 35 - "Effect Markers"
Cohesion: 0.13
Nodes (26): EffectMarkerFields, effectMarkerView(), effectOutline(), isMarkerChange(), normaliseRotation(), FEET_PER_SQUARE, pxPerFoot(), EffectKind (+18 more)

### Community 36 - "Feature Templates"
Cohesion: 0.10
Nodes (30): ATTACK_ORDER, challengeRating(), choose(), escapeRegExp(), FeatureSource, fillTemplate(), minus(), parseFeature() (+22 more)

### Community 37 - "Marker Dragging"
Cohesion: 0.14
Nodes (6): InProgressEffectMarker, effectMarkerTool(), LiveMarkerDrag, liveDrag(), MarkerDrag, selectTool()

### Community 38 - "Start Combat Dialog"
Cohesion: 0.11
Nodes (27): addSetupPc(), renameSetupGroup(), setTakesPart(), setupPcsWithoutInitiative(), ungroupSetup(), DragGrip(), ADR-0018, ClickModifiers (+19 more)

### Community 39 - "Player Layout & Entry"
Cohesion: 0.12
Nodes (24): playerFit(), panelPxPerSquare(), start(), drawFadingMarkers(), drawStrip(), layout(), receive(), render() (+16 more)

### Community 40 - "Initiative Ordering"
Cohesion: 0.12
Nodes (29): compareInitiative(), compareInitiativeKeys(), initiativeModifier(), LAIR_ORDER_KEY, blockKey(), blockModifier(), CombatSetup, CombatSetupInput (+21 more)

### Community 41 - "Converter Contract"
Cohesion: 0.09
Nodes (20): SetupTokenInput, ConvertedEntry, ConverterExport, ConverterImport, LibraryConverter, PickedFile, ADR-0011, ADR-0020 (+12 more)

### Community 42 - "Library Feature Templates"
Cohesion: 0.13
Nodes (24): FeatureSection, parseLibrary(), addFeatureTemplate(), at(), checked(), deleteFeatureTemplate(), editable(), FeatureTemplate (+16 more)

### Community 43 - "Core Types"
Cohesion: 0.07
Nodes (28): EffectMarker, ConcentrationNoticeView, CornerInput, EffectDuration, EffectMarkerChanges, EffectMarkerExpiry, EndedView, GridScreen (+20 more)

### Community 44 - "Open5e Fixtures & Tests"
Cohesion: 0.12
Nodes (18): goblin, aboleth, CC_BY, creaturePage(), documentRecord(), emberImp, OGL, recordedOpen5e() (+10 more)

### Community 45 - "Feature Picker"
Cohesion: 0.15
Nodes (23): FeatureEffect, canPick(), featureFromVersion(), featureText(), PickerGroup, pickerGroups(), PickerVersion, plural() (+15 more)

### Community 46 - "Custom Conditions"
Cohesion: 0.17
Nodes (19): CustomCondition, customConditionKey(), addCustomCondition(), checked(), deleteCustomCondition(), editable(), indexOf(), mergeCustomConditions() (+11 more)

### Community 47 - "Triage & Wayfinder Skills"
Cohesion: 0.10
Nodes (18): Triage skill, Agent brief, Needs-info triage notes template, .out-of-scope knowledge base, Triage state machine (category + state roles), Wayfinder skill, Decision ticket, Destination (+10 more)

### Community 48 - "Project File Format"
Cohesion: 0.09
Nodes (23): fflate, EXTENSION_BY_MIME, migrate(), MIGRATIONS, OldMap, ProjectFile, readProjectFile(), StoredState (+15 more)

### Community 49 - "Improved Initiative Converter"
Cohesion: 0.16
Nodes (24): dexModifier(), ABILITY_FIELDS, bonuses(), challengeOf(), creaturesIn(), DETAILS, exportCreature(), exportFeatures() (+16 more)

### Community 50 - "Map Pieces Core"
Cohesion: 0.15
Nodes (17): boundingRect(), mapToPiece(), pieceOrigin(), PiecePlacement, pieceScale(), pieceToMap(), placeCentredAt(), ADR-0017 (+9 more)

### Community 51 - "Map Shapes & Callbacks"
Cohesion: 0.09
Nodes (10): Shape, ShapeInput, MapViewCallbacks, altAt(), at(), goblin, marker(), model() (+2 more)

### Community 52 - "Table Scale"
Cohesion: 0.20
Nodes (20): CM_PER_INCH, cmToInches(), inchesToCm(), pixelsPerInch(), squaresThatFit(), stripEdgeOf(), Dialog(), FileDialog() (+12 more)

### Community 53 - "Library & Project ADRs"
Cohesion: 0.13
Nodes (19): ADR-0004 Native combat tracker importing a library JSON, ADR-0005 Self-contained Project file, .dndsplit Project file (zip), ADR-0011 Own Library Schema with converters, Library format converters (5etools, Open5e), library.json (schemaVersion), ADR-0012 Small shared Token Images, ADR-0019: Feature Templates scale to the Stat Block (+11 more)

### Community 54 - "Turn Strip Look"
Cohesion: 0.14
Nodes (19): DEFAULT_PC_COLOUR, HealthDescription, stripCards(), cards(), StripCombatantView, StripConditionView, StripGroupView, cardFill() (+11 more)

### Community 55 - "Token Images"
Cohesion: 0.13
Nodes (13): DmTokenMarks, TokenMarks, tokenImageBlob(), TokenImageUrls, concentrationBadge(), drawMarks(), DrawnToken, healthBadge() (+5 more)

### Community 56 - "Content IDs & dd2vtt"
Cohesion: 0.13
Nodes (15): contentId(), mapImageId(), Dd2vttMap, decodeBase64(), parseDd2vtt(), normaliseCalibration(), positiveMod(), ascii() (+7 more)

### Community 57 - "Player Zoom"
Cohesion: 0.16
Nodes (18): clampZoom(), fitMapZoom(), FRACTIONS, isTableScale(), MAX_PLAYER_ZOOM, minPlayerZoom(), snapZoom(), stepZoom() (+10 more)

### Community 58 - "Fog Regions"
Cohesion: 0.18
Nodes (11): pixi.js, Rect, AreaFog, AreaHole, OutsideHole, ADR-0017, InverseRegion, MistFilter (+3 more)

### Community 59 - "Movement Measuring"
Cohesion: 0.13
Nodes (16): activeCombatant(), combatantGroup(), MonsterCombatant, addMove(), MeasureOptions, Movement, pathDistance(), Speed (+8 more)

### Community 60 - "Multi-file Import ADR"
Cohesion: 0.13
Nodes (3): ADR-0020: Import several files and skip identical, ADR-0021: Import from Open5e on the web, ADR-0023: Library filters

### Community 61 - "Group Tidying"
Cohesion: 0.15
Nodes (16): insertAfterLast(), blocks(), tidy(), defaultGroupName(), GroupMember, groupMembers(), groupsKept(), GroupSummary (+8 more)

### Community 62 - "Geometry"
Cohesion: 0.19
Nodes (17): circleCrossings(), circleOutsidePolygons(), circleOverlapsPolygon(), distanceToSegment(), edgesOf(), segmentCrossing(), fromSquares(), snapToHalfSquare() (+9 more)

### Community 63 - "Groups Session Tests"
Cohesion: 0.16
Nodes (19): active(), arena(), combat(), dice(), fight(), format10(), goblin, groupedFight() (+11 more)

### Community 64 - "Turn Strip Cards"
Cohesion: 0.17
Nodes (18): Card, conditionLines(), div(), edgeTransform(), face(), fill(), fillCombatant(), fillGroup() (+10 more)

### Community 66 - "Wizard Shell Library"
Cohesion: 0.22
Nodes (18): ask(), ask_secret(), banner(), _clear(), _existing(), finish(), note(), open_url() (+10 more)

### Community 67 - "Map Pieces Session Tests"
Cohesion: 0.14
Nodes (15): cryptAndYard(), cryptWith100pxGrid(), goblin, playerSees(), provide(), ringPixels(), towerDd2vtt(), fakeDd2vtt() (+7 more)

### Community 68 - "Session Dispatch Tests"
Cohesion: 0.22
Nodes (12): format5Project(), playerSees(), preppedSession(), provide(), ringPixels(), sentSession(), sessionWith100pxGrid(), sessionWithBackdrop() (+4 more)

### Community 69 - "Map Image Loading"
Cohesion: 0.20
Nodes (11): MapInfo, MapPieceView, blobOf(), loadMapTexture(), readMapPixels(), fetchMapImage(), MapPieceLayer, pieceSprite() (+3 more)

### Community 70 - "Card Flashes"
Cohesion: 0.18
Nodes (8): TurnOrderStripView, CardFlashes, FLASH_MS, FlashableCard, draw(), FakeCard, ADR-0027, HealthFlash

### Community 71 - "Teach Skill Formats"
Cohesion: 0.18
Nodes (10): docs/adr/ ADRs, GLOSSARY.md Format (teach), Learning Record Format, MISSION.md Format, RESOURCES.md Format, teach skill, Teaching glossary, Learning records (./learning-records/) (+2 more)

### Community 72 - "High-level Architecture"
Cohesion: 0.14
Nodes (14): Dispatch paths (prep edit, Send, live marker, combat, display, revert), DmScreenModel, High-level architecture, Images named by content id, fetched separately, Library outside Project (library.json + images/), PlayerScreenModel, provideMapPixels path, Library Token Image preparation (512px WebP) (+6 more)

### Community 73 - "Spell Drafts"
Cohesion: 0.22
Nodes (14): AREA_SHAPES, AreaShape, DAMAGE_TYPES, DamageType, blankSpellDraft(), draftFromSpell(), SpellDraft, SpellDraftResult (+6 more)

### Community 74 - "TypeScript Config"
Cohesion: 0.12
Nodes (16): compilerOptions, esModuleInterop, isolatedModules, jsx, lib, module, moduleResolution, noUncheckedIndexedAccess (+8 more)

### Community 75 - "Issue Tracker Templates"
Cohesion: 0.16
Nodes (3): Issue tracker: GitHub template, Issue tracker: GitLab template, Issue tracker: Local Markdown template

### Community 77 - "Area Hit Testing"
Cohesion: 0.19
Nodes (10): pointInPolygon(), AreaView, areaAt(), areaCovers(), map, outside, tavern, dashSegments() (+2 more)

### Community 78 - "Turn Banner"
Cohesion: 0.18
Nodes (13): featureOneLiner(), firstSentence(), dragon, fight(), goblin, lich, turnOf(), ADR-0024 (+5 more)

### Community 79 - "Display Names"
Cohesion: 0.21
Nodes (13): bands(), Bounds, capitalise(), columnWord(), displayLabel(), horizontal(), NamedDisplay, nameDisplays() (+5 more)

### Community 80 - "Electron Builder Config"
Cohesion: 0.13
Nodes (15): build, appId, directories, files, linux, nsis, productName, publish (+7 more)

### Community 82 - "Architecture Workstreams"
Cohesion: 0.18
Nodes (13): W4 Main, Preload, Shared workstream, W5 Renderer modules workstream, arch:check diagram validation, dependency-cruiser, madge and tplant toolchain, W6 Integration and handoff workstream, renderer DM file dependency graph, App.tsx orchestration/state hub, Context panel routing (ADR-0015) (+5 more)

### Community 83 - "Dependency Graph Docs"
Cohesion: 0.19
Nodes (12): npm run arch:module generator, src/main file dependency graph, Module overview dependency graph, src/preload dependency graph, renderer Player file dependency graph, renderer render file dependency graph, src/shared file dependency graph, IPC handler groups (registerIpc, registerLibraryIpc, registerOpen5eIpc) (+4 more)

### Community 84 - "Player Screen Renderer Docs"
Cohesion: 0.26
Nodes (14): MapView Pixi controller, playerFit letterbox scaling, receive(next) model ingest, Renderer - Player Screen, snapsOnReceive snap conditions, TurnOrderStrip HTML overlay, ViewportTransition (600 ms ease, log-scale zoom), drawMarkers (+6 more)

### Community 85 - "Package Dependencies"
Cohesion: 0.14
Nodes (13): author, dependencies, fflate@^0.8.3, description, @types/react@^18.3.31, @types/react-dom@^18.3.7, license, main (+5 more)

### Community 86 - "Dev Dependencies"
Cohesion: 0.14
Nodes (14): devDependencies, electron-builder@^25.1.8, lucide-react@^1.61.0, pixi.js@^8.22.0, @playwright/test@^1.49.1, react@^18.3.1, react-dom@^18.3.1, @types/node@^20.19.43 (+6 more)

### Community 87 - "Map Backdrop Colour"
Cohesion: 0.24
Nodes (9): addEdgeSums(), edgeBands(), edgeColour(), EdgeSums, emptyEdgeSums(), isBackdropColour(), sumsColour(), ADR-0017 (+1 more)

### Community 88 - "Lair Combat Tests"
Cohesion: 0.17
Nodes (12): active(), arena(), combatant(), dice(), dragon, goblin, knight, lairOf() (+4 more)

### Community 89 - "Combat Setup Rows"
Cohesion: 0.26
Nodes (10): dropSetupRow(), groupView(), setupDragRows(), setupLairShown(), setupLines(), startCombatCommand(), drag(), input (+2 more)

### Community 90 - "Strip Size Settings"
Cohesion: 0.18
Nodes (9): SavedState, STRIP_SIZES, StripSize, ADR-0014, DisplaySettings, HandCard, HandLayout, handLayout() (+1 more)

### Community 91 - "Core Module Docs"
Cohesion: 0.27
Nodes (9): src/core file dependency graph, Self-contained .dndsplit Project file, Core module (src/core), Known library/areaEffects/spells import cycles, LibraryConverter contract and converters registry, library.ts domain hub (Library Schema, ADR-0011), open5eWeb injected-fetch client (ADR-0021), projectFile .dndsplit zip format with migrations (+1 more)

### Community 92 - "Identify Displays"
Cohesion: 0.21
Nodes (9): electron@^39.8.10, electron, closeAll(), escapeHtml(), identifyDisplays(), page(), windows, api (+1 more)

### Community 93 - "Movement Readout"
Cohesion: 0.24
Nodes (10): parseSpeeds(), isOnGrid(), movementReadout(), Readout, ReadoutSpeed, ReadoutToken, bear(), grid (+2 more)

### Community 94 - "Start Combat Tests"
Cohesion: 0.23
Nodes (11): arena(), dice(), dragon, goblin, initiatives(), newGroupedOgres(), ogre, pc() (+3 more)

### Community 95 - "Turn Order Strip Edges"
Cohesion: 0.18
Nodes (10): OPPOSITE, oppositeEdge(), STRIP_EDGES, StripCard, ADR-0013, ADR-0014, ADR-0015, ADR-0027 (+2 more)

### Community 96 - "TDD Skill"
Cohesion: 0.27
Nodes (3): tdd skill, codebase-design skill, Good and Bad Tests

### Community 97 - "npm Scripts"
Cohesion: 0.20
Nodes (10): scripts, build, dev, dist:linux, dist:win, start, test, test:e2e (+2 more)

### Community 98 - "Skills Setup & Labels"
Cohesion: 0.36
Nodes (4): setup-matt-pocock-skills skill, Triage Labels template, to-spec skill, to-tickets skill

### Community 99 - "Main Module Docs"
Cohesion: 0.28
Nodes (7): Autosaver (800 ms debounce), decidePlayerDisplay display choice, Identify numbered monitor overlays, Main module (src/main), Open5e document import (cancellable), Player Screen window modes (Hidden/Windowed/Fullscreen), App-wide settings.json

### Community 100 - "Place Area Tool"
Cohesion: 0.39
Nodes (8): markerFromAreaEffect(), placeAreaEffect(), placeFrom(), placeAreaTool(), marker(), show(), ADR-0008, ADR-0013

### Community 101 - "Combat Session Tests"
Cohesion: 0.25
Nodes (8): active(), arena(), combatant(), dice(), goblin, ogre, order(), place()

### Community 102 - "Retro Skill"
Cohesion: 0.39
Nodes (3): retro skill, CODING_STANDARDS.md, writing-for-agents skill

### Community 103 - "Third-party Notices"
Cohesion: 0.39
Nodes (8): Built-in SRD 5.1 spell area table, Licence (MIT, SRD 5.1), Third-party notices, 5e-bits/5e-database (MIT), Open Game License 1.0a, Sample Library (src/core/sampleLibrary.json, CC-BY-4.0), System Reference Document 5.1, src/core/srdSpellAreas.json

### Community 104 - "Strip Session Tests"
Cohesion: 0.32
Nodes (7): arena(), dice(), goblin, names(), ogre, place(), strip()

### Community 107 - "Player Zoom ADRs"
Cohesion: 0.62
Nodes (7): ADR-0003 Player Display laid flat at Table Scale, ADR-0009 Player Zoom overrides Table Scale, Fit Map, Player Viewport, Player Zoom, Square, Table Scale

### Community 108 - "Map Size"
Cohesion: 0.48
Nodes (4): calibrationFromMapSize(), formatSquares(), mapSizeInSquares(), MapSizeOptions()

### Community 109 - "Domain Docs Setup"
Cohesion: 0.60
Nodes (4): Domain Docs seed template, domain-modeling skill, GLOSSARY-MAP.md (multi-context), GLOSSARY.md (domain glossary)

### Community 110 - "ask-matt Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 111 - "grill-me Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 112 - "grill-with-docs Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 113 - "handoff Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 114 - "implement Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 115 - "implement-spec Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 116 - "improve-arch Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 117 - "retro Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 118 - "setup-skills Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 119 - "teach Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 120 - "to-questionnaire Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 121 - "to-spec Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 122 - "to-tickets Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 123 - "triage Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 124 - "wait-what Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 125 - "wayfinder Agent Config"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 126 - "Electron Vite Build"
Cohesion: 0.40
Nodes (4): electron-vite@^2.3.0, @vitejs/plugin-react@^4.7.0, electron-vite, @vitejs/plugin-react

### Community 127 - "Unsent Changes Text"
Cohesion: 0.60
Nodes (3): UnsentChanges, describeUnsent(), none

### Community 129 - "code-review Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 130 - "codebase-design Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 131 - "diagnosing-bugs Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 132 - "HITL Loop Script"
Cohesion: 0.83
Nodes (3): capture(), hitl-loop.template.sh script, step()

### Community 133 - "domain-modeling Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 134 - "grilling Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 135 - "pr Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 136 - "prototype Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 137 - "research Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 138 - "tdd Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 139 - "wizard Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 140 - "writing-for-agents Agent Config"
Cohesion: 0.50
Nodes (3): interface, display_name, short_description

### Community 143 - "IPC Command Flow"
Cohesion: 0.50
Nodes (3): AppStatus, broadcast() and changed(), DndSplitterApi contract

## Ambiguous Edges - Review These
- `Fog` → `Fog of war (Not yet specified)`  [AMBIGUOUS]
  .claude/skills/wayfinder/SKILL.md · relation: semantically_similar_to

## Knowledge Gaps
- **275 isolated node(s):** `ADR-0007`, `ADR-0015`, `ADR-0007`, `ADR-0018`, `ADR-0025` (+270 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 927 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **18 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `Concentration Session Tests` to `E2E Playwright Specs`, `Combat Controls UI`, `Library Editing`, `DM App Shell & Keys`, `Architecture Diagram Tooling`, `Player Display Selection`, `Combat Tracker Rows`, `Spell Area Effects`, `Context Panels`, `Session Diff & Recent Spells`, `Combatant HP & Initiative`, `Stable View`, `Library Filters`, `Row Drag Ordering`, `Project Store & Autosave`, `Token Glide Transitions`, `Concentration Rules`, `Token Tool`, `Tool Rail & Help`, `Stat Block Drafts`, `Effect Markers`, `Feature Templates`, `Marker Dragging`, `Start Combat Dialog`, `Player Layout & Entry`, `Converter Contract`, `Library Feature Templates`, `Open5e Fixtures & Tests`, `Feature Picker`, `Custom Conditions`, `Project File Format`, `Map Shapes & Callbacks`, `Table Scale`, `Turn Strip Look`, `Player Zoom`, `Movement Measuring`, `Group Tidying`, `Geometry`, `Groups Session Tests`, `Map Pieces Session Tests`, `Session Dispatch Tests`, `Card Flashes`, `Spell Drafts`, `Area Hit Testing`, `Turn Banner`, `Display Names`, `Package Dependencies`, `Dev Dependencies`, `Map Backdrop Colour`, `Lair Combat Tests`, `Combat Setup Rows`, `Strip Size Settings`, `Movement Readout`, `Start Combat Tests`, `Combat Session Tests`, `Strip Session Tests`, `Map Size`, `Unsent Changes Text`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `isRecord()` (e.g. with `features()` and `bonuses()`) actually correct?**
  _`isRecord()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **What connects `ADR-0007`, `ADR-0015`, `ADR-0007` to the rest of the system?**
  _275 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `E2E Playwright Specs` be split into smaller, more focused modules?**
  _Cohesion score 0.05598779557589626 - nodes in this community are weakly interconnected._
- **Why does `StatBlock` connect `Converter Contract` to `E2E Playwright Specs`, `Combat Controls UI`, `Library Editing`, `DM App Shell & Keys`, `Spell Area Effects`, `Conditions`, `Concentration Session Tests`, `5etools Converter`, `Combatant HP & Initiative`, `Open5e Web Import`, `Open5e Converter`, `Library Filters`, `Concentration Rules`, `Library Transfer API`, `Token Tool`, `Stat Block Drafts`, `Feature Templates`, `Initiative Ordering`, `Core Types`, `Open5e Fixtures & Tests`, `Feature Picker`, `Improved Initiative Converter`, `Map Shapes & Callbacks`, `Content IDs & dd2vtt`, `Groups Session Tests`, `Map Pieces Session Tests`, `Turn Banner`, `Lair Combat Tests`, `Start Combat Tests`, `Combat Session Tests`, `Strip Session Tests`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Should `Combat Controls UI` be split into smaller, more focused modules?**
  _Cohesion score 0.056669339748730285 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Fog` and `Fog of war (Not yet specified)`?**
  _Edge tagged AMBIGUOUS (relation: semantically_similar_to) - confidence is low._