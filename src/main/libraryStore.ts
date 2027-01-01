import type { LibraryCommand } from '../shared/api'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  addFromProject,
  type ClashChoice,
  type LibraryClash,
  type ProjectLibraryItems,
  projectIntake,
  addSpell,
  addStatBlocks,
  type AddedStatBlocks,
  deleteSpell,
  deleteStatBlock,
  DUPLICATE_REASONS,
  type ImportOutcome,
  duplicateStatBlock,
  emptyLibraryJson,
  imageNeedsPreparing,
  importSpells,
  importStatBlocks,
  isImageUrl,
  isRecord,
  LIBRARY_FILE,
  LIBRARY_IMAGES_DIR,
  parseLibrary,
  preparedImagePath,
  updateSpell,
  updateStatBlock,
  withStatBlockImage,
  type StatBlock,
} from '../core/library'
import { FILLABLE_NAMES } from '../core/spellFill'
import { addFeatureTemplate, deleteFeatureTemplate, featureTemplateId, readFeatureTemplates, updateFeatureTemplate, validateFeatureTemplate, type FeatureTemplate } from '../core/libraryFeatureTemplates'
import { addLairActions, deleteLairActions, readLairActions, updateLairActions } from '../core/libraryLairActions'
import {
  addCustomCondition,
  conditionIconsInUse,
  deleteCustomCondition,
  mergeCustomConditions,
  readCustomConditions,
  readFiveEIcons,
  setCustomConditionIcon,
  setFiveEIcon,
  updateCustomCondition,
} from '../core/libraryCustomConditions'
import { CONDITION_ICONS_DIR, conditionIconId, conditionIconTargets, type ConditionIconTarget, type CustomCondition } from '../core/conditions'
import { isWebp } from '../core/imageInfo'
import { libraryKeptUploads, libraryMarkerTextures, setDamageTypeTexture } from '../core/libraryMarkerTextures'
import { checkMarkerTexture, isPutBack, isUpload, PUT_BACK, MARKER_TEXTURES_DIR, type MarkerTexture, type MarkerTextureTarget, type MarkerTextureUpload, type NewMarkerTexture, type PutBackToDefault, sheetSize, storedMarkerTexture, type TargetedMarkerTexture } from '../core/markerTexture'
import type { DamageType } from '../core/areaEffects'
import type { Session } from '../core/session'
import { type ConvertedEntry, type FileImportReport, type ImportReport, type PickedFile, type LibraryConverter, type ConverterExport } from '../core/converters/converter'
import { importOpen5eRecords } from '../core/converters/open5e'
import { settleSheetSpells, sheetSpellQuestions, type SheetSpellQuestions, type SheetToAsk } from '../core/sheetSpellIntake'
import type { SpellAnswer, SpellChoice } from '../core/spellAnswers'
import { downloadOpen5e, type FetchImpl, listOpen5eDocuments, type Open5eContent, type Open5eDocument, type Open5eDownloadOptions } from '../core/open5eWeb'
import type { LibraryIntakeClash, LibraryView } from '../shared/api'
import { writeFileAtomic } from './projectStore'

/** Numbers the clashes of every open, so a choice for an earlier open's clash never lands on a later one's. */
let clashCount = 0

/** Downloads give up after this long, so a dead server never hangs a Reload. */
const DOWNLOAD_TIMEOUT_MS = 15_000
/** Larger downloads are refused: a Token Image ends up at 512 px anyway (ADR-0012). */
const MAX_SOURCE_BYTES = 25 * 1024 * 1024

/**
 * Reads a picked image to upload: as a Condition Icon, which the DM View then crops and shrinks to 128 px WebP (as
 * Token Images, ADR-0012), or as a Marker Texture. Sources over 25 MB are refused unread.
 */
export function readImageSource(path: string): Uint8Array {
  if (statSync(path).size > MAX_SOURCE_BYTES) throw new Error(`${basename(path)} is over 25 MB`)
  return new Uint8Array(readFileSync(path))
}

/** Reads a picked PNG sprite sheet to upload as a Marker Texture (#286). Refuses any other file, and one too large to draw. */
export function readMarkerTextureSource(path: string): Uint8Array {
  const png = readImageSource(path)
  sheetSize(png)
  return png
}

/** Makes `folder` a Library: creates it and an empty `library.json` (or `seed`) when they are missing. */
export function ensureLibraryFolder(folder: string, seed: string = emptyLibraryJson()) {
  mkdirSync(folder, { recursive: true })
  const file = join(folder, LIBRARY_FILE)
  if (!existsSync(file)) writeFileAtomic(file, new TextEncoder().encode(seed))
}

/** The Library folder on disk (ADR-0011): `library.json` plus `images/`, `condition-icons/` (ADR-0032) and `marker-textures/` (#286). */
export class LibraryStore {
  constructor(
    readonly folder: string,
    private readonly fetchImpl: FetchImpl = fetch,
  ) {}

  private get file() {
    return join(this.folder, LIBRARY_FILE)
  }

  private readJson(): string {
    return readFileSync(this.file, 'utf8')
  }

  load(): LibraryView {
    let json: string
    try {
      json = this.readJson()
    } catch (error) {
      return { folder: this.folder, error: `Could not read ${LIBRARY_FILE}: ${(error as Error).message}`, ...EMPTY_LISTS }
    }
    const parsed = parseLibrary(json)
    if (!parsed.ok) return { folder: this.folder, error: parsed.error, ...EMPTY_LISTS }
    return {
      folder: this.folder,
      error: null,
      statBlocks: parsed.statBlocks.map((statBlock) => ({
        ...statBlock,
        imageState: !statBlock.image ? 'none' : imageNeedsPreparing(statBlock.image) ? 'pending' : this.localExists(statBlock.image) ? 'ready' : 'missing',
      })),
      entryErrors: parsed.errors,
      spells: parsed.spells,
      spellErrors: parsed.spellErrors,
      ...featureTemplatesView(json),
      customConditions: readCustomConditions(json),
      fiveEIcons: readFiveEIcons(json),
      keptUploads: Object.fromEntries(Object.entries(libraryKeptUploads(json)).filter(([, { image }]) => this.localExists(`${MARKER_TEXTURES_DIR}/${image}.png`))),
      ...lairActionsView(json),
    }
  }

  /** A path inside the Library folder; refuses anything that would reach outside it. */
  private inside(relative: string): string {
    const root = resolve(this.folder)
    const full = resolve(root, relative)
    if (!full.startsWith(root + sep)) throw new Error(`${relative} is outside the Library folder`)
    return full
  }

  private localExists(relative: string): boolean {
    try {
      return existsSync(this.inside(relative))
    } catch {
      return false
    }
  }

  private imageOf(statBlockId: string): string {
    const parsed = parseLibrary(this.readJson())
    const statBlock = parsed.ok ? parsed.statBlocks.find((s) => s.id === statBlockId) : undefined
    if (!statBlock?.image) throw new Error(`No image for the Stat Block "${statBlockId}"`)
    return statBlock.image
  }

  /** The original bytes of an image still to be prepared: downloaded from its URL, or read from the folder. */
  async imageSource(statBlockId: string): Promise<Uint8Array> {
    const image = this.imageOf(statBlockId)
    if (!isImageUrl(image)) return new Uint8Array(readFileSync(this.inside(image)))
    let response: Response
    try {
      response = await this.fetchImpl(image, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
    } catch (error) {
      throw new Error(`Could not download ${image}: ${(error as Error).message}`, { cause: error })
    }
    if (!response.ok) throw new Error(`Could not download ${image}: ${response.status} ${response.statusText}`.trim())
    const length = Number(response.headers.get('content-length') ?? 0)
    if (length > MAX_SOURCE_BYTES) throw new Error(`${image} is too large`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength > MAX_SOURCE_BYTES) throw new Error(`${image} is too large`)
    return bytes
  }

  /** Stores a prepared WebP Token Image in `images/` and points the Stat Block at it. */
  storePreparedImage(statBlockId: string, webp: Uint8Array) {
    if (!isWebp(webp)) throw new Error('A prepared Token Image must be WebP')
    const json = this.readJson()
    const path = preparedImagePath(statBlockId)
    const rewritten = withStatBlockImage(json, statBlockId, path)
    mkdirSync(join(this.folder, LIBRARY_IMAGES_DIR), { recursive: true })
    writeFileAtomic(this.inside(path), webp)
    this.writeJson(rewritten)
  }

  private writeJson(json: string) {
    writeFileAtomic(this.file, new TextEncoder().encode(json))
  }

  /** Every image path the Library's entries name, read as written in the file. */
  private imagesInUse(): Set<string> {
    const root = JSON.parse(this.readJson()) as { statBlocks?: unknown[] }
    const images = (root.statBlocks ?? []).map((e) => (typeof e === 'object' && e && 'image' in e ? (e as { image: unknown }).image : undefined))
    return new Set(images.filter((i): i is string => typeof i === 'string').map(normaliseImagePath))
  }

  /** Deletes an image from `images/` once no Stat Block names it any more (ADR-0012). */
  private dropIfUnused(image: string | undefined) {
    if (!image || isImageUrl(image)) return
    const path = normaliseImagePath(image)
    if (!path.startsWith(`${LIBRARY_IMAGES_DIR}/`) || this.imagesInUse().has(path)) return
    try {
      rmSync(this.inside(path), { force: true })
    } catch {
      // A path outside the folder is never deleted.
    }
  }

  private imageField(statBlockId: string): string | undefined {
    const parsed = parseLibrary(this.readJson())
    return parsed.ok ? parsed.statBlocks.find((s) => s.id === statBlockId)?.image : undefined
  }

  /**
   * Makes one Library edit from the DM View (see `LibraryCommand`), written at once. Returns the id of the Stat
   * Block, Spell, Lair Actions or Feature Template it made or changed, else null. Throws, writing nothing, on an edit it refuses.
   */
  apply(command: LibraryCommand): string | null {
    // `?.`: the DM View is a renderer, so its message is checked here, not trusted.
    switch (command?.type) {
      case 'createStatBlock': {
        const { added, rejected } = this.addStatBlocks([command.statBlock])
        if (!added.length) throw new Error(rejected[0]?.message ?? 'The Stat Block was not added')
        return added[0].id
      }
      case 'updateStatBlock':
        this.updateStatBlock(command.statBlockId, command.statBlock)
        return command.statBlockId
      case 'duplicateStatBlock':
        return this.duplicateStatBlock(command.statBlockId)
      case 'deleteStatBlock':
        this.deleteStatBlock(command.statBlockId)
        return null
      case 'createSpell':
        return this.addSpell(command.spell, command.texture)
      case 'updateSpell':
        this.updateSpell(command.spellId, command.spell, command.texture)
        return command.spellId
      case 'deleteSpell':
        this.deleteSpell(command.spellId)
        return null
      case 'createLairActions':
        return this.addLairActions(command.lairActions)
      case 'updateLairActions':
        this.updateLairActions(command.id, command.lairActions)
        return command.id
      case 'deleteLairActions':
        this.deleteLairActions(command.id)
        return null
      case 'saveFeatureTemplate':
        return this.saveFeatureTemplate(command.id, command.entry)
      case 'deleteFeatureTemplate':
        this.deleteFeatureTemplate(command.id)
        return null
      case 'addCustomCondition':
        this.addCustomCondition(command.entry)
        return null
      case 'updateCustomCondition':
        this.updateCustomCondition(command.name, command.description)
        return null
      case 'deleteCustomCondition':
        this.deleteCustomCondition(command.name)
        return null
      case 'setConditionIcon':
        this.setConditionIcon(command.target, command.webp ? new Uint8Array(command.webp) : null)
        return null
      case 'setMarkerTexture':
        this.setMarkerTexture(command.damageType, command.texture)
        return null
      case 'chooseKeptUpload':
        this.chooseKeptUpload(command.damageType)
        return null
      default:
        throw new Error(`Unknown Library edit: ${String((command as { type?: unknown } | null)?.type)}`)
    }
  }

  /**
   * Adds Stat Blocks to the Library, as the editor and the importers do; see `addStatBlocks` in core. A taken name
   * is added as a copy. Writes `library.json` safely (temporary file, then rename) and keeps unknown fields.
   */
  addStatBlocks(entries: unknown[]): Omit<AddedStatBlocks, 'json'> {
    const { json, added, rejected } = addStatBlocks(this.readJson(), entries)
    if (added.length) this.writeJson(json)
    return { added, rejected }
  }

  /** Replaces a Stat Block with an edited one, keeping unknown fields; throws, writing nothing, when it is invalid. */
  updateStatBlock(statBlockId: string, edited: unknown) {
    const before = this.imageField(statBlockId)
    this.writeJson(updateStatBlock(this.readJson(), statBlockId, edited))
    this.dropIfUnused(before)
  }

  /** Adds a copy of a Stat Block with its own copy of a stored Token Image; returns the copy's id. */
  duplicateStatBlock(statBlockId: string): string {
    const { json, id } = duplicateStatBlock(this.readJson(), statBlockId)
    const image = this.imageField(statBlockId)
    if (image && !imageNeedsPreparing(image) && this.localExists(image)) {
      const path = preparedImagePath(id)
      copyFileSync(this.inside(image), this.inside(path))
      this.writeJson(withStatBlockImage(json, id, path))
    } else this.writeJson(json)
    return id
  }

  /** Removes a Stat Block, and its stored Token Image when nothing else uses it. */
  deleteStatBlock(statBlockId: string) {
    const image = this.imageField(statBlockId)
    this.writeJson(deleteStatBlock(this.readJson(), statBlockId))
    this.dropIfUnused(image)
  }

  /** Adds one of the DM's own Spells (ADR-0022), with a new upload as its own Marker Texture if given, and returns its id; throws, writing nothing, when it is invalid or its name is taken. */
  addSpell(fields: unknown, texture?: MarkerTextureUpload): string {
    const { json, id } = addSpell(this.readJson(), withTexture(fields, texture))
    if (texture) this.writeMarkerTexture(texture)
    this.writeJson(json)
    return id
  }

  /** Replaces a Spell with an edited one, and its own Marker Texture with a new upload if given, keeping its id and unknown fields; throws, writing nothing, when it is invalid. */
  updateSpell(spellId: string, edited: unknown, texture?: MarkerTextureUpload) {
    const json = updateSpell(this.readJson(), spellId, withTexture(edited, texture))
    if (texture) this.writeMarkerTexture(texture)
    this.writeJson(json)
    this.dropUnusedMarkerTextures()
  }

  /** Removes a Spell; Effect Markers already placed with it keep their own copy. */
  deleteSpell(spellId: string) {
    this.writeJson(deleteSpell(this.readJson(), spellId))
    this.dropUnusedMarkerTextures()
  }

  /** Adds Lair Actions (ADR-0031) and returns their id; throws, writing nothing, when they are invalid. */
  addLairActions(fields: unknown): string {
    const { json, id } = addLairActions(this.readJson(), fields)
    this.writeJson(json)
    return id
  }

  /** Replaces Lair Actions with edited ones, keeping the id and unknown fields; throws, writing nothing, when invalid. */
  updateLairActions(id: string, edited: unknown) {
    this.writeJson(updateLairActions(this.readJson(), id, edited))
  }

  /** Removes Lair Actions; Projects they were added to keep their own copy. */
  deleteLairActions(id: string) {
    this.writeJson(deleteLairActions(this.readJson(), id))
  }

  /** Adds a Feature Template (ADR-0019), or replaces the one with `id`, and returns its id from now on; throws, writing nothing, when it is invalid or not there as it was. */
  saveFeatureTemplate(id: string | null, fields: unknown): string {
    const json = this.readJson()
    this.writeJson(id === null ? addFeatureTemplate(json, fields) : updateFeatureTemplate(json, id, fields))
    return featureTemplateId(validateFeatureTemplate(fields) as FeatureTemplate)
  }

  /** Removes a Feature Template; monsters that used it keep their own copy. */
  deleteFeatureTemplate(id: string) {
    this.writeJson(deleteFeatureTemplate(this.readJson(), id))
  }

  /** Saves a new Custom Condition (ADR-0025); throws, writing nothing, when it has no name or the name is taken. */
  addCustomCondition(entry: unknown) {
    this.writeJson(addCustomCondition(this.readJson(), entry as CustomCondition))
  }

  /** Sets a Custom Condition's description; an empty one takes it off. */
  updateCustomCondition(name: string, description: string) {
    this.writeJson(updateCustomCondition(this.readJson(), String(name), String(description ?? '')))
  }

  /** Takes a Custom Condition off the list; chips already placed keep their Project's copy. */
  deleteCustomCondition(name: string) {
    this.writeJson(deleteCustomCondition(this.readJson(), String(name)))
    this.dropUnusedConditionIcons()
  }

  /** The clashes the last opened Project left for the Resolve duplicates window, by id, with their Token Images. */
  private clashes = new Map<string, { clash: LibraryClash; image: Uint8Array | null }>()

  /**
   * On opening a Project (ADR-0025, ADR-0032, ADR-0036): adds, writing `library.json` once and only when something is
   * new, its Custom Conditions whose names the Library lacks with their icons (a name already there keeps the Library's
   * description and icon, and takes the Project's icon only when it has none), and its Stat Blocks and lair actions the
   * Library lacks, Token Images copied into `images/`. Returns how many Stat Blocks and lair action lists went in and
   * the clashes, each with an id and both images, held here until `resolveClashes`; they replace any held before.
   * `images` gives the Project's Token Images and Condition Icons.
   */
  takeInProject(
    project: ProjectLibraryItems,
    images: { tokenImage: (imageId: string) => Uint8Array | null; conditionIcon?: (icon: string) => Uint8Array | null },
  ): { statBlocks: number; lairActions: number; clashes: LibraryIntakeClash[] } {
    const before = this.readJson()
    const iconOf = (icon: string) => images.conditionIcon?.(icon) ?? null
    const json = mergeCustomConditions(before, project.customConditions, (icon) => isWebp(iconOf(icon) ?? new Uint8Array()))
    const tokenImages = new Map<string, Uint8Array>()
    const statBlocks = project.statBlocks.map(({ statBlock, imageId }) => {
      // A Project file is not trusted: only a Token Image's bytes give the Library item an image.
      const { image: _ignored, ...rest } = statBlock as StatBlock
      const bytes = imageId ? images.tokenImage(imageId) : null
      if (!bytes || !isWebp(bytes)) return rest as StatBlock
      const image = preparedImagePath(imageId!)
      tokenImages.set(image, bytes)
      return { ...rest, image } as StatBlock
    })
    const { add, clashes } = projectIntake(json, project.projectName, { statBlocks, lairActions: project.lairActions })
    this.clashes = new Map(clashes.map((clash) => [`clash-${++clashCount}`, { clash, image: (clash.kind === 'statBlock' && clash.project.image && tokenImages.get(clash.project.image)) || null }]))
    const held = [...this.clashes].map(([id, { clash, image }]): LibraryIntakeClash => {
      const libraryImage = clash.kind === 'statBlock' ? this.localImage(clash.library.image) : null
      return { ...clash, id, ...(libraryImage ? { libraryImage } : {}), ...(image ? { projectImage: image } : {}) }
    })
    const nothingNew = !add.statBlocks.length && !add.lairActions.length
    if (nothingNew && json === before) return { statBlocks: 0, lairActions: 0, clashes: held }
    for (const s of add.statBlocks) if (s.image) this.writeTokenImage(s.image, tokenImages.get(s.image)!)
    const had = conditionIconsInUse(before)
    for (const icon of conditionIconsInUse(json)) if (!had.has(icon)) this.writeConditionIcon(iconOf(icon)!)
    const { json: after, added } = nothingNew ? { json, added: 0 } : addFromProject(json, add)
    this.writeJson(after)
    return { statBlocks: added - add.lairActions.length, lairActions: add.lairActions.length, clashes: held }
  }

  /**
   * Applies the DM's choice for held clashes, by id (Keep both, Skip or Replace the Library's), writing `library.json`
   * once; returns how many went in. Ids it does not hold, such as those of an earlier open, are ignored. A replaced
   * Stat Block's image file is kept.
   */
  resolveClashes(choices: Record<string, ClashChoice>): number {
    if (!choices || typeof choices !== 'object') throw new Error('No duplicates to resolve')
    const picked = [...this.clashes].filter(([id]) => Object.hasOwn(choices, id))
    if (!picked.every(([id]) => ['keepBoth', 'skip', 'replace'].includes(choices[id]!))) throw new Error('Unknown choice for a duplicate')
    if (!picked.length) return 0
    for (const [id, { clash, image }] of picked) {
      this.clashes.delete(id)
      if (choices[id] !== 'skip' && clash.kind === 'statBlock' && image && clash.project.image) this.writeTokenImage(clash.project.image, image)
    }
    const { json, added } = addFromProject(
      this.readJson(),
      { statBlocks: [], lairActions: [] },
      picked.map(([id, { clash }]) => ({ clash, choice: choices[id]! })),
    )
    this.writeJson(json)
    return added
  }

  /** What to ask the DM about the spells of a Character Sheet just imported (ADR-0041); throws when `library.json` is unusable. */
  sheetSpellQuestions({ sheet, texts, answered }: SheetToAsk): SheetSpellQuestions {
    const parsed = parseLibrary(this.readJson())
    if (!parsed.ok) throw new Error(parsed.error)
    return sheetSpellQuestions(sheet, texts, parsed.spells, answered)
  }

  /**
   * Does what the DM chose about them, by question id, writing `library.json` once and only when something in it changes. Gives the answers to
   * remember, and what to ask again: what the Library says otherwise than when it was asked is left alone.
   */
  settleSheetSpells(of: SheetToAsk, questions: SheetSpellQuestions, choices: Record<string, SpellChoice>): { answers: SpellAnswer[]; again: SheetSpellQuestions } {
    if (!isRecord(choices)) throw new Error('No answers about a Character Sheet\u2019s spells')
    const before = this.readJson()
    const { json, ...settled } = settleSheetSpells(before, of, questions, choices)
    if (json !== before) this.writeJson(json)
    return settled
  }

  /** The bytes of a Library image file, or null when it is a web URL, missing or outside the folder. */
  private localImage(image: string | undefined): Uint8Array | null {
    if (!image || isImageUrl(image) || !this.localExists(image)) return null
    return new Uint8Array(readFileSync(this.inside(image)))
  }

  /** Copies a Project's Token Image into `images/` under its content id, unless it is there already. */
  private writeTokenImage(path: string, webp: Uint8Array) {
    this.writeUpload(this.inside(path), webp)
  }

  /**
   * Uploads `webp` (128 px, already prepared) as a Custom Condition's icon or in place of a 5e condition's built-in one,
   * or with null takes it off ("Back to built-in"). An image nothing uses any more is deleted.
   */
  setConditionIcon(target: ConditionIconTarget, webp: Uint8Array | null) {
    if (webp && !isWebp(webp)) throw new Error('A Condition Icon must be WebP')
    const icon = webp ? conditionIconId(webp) : null
    const json = target.kind === 'custom' ? setCustomConditionIcon(this.readJson(), String(target.name), icon) : setFiveEIcon(this.readJson(), target.condition, icon)
    if (webp) this.writeConditionIcon(webp)
    this.writeJson(json)
    this.dropUnusedConditionIcons()
  }

  /** Every uploaded icon the Library names, with its image, for the Session to draw (ADR-0032). Missing files are skipped. */
  conditionIcons(): { target: ConditionIconTarget; image: Uint8Array }[] {
    const json = this.readJson()
    return conditionIconTargets(readCustomConditions(json), readFiveEIcons(json)).flatMap(({ target, icon }) => {
      const path = this.conditionIconPath(icon)
      return existsSync(path) ? [{ target, image: new Uint8Array(readFileSync(path)) }] : []
    })
  }

  private conditionIconPath(icon: string): string {
    return this.inside(`${CONDITION_ICONS_DIR}/${icon}.webp`)
  }

  private writeConditionIcon(webp: Uint8Array) {
    this.writeUpload(this.conditionIconPath(conditionIconId(webp)), webp)
  }

  /** Deletes the icon images in `condition-icons/` that no Custom Condition or 5e replacement names. */
  private dropUnusedConditionIcons() {
    this.dropUnusedUploads(CONDITION_ICONS_DIR, /\.webp$/, new Set([...conditionIconsInUse(this.readJson())].map((icon) => `${icon}.webp`)))
  }

  /**
   * Sets a damage type's Marker Texture, a built-in one (#451) or an upload (#286), or puts its default back. Its upload is
   * kept, for `chooseKeptUpload`, until another takes its place or null, Back to default, clears it all (#447).
   * `shown` is the upload drawn until now, which may be only the open Project's: kept when the Library has none of its own.
   */
  setMarkerTexture(damageType: DamageType, texture: NewMarkerTexture | PutBackToDefault | null, shown?: MarkerTextureUpload | null) {
    const stored = isPutBack(texture) ? PUT_BACK : texture && storedMarkerTexture(texture)
    const drawn = shown && checkMarkerTexture(shown)
    const json = setDamageTypeTexture(this.readJson(), damageType, stored, drawn)
    if (isUpload(texture)) this.writeMarkerTexture(texture)
    else if (shown && libraryKeptUploads(json)[damageType]?.image === drawn?.image) this.writeMarkerTexture(shown)
    this.writeJson(json)
    this.dropUnusedMarkerTextures()
  }

  /** Goes back to the upload kept for a damage type (#447); throws, writing nothing, without one or when its image is missing or unfit. */
  chooseKeptUpload(damageType: DamageType) {
    const kept = libraryKeptUploads(this.readJson())[damageType]
    if (!kept || !this.readMarkerTexture(kept)) throw new Error(`The upload kept for ${String(damageType)} is missing or damaged; upload it again`)
    this.writeJson(setDamageTypeTexture(this.readJson(), damageType, kept))
  }

  /** Every Marker Texture the Library names and default put back, for the Session to draw. A missing or unfit image is skipped. */
  markerTextures(): TargetedMarkerTexture[] {
    return libraryMarkerTextures(this.readJson()).flatMap(({ target, texture }) => {
      const usable = this.readMarkerTexture(texture)
      return usable ? [{ target, ...usable }] : []
    })
  }

  /** One target's Marker Texture or default put back; null when the DM never chose, or its image is missing or unfit. */
  markerTexture(target: MarkerTextureTarget): NewMarkerTexture | PutBackToDefault | null {
    const texture = libraryMarkerTextures(this.readJson()).find((t) => isDeepStrictEqual(t.target, target))?.texture
    return texture ? this.readMarkerTexture(texture) : null
  }

  private readMarkerTexture(texture: MarkerTexture | PutBackToDefault): NewMarkerTexture | PutBackToDefault | null {
    if (!isUpload(texture)) return texture
    const { image, frames, layout } = texture
    try {
      const upload = { png: new Uint8Array(readFileSync(this.markerTexturePath(image))), frames, layout }
      checkMarkerTexture(upload)
      return upload
    } catch {
      return null
    }
  }

  private markerTexturePath(image: string): string {
    return this.inside(`${MARKER_TEXTURES_DIR}/${image}.png`)
  }

  private writeMarkerTexture(upload: MarkerTextureUpload) {
    this.writeUpload(this.markerTexturePath(checkMarkerTexture(upload).image), upload.png)
  }

  /** Deletes the uploads in `marker-textures/` that `library.json` no longer names, kept ones included; other files there are the DM's own. */
  private dropUnusedMarkerTextures() {
    const json = this.readJson()
    const used = [...libraryMarkerTextures(json).map(({ texture }) => texture), ...Object.values(libraryKeptUploads(json))].filter(isUpload)
    this.dropUnusedUploads(MARKER_TEXTURES_DIR, /^marker-texture-.*\.png$/, new Set(used.map(({ image }) => `${image}.png`)))
  }

  /** Writes an uploaded image, whose name is made from its content, unless it is there already; a damaged one is mended. */
  private writeUpload(path: string, bytes: Uint8Array) {
    mkdirSync(dirname(path), { recursive: true })
    if (!existsSync(path) || !readFileSync(path).equals(bytes)) writeFileAtomic(path, bytes)
  }

  /** Deletes a folder's files that are `uploads` by name and not `used`. */
  private dropUnusedUploads(folder: string, uploads: RegExp, used: Set<string>) {
    const dir = this.inside(folder)
    if (!existsSync(dir)) return
    for (const file of readdirSync(dir)) if (uploads.test(file) && !used.has(file)) rmSync(join(dir, file), { force: true })
  }

  /**
   * Imports several files of one format at once (ADR-0020): files in name order, each file's entries in its own order.
   * A file that could not be read, or is not JSON or not this format, is reported with its error and the others are
   * imported. All files are converted first and `library.json` is written once, under the duplicate rule of
   * `importConverted`. Throws, changing nothing, when `library.json` is unusable.
   */
  importFiles(converter: LibraryConverter, files: PickedFile[]): FileImportReport[] {
    const before = this.readJson()
    let json = before
    const reports = [...files]
      .sort((a, b) => byFileName(a.name, b.name))
      .map(({ name, ...file }): FileImportReport => {
        if ('error' in file) return { name, ok: false, error: file.error }
        const converted = converter.importFile(file.text)
        if (!converted.ok) return { name, ok: false, error: converted.error }
        const imported = addConverted(json, converted.entries)
        json = imported.json
        return { name, ok: true, report: imported.report }
      })
    if (json !== before) this.writeJson(json)
    return reports
  }

  /**
   * Adds converted entries to the Library under the duplicate rule (ADR-0020), writing `library.json` once: an entry
   * identical to a Stat Block there is skipped as "Already in the Library", and a taken name is added as a copy, so
   * nothing in the Library is overwritten. Web URL images stay as they are for the next Reload to download and shrink
   * (ADR-0012). Every import, from files or from Open5e on the web, follows this rule.
   */
  importConverted(entries: ConvertedEntry[]): ImportReport {
    const before = this.readJson()
    const { json, report } = addConverted(before, entries)
    if (json !== before) this.writeJson(json)
    return report
  }

  /** The documents the last listing gave, by key: an import takes only a key, and its source comes from here. */
  private open5eListed = new Map<string, Open5eDocument>()

  /** Every Open5e document that holds creatures or spells, for the "From Open5e…" dialog (ADR-0021, ADR-0028). */
  async open5eDocuments(): Promise<Open5eDocument[]> {
    const documents = await listOpen5eDocuments(this.fetchImpl)
    this.open5eListed = new Map(documents.map((d) => [d.key, d]))
    return documents
  }

  /**
   * Downloads every creature of an Open5e document, or every spell (ADR-0028), and imports them as a file import would,
   * each with the document's source (ADR-0021). Only a document the last listing gave can be imported, and its source
   * is the one worked out then, so nothing but the key comes from the renderer. The Library is written once, after the
   * last page: a failed page or a cancel (through `signal`) throws and leaves it as it was, so a document is never half
   * imported.
   */
  async importOpen5eDocument(documentKey: string, options: Open5eDownloadOptions = {}, content: Open5eContent = 'creatures'): Promise<ImportReport> {
    const listed = typeof documentKey === 'string' ? this.open5eListed.get(documentKey) : undefined
    if (!listed) throw new Error(`"${String(documentKey)}" is not one Open5e listed; list the documents again`)
    const records = await downloadOpen5e(this.fetchImpl, content === 'spells' ? 'spells' : 'creatures', listed.key, options)
    options.signal?.throwIfAborted()
    const source = listed.source
    const entries = importOpen5eRecords(records).map((entry) =>
      entry.statBlock ? { ...entry, statBlock: { ...entry.statBlock, source } } : entry.spell ? { ...entry, spell: { ...entry.spell, source } } : entry,
    )
    return this.importConverted(entries)
  }

  /**
   * The whole Library, Stat Blocks and Spells (ADR-0028), as a file in an outside format; or only the Stat Blocks with
   * the given ids, when the DM chose which to export.
   */
  exportFile(converter: LibraryConverter, ids?: string[]): ConverterExport {
    const parsed = parseLibrary(this.readJson())
    if (!parsed.ok) throw new Error(parsed.error)
    if (ids) return converter.exportFile(parsed.statBlocks.filter((s) => ids.includes(s.id)))
    const { text, notes } = converter.exportFile(parsed.statBlocks, parsed.spells)
    const textured = parsed.spells.filter((s) => s.texture)
    return { text, notes: [...notes, ...textured.map((s) => ({ label: s.name, message: 'Its own Marker Texture is left out' }))] }
  }

  /** A ready Token Image's bytes, for showing it on the DM View. */
  imageBytes(statBlockId: string): Uint8Array {
    const image = this.imageOf(statBlockId)
    if (imageNeedsPreparing(image)) throw new Error(`The image of "${statBlockId}" is not ready yet`)
    return new Uint8Array(readFileSync(this.inside(image)))
  }
}

/** Makes one Library edit, which the open Project follows where it changes a Condition Icon or a Marker Texture. Returns what `apply` does. */
export function editLibrary(store: LibraryStore, session: Session, command: LibraryCommand): string | null {
  let id: string | null = null
  // A built-in choice keeps the upload it replaces, even one only the Project has.
  if (command?.type === 'setMarkerTexture') store.setMarkerTexture(command.damageType, command.texture, drawnUpload(session, command.damageType))
  else id = store.apply(command)
  if (command.type === 'deleteCustomCondition') session.forgetCustomCondition(String(command.name))
  if (command.type === 'setConditionIcon') session.setConditionIcon(command.target, command.webp ? new Uint8Array(command.webp) : null)
  if (command.type === 'deleteSpell') session.forgetSpell(String(command.spellId))
  if (command.type === 'createSpell' || command.type === 'updateSpell') followMarkerTexture(store, session, { spellId: id! })
  if (command.type === 'setMarkerTexture' || command.type === 'chooseKeptUpload') followMarkerTexture(store, session, { damageType: command.damageType })
  return id
}

/** The upload a damage type is drawn with in the open Project, the Library's or the Project's own; null without one. */
function drawnUpload(session: Session, damageType: DamageType): MarkerTextureUpload | null {
  const drawn = session.dmModel().markerTextures.damageTypes[damageType]
  const png = isUpload(drawn) && session.markerTextureBytes(drawn.image)
  return png ? { png, frames: drawn.frames, layout: drawn.layout } : null
}

/** Has the open Project draw what the Library now has for a target; without a choice there, the Project's own stays. */
function followMarkerTexture(store: LibraryStore, session: Session, target: MarkerTextureTarget) {
  const texture = store.markerTexture(target)
  if (texture) session.setMarkerTexture(target, isPutBack(texture) ? null : texture)
}

/** Name order as a file dialog shows it: ignoring case, and numbers by value ("part 2" before "part 10"). */
const byFileName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })

/** Reads a file the DM picked to import; one that cannot be read carries its error, so the other files still come in. */
export function readPickedFile(path: string): PickedFile {
  try {
    return { name: basename(path), text: readFileSync(path, 'utf8') }
  } catch (error) {
    return { name: basename(path), error: `Could not read the file: ${(error as Error).message}` }
  }
}

/**
 * `importConverted` without the write: the Library's text after adding the entries, Stat Blocks under the duplicate
 * rule (ADR-0020) and Spells under the same-name rule (ADR-0028), and the per-entry report.
 */
function addConverted(before: string, entries: ConvertedEntry[]): { json: string; report: ImportReport } {
  const statBlocks = entries.filter((e): e is Extract<ConvertedEntry, { statBlock: StatBlock }> => e.statBlock !== undefined)
  const spells = entries.filter((e): e is Extract<ConvertedEntry, { spell: object }> => e.spell !== undefined)
  // The converter's id is made from the entry's name; leaving it out lets the Library make it from the final name,
  // so a copy gets "goblin-copy" rather than keeping a free "goblin" next to the DM's own Goblin with another id.
  const withStatBlocks = importStatBlocks(
    before,
    statBlocks.map((e) => withoutId(e.statBlock)),
  )
  const withSpells = importSpells(
    withStatBlocks.json,
    spells.map((e) => e.spell),
  )
  const report: ImportReport = { added: [], skipped: [] }
  // The report names only a Spell's kind; a Stat Block's is left out.
  const kindOf = (entry: ConvertedEntry) => (entry.kind === 'spell' ? { kind: entry.kind } : {})
  for (const entry of entries) if (entry.skipped !== undefined) report.skipped.push({ index: entry.index, label: entry.label, ...kindOf(entry), reason: entry.skipped })
  const record = (entry: ConvertedEntry, outcome: ImportOutcome) => {
    const base = { index: entry.index, label: entry.label, ...kindOf(entry) }
    if (outcome.kind === 'added') report.added.push({ ...base, id: outcome.id, name: outcome.name, notes: entry.notes })
    else if (outcome.kind === 'rejected') report.skipped.push({ ...base, reason: outcome.message })
    else {
      const reason = outcome.kind === 'filledIn' ? `Filled in: ${outcome.filled.map((part) => FILLABLE_NAMES[part]).join(', ')}` : DUPLICATE_REASONS[outcome.kind]
      report.skipped.push({ ...base, reason, duplicate: outcome.kind })
    }
  }
  statBlocks.forEach((entry, i) => record(entry, withStatBlocks.outcomes[i]!))
  spells.forEach((entry, i) => record(entry, withSpells.outcomes[i]!))
  report.added.sort((a, b) => a.index - b.index)
  report.skipped.sort((a, b) => a.index - b.index)
  return { json: withSpells.json, report }
}

/** A Spell's fields from the editor, with a new upload, if any, as its own Marker Texture. */
const withTexture = (fields: unknown, upload: MarkerTextureUpload | undefined) => (upload ? { ...(fields as object), texture: checkMarkerTexture(upload) } : fields)

const withoutId = ({ id: _id, ...fields }: StatBlock) => fields

const normaliseImagePath = (image: string) => image.replace(/\\/g, '/').replace(/^\.\//, '')

/** The lists of a Library view that has none, as when `library.json` cannot be read. */
const EMPTY_LISTS: Omit<LibraryView, 'folder' | 'error'> = {
  statBlocks: [],
  entryErrors: [],
  spells: [],
  spellErrors: [],
  featureTemplates: [],
  featureTemplateErrors: [],
  customConditions: [],
  fiveEIcons: {},
  keptUploads: {},
  lairActions: [],
  lairActionErrors: [],
}

/** The Library's own Lair Actions as the DM View shows them (ADR-0031). */
function lairActionsView(json: string): Pick<LibraryView, 'lairActions' | 'lairActionErrors'> {
  const { lairActions, errors } = readLairActions(json)
  return { lairActions, lairActionErrors: errors }
}

/** The Library's own Feature Templates as the DM View shows them (ADR-0019). */
function featureTemplatesView(json: string): Pick<LibraryView, 'featureTemplates' | 'featureTemplateErrors'> {
  const { templates, errors } = readFeatureTemplates(json)
  return { featureTemplates: templates, featureTemplateErrors: errors }
}
