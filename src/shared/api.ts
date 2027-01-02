import type { DiagonalUnit, Resolution } from '../core/tableScale'
import type { PanelWidths, ResizablePanel } from './panelWidths'
import type { Appearance, Theme } from './theme'
import type { SheetChange } from '../core/characterSheet'
import type { ClashChoice, LibraryClash, LibraryEntryError, Spell, StatBlock } from '../core/library'
import type { FeatureTemplate, LibraryFeatureTemplate } from '../core/libraryFeatureTemplates'
import type { DamageType } from '../core/areaEffects'
import type { MarkerTextureUpload, NewMarkerTexture, PutBackToDefault, UploadedMarkerTexture } from '../core/markerTexture'
import type { ConditionIconTarget, CustomCondition, FiveECondition } from '../core/conditions'
import type { LairActions } from '../core/libraryLairActions'
import type { SheetSpellQuestions } from '../core/sheetSpellIntake'
import type { SpellChoice } from '../core/spellAnswers'
import type { StatBlockFields } from '../core/statBlockDraft'
import type { EditedSpellFields } from '../core/spellDraft'
import type { ConverterExport, FileImportReport, ImportReport } from '../core/converters/converter'
import type { Open5eContent, Open5eDocument, Open5eProgress } from '../core/open5eWeb'
import type { WindowArrangement } from '../core/windowArrangement'
import type { Command, CommandResult, DmViewModel, MapPieceImage, TableViewWindowModel } from '../core/types'

/** A file or folder in the Notes folder (#272), by its path inside it with `/`. */
export interface NoteEntry {
  path: string
  folder: boolean
}

/** What a Notion import (#289) did. */
export interface NotionImportSummary {
  /** The folder of the Notes folder it wrote to. */
  folder: string
  /** How many Notes are new. */
  added: number
  /** How many Notes took a change made only in Notion. */
  updated: number
  /** How many Notes changed on both sides, settled as the DM chose. */
  conflicts: number
  /** The Notes whose page is no longer in Notion, by path; they are kept. */
  gone: string[]
}

/** A Note changed both by the DM and in Notion since the last Notion import. */
export interface NotionConflict {
  /** Its Notion page's id. */
  id: string
  path: string
  /** The DM changed it while the list was open, so a choice made before does not count. */
  editedSince: boolean
}

/** What to do with a Note changed on both sides: Keep mine, Take Notion's, or Keep both. */
export type NotionChoice = 'mine' | 'notion' | 'both'

/** A Notion import that is done, or that waits for the DM's choices with nothing written yet. */
export type NotionImportResult = { summary: NotionImportSummary } | { conflicts: NotionConflict[] }

/** The folders the DM can open in the system's file browser: the Library folder and the open Project's Notes folder. */
export type OpenableFolder = 'library' | 'notes'

/** A Notes call's answer: its value, or why it failed. */
export type NotesResponse<T = null> = { ok: true; value: T } | { ok: false; error: string }

/** A Map Piece image as the screens decode it. */
export interface MapImage {
  imageId: string
  mime: string
  bytes: Uint8Array
}

export interface DisplayChoice {
  id: number
  /** The number Identify shows on this monitor; displays are listed in this order. */
  number: number
  /** Where the monitor sits, such as "Left" or "Top right" (see nameDisplays). */
  name: string
  /** Real panel pixels, not the OS's scaled ones (see physicalResolution). */
  width: number
  height: number
  /** True for the monitor the DM View is on. */
  dmView: boolean
}

/** What Check now found (#281): up to date at `version`, downloading `version`, the check failed, or a development run has no updates. */
export type UpdateCheck = { found: 'none' | 'downloading'; version: string } | { found: 'failed' } | { found: 'unavailable' }

export interface AppStatus {
  /** Where the Project autosaves to, or null if it lives only in the app's recovery file. */
  filePath: string | null
  /** True while there are changes not yet written to disk. */
  dirty: boolean
  lastError: string | null
  displays: DisplayChoice[]
  /** The display the Table View window is on, or null when it runs as a normal window. */
  tableDisplayId: number | null
  /** Set when there are several extra displays and the DM has not picked one yet. */
  needsDisplayPick: boolean
  /** False while the Table View window is Hidden: at startup, and after the DM hides or closes it. */
  tableViewWindowShown: boolean
  /** The Table Display's real panel resolution, or null when Windowed. */
  detectedResolution: Resolution | null
  /** The resolution the DM typed, which Table Scale uses over the detected one; null to use the detected one. */
  resolutionOverride: Resolution | null
  /** The unit the DM types the Table Display's diagonal in. */
  diagonalUnit: DiagonalUnit
  /** How wide the DM dragged the panels; the same for every Project. */
  panelWidths: PanelWidths
  /** The DM View's Theme and the DM's own Themes (#177); the same for every Project. */
  appearance: Appearance
  /** False until the guided tour (#282) ends or is skipped; only a first start has it false. */
  tourSeen: boolean
  /** Whether the app checks for a newer version at start (#281); the same for every Project. */
  checkForUpdates: boolean
  /** Whether Effect Markers animate, on both screens (#285); the same for every Project. */
  animations: boolean
  /** The newer version downloaded and waiting to install on quit, or null. */
  updateReady: string | null
}

/** Export a Theme: the path written, or null when the DM cancelled. */
export type ThemeExportResponse = { ok: true; path: string | null } | { ok: false; error: string }
/** Import a Theme file: the Theme read, or null when the DM cancelled. */
export type ThemeImportResponse = { ok: true; theme: Theme | null } | { ok: false; error: string }

/**
 * Where a Stat Block's Token Image stands: none, ready in `images/`, still to be shrunk and stored (a web URL or
 * another local file), or named but missing from the folder.
 */
export type LibraryImageState = 'none' | 'ready' | 'pending' | 'missing'

export interface LibraryStatBlockView extends StatBlock {
  imageState: LibraryImageState
}

/** The Library as the DM View shows it. */
export interface LibraryView {
  folder: string
  /** Set when the whole `library.json` is unusable; the list is then empty. */
  error: string | null
  statBlocks: LibraryStatBlockView[]
  /** Entries that were skipped, and why. */
  entryErrors: LibraryEntryError[]
  /** The Library's own Spells (ADR-0022). */
  spells: Spell[]
  /** Spells that were skipped, and why; `index` is the position in `spells` in library.json. */
  spellErrors: LibraryEntryError[]
  /** The DM's own Feature Templates (ADR-0019), each with its place in the file's list. */
  featureTemplates: LibraryFeatureTemplate[]
  /** Feature Templates that were skipped, and why. */
  featureTemplateErrors: LibraryEntryError[]
  /** The DM's Custom Conditions (ADR-0025), suggested in every Project's Conditions editor. */
  customConditions: CustomCondition[]
  /** The DM's uploaded icons replacing built-in 5e Condition Icons, by condition (ADR-0032). */
  fiveEIcons: Partial<Record<FiveECondition, string>>
  /** The uploaded Marker Textures kept for damage types that now have a built-in one or their default (#447). */
  keptUploads: Partial<Record<DamageType, UploadedMarkerTexture>>
  /** The Library's own Lair Actions (ADR-0031), for the Lair of any Project. */
  lairActions: LairActions[]
  /** Lair Actions that were skipped, and why; `index` is the position in `lairActions` in library.json. */
  lairActionErrors: LibraryEntryError[]
}

/** What opening a Project did to the Library (ADR-0036): how many items it added, and the clashes for Resolve duplicates. */
export interface LibraryIntake {
  projectName: string
  statBlocks: number
  lairActions: number
  clashes: LibraryIntakeClash[]
}
/** A clash for Resolve duplicates, with the id its choice is sent back under and both Stat Blocks' images. */
export type LibraryIntakeClash = LibraryClash & { id: string; libraryImage?: Uint8Array; projectImage?: Uint8Array }
/** What importing a PC's Character Sheet asks about its spells (#488): what to add, what to fill in, and what differs. */
export interface SheetSpellAsk extends SheetSpellQuestions {
  /** What its answer is sent back under. */
  id: number
  pcName: string
  /** Asked before, but the Library changed until the DM answered. */
  again: boolean
}
export type LibraryResponse = { ok: true; library: LibraryView } | { ok: false; error: string }
/** A Library change: the Library after it, and the id of the Stat Block or Spell made or changed. */
export type LibraryEditResponse = { ok: true; library: LibraryView; id: string } | { ok: false; error: string }
/** After an Open5e import: the Library as it is now and what happened to each entry; `report` is null when cancelled. */
export type LibraryImportResponse = { ok: true; library: LibraryView; report: ImportReport | null } | { ok: false; error: string }
/** After a file import: the Library as it is now and, per picked file, what happened to each entry; `files` is null when cancelled. */
export type LibraryFilesImportResponse = { ok: true; library: LibraryView; files: FileImportReport[] | null } | { ok: false; error: string }
/** After an export: where the file went (null when cancelled), how many Stat Blocks and Spells it holds, and what was left out. */
export type LibraryExportResponse =
  | { ok: true; path: string | null; count: number; spellCount: number; notes: ConverterExport['notes'] }
  | { ok: false; error: string }
/** The Open5e documents that hold creatures, in the order the dialog lists them (ADR-0021). */
export type Open5eDocumentsResponse = { ok: true; documents: Open5eDocument[] } | { ok: false; error: string }
/** An Open5e download's progress, tagged with the id the renderer gave that download, so a Retry never shows an old one's. */
export type Open5eProgressEvent = Open5eProgress & { downloadId: number }
export type BytesResponse = { ok: true; bytes: Uint8Array } | { ok: false; error: string }
/** A picked file's bytes, or null when the DM cancelled the pick. */
export type PickedBytesResponse = { ok: true; bytes: Uint8Array | null } | { ok: false; error: string }

/** One Library edit (ADR-0011), sent through `DndSplitterApi.library`. The fields are checked in the main process. */
export type LibraryCommand =
  /** Adds a new Stat Block (its fields, no id) to the Library; a taken name is added as a copy. */
  | { type: 'createStatBlock'; statBlock: StatBlockFields }
  /** Replaces a Stat Block's fields with edited ones, keeping its id and any unknown fields. */
  | { type: 'updateStatBlock'; statBlockId: string; statBlock: StatBlockFields }
  /** Adds a copy of a Stat Block, named as a copy. */
  | { type: 'duplicateStatBlock'; statBlockId: string }
  | { type: 'deleteStatBlock'; statBlockId: string }
  /** Adds one of the DM's own Spells (its fields, no id) to the Library (ADR-0022); a taken name is refused. `texture` is a new upload for its own Marker Texture (#286). */
  | { type: 'createSpell'; spell: EditedSpellFields; texture?: MarkerTextureUpload }
  /** Replaces a Spell's fields with edited ones, keeping its id and any unknown fields. Leaving out a `texture` the Library had puts it back to From damage type. */
  | { type: 'updateSpell'; spellId: string; spell: EditedSpellFields; texture?: MarkerTextureUpload }
  | { type: 'deleteSpell'; spellId: string }
  /** Adds Lair Actions (their name and actions, no id) to the Library (ADR-0031). */
  | { type: 'createLairActions'; lairActions: Omit<LairActions, 'id'> }
  /** Replaces Lair Actions' name and actions, keeping their id and any unknown fields. */
  | { type: 'updateLairActions'; id: string; lairActions: Omit<LairActions, 'id'> }
  | { type: 'deleteLairActions'; id: string }
  /** Adds one of the DM's own Feature Templates (ADR-0019), or replaces the one with `id` (`featureTemplateId`), which then has another. */
  | { type: 'saveFeatureTemplate'; id: string | null; entry: FeatureTemplate }
  | { type: 'deleteFeatureTemplate'; id: string }
  /** Saves a new Custom Condition (ADR-0025) to the Library; a name already there (ignoring case), or of a 5e condition, is refused. */
  | { type: 'addCustomCondition'; entry: CustomCondition }
  /** Sets the description of the Library's Custom Condition called `name`; empty takes it off. */
  | { type: 'updateCustomCondition'; name: string; description: string }
  /** Takes a Custom Condition off the Library's list; chips already placed stay. */
  | { type: 'deleteCustomCondition'; name: string }
  /**
   * Stores a prepared (128 px WebP) Condition Icon in the Library as a Custom Condition's or in place of a 5e
   * condition's built-in one, and draws it on the Tokens at once; null takes it off ("Back to built-in").
   */
  | { type: 'setConditionIcon'; target: ConditionIconTarget; webp: Uint8Array | null }
  /**
   * Sets a damage type's Marker Texture in the Library, a built-in one (#451) or a sprite sheet to store (#286), and draws
   * it on both screens at once. A built-in one, or its default put back, keeps its upload; null, "Back to default", clears
   * that too. Either default holds against the choice a Project carries (#447).
   */
  | { type: 'setMarkerTexture'; damageType: DamageType; texture: NewMarkerTexture | PutBackToDefault | null }
  /** Goes back to the upload the Library keeps for a damage type (`LibraryView.keptUploads`, #447), on both screens at once. */
  | { type: 'chooseKeptUpload'; damageType: DamageType }

/** The Library edits that answer with the id of the Stat Block, Spell, Lair Actions or Feature Template they made or changed. */
export type LibraryEditWithId = 'createStatBlock' | 'updateStatBlock' | 'duplicateStatBlock' | 'createSpell' | 'updateSpell' | 'createLairActions' | 'updateLairActions' | 'saveFeatureTemplate'

export type DispatchResponse = { ok: true; result: CommandResult } | { ok: false; error: string }

/** Sends one command to the Session. */
export type Dispatch = (command: Command) => Promise<DispatchResponse>

/** What the preload script exposes as `window.dndSplitter`. */
export interface DndSplitterApi {
  // DM View
  dispatch(command: Command): Promise<DispatchResponse>
  /** Lets the DM pick an image or `.dd2vtt`: a new Project from it, or with a Map open, one more Map (its id is `createdId`). */
  importMap(): Promise<DispatchResponse>
  /** Lets the DM pick an image or `.dd2vtt` and adds it to the Map as a Map Piece (ADR-0017); its id is `createdId`. */
  addMapPiece(): Promise<DispatchResponse>
  openProject(): Promise<DispatchResponse>
  /** Saves the open Project, then starts an empty one that keeps the Table Display settings. */
  newProject(): Promise<DispatchResponse>
  /** Saves the open Project, then opens the sample Project (#282) as a new, unsaved one. */
  openSample(): Promise<DispatchResponse>
  /** Remembers that the guided tour ended or was skipped, so it never starts by itself again. */
  markTourSeen(): Promise<void>
  saveProjectAs(): Promise<DispatchResponse>
  chooseTableDisplay(displayId: number | null): Promise<void>
  /** Opens the Table View window if it is not up yet. */
  showTableViewWindow(): Promise<void>
  /** Show and Send (#518): Sends the open Map and opens the Table View window with it. A Send that fails opens no window. */
  showAndSend(): Promise<DispatchResponse>
  /** Closes the Table View window (Hidden) if it is up. */
  hideTableViewWindow(): Promise<void>
  /** Briefly shows each monitor's number on that monitor. */
  identifyDisplays(): Promise<void>
  /** Types the Table Display's resolution for Table Scale; null goes back to the detected one. */
  setResolutionOverride(resolution: Resolution | null): Promise<void>
  setDiagonalUnit(unit: DiagonalUnit): Promise<void>
  /** Turns the Effect Markers' animations on or off, on both screens at once, on this computer. */
  setAnimations(on: boolean): Promise<void>
  /** Remembers how wide the DM dragged a panel, clamped to about 280-700 px, for every Project. */
  setPanelWidth(panel: ResizablePanel, width: number): Promise<void>
  /** The Appearance at startup, read before the first paint so the DM View never flashes another Theme. */
  initialAppearance: Appearance
  /** The most frames per second the Map is drawn at, or 0 for as many as the monitor shows; the e2e tests set it (#455). */
  maxFps: number
  /** Saves the chosen Theme and the custom Themes on this computer. */
  setAppearance(appearance: Appearance): Promise<void>
  /** Writes a Theme to a `<name>.theme.json` file the DM picks. */
  exportTheme(theme: Theme): Promise<ThemeExportResponse>
  /** Reads a Theme file the DM picks; the caller adds it as a custom Theme. */
  importTheme(): Promise<ThemeImportResponse>
  /** Turns the check for a newer version at start on or off, on this computer. */
  setCheckForUpdates(on: boolean): Promise<void>
  /** Checks for a newer version now; a found one downloads and then shows as `updateReady`. */
  checkForUpdates(): Promise<UpdateCheck>
  /** Shows the Library folder or the open Project's Notes folder in the system's file browser (#405); main knows where each is, so it takes no path. */
  openFolder(which: OpenableFolder): Promise<NotesResponse>
  /** Quits, installs the downloaded update and opens the app again. */
  restartToInstall(): Promise<void>
  /** Reads the Library again from disk (Reload). The first time, sets up the sample Library if none was picked. */
  loadLibrary(): Promise<LibraryResponse>
  /** Lets the DM pick another Library folder; an empty folder gets an empty `library.json`. */
  chooseLibraryFolder(): Promise<LibraryResponse>
  /** The original bytes of a Token Image still to be prepared: downloaded, or read from the Library folder. */
  libraryImageSource(statBlockId: string): Promise<BytesResponse>
  /** Stores a prepared (shrunk, WebP) Token Image and points its Stat Block at it. */
  storeLibraryImage(statBlockId: string, webp: Uint8Array): Promise<LibraryResponse>
  /** A ready Token Image, to show on the DM View. */
  libraryImage(statBlockId: string): Promise<BytesResponse>
  /**
   * Makes one Library edit (see `LibraryCommand`) and answers with the Library after it; edits that make or change a
   * Stat Block, Spell, Lair Actions or Feature Template also answer with its id.
   */
  library<C extends LibraryCommand>(command: C): Promise<C['type'] extends LibraryEditWithId ? LibraryEditResponse : LibraryResponse>
  /** After a Project opens (ADR-0036): what it added to the Library, and the clashes the DM resolves. */
  onLibraryIntake(listener: (intake: LibraryIntake) => void): () => void
  /** Resolve duplicates: the choices by clash id; ids of an earlier `onLibraryIntake` are ignored. Answers with the Library after. */
  resolveLibraryClashes(choices: Record<string, ClashChoice>): Promise<LibraryResponse>
  /** Lets the DM pick a PNG, WebP or JPEG for a Condition Icon (ADR-0032); refuses one over 25 MB. Null when cancelled. */
  pickConditionIcon(): Promise<PickedBytesResponse>
  /** Lets the DM pick a PNG sprite sheet for a Marker Texture (#286); refuses any other file, one over 25 MB or one too large to draw. Null when cancelled. */
  pickMarkerTexture(): Promise<PickedBytesResponse>
  /** Lets the DM pick one or more files in an outside format (a converter id, such as "5etools") and adds their entries to the Library. */
  importLibrary(format: string): Promise<LibraryFilesImportResponse>
  /** Tells, once the DM has picked the files of an `importLibrary`, how many there are, for the busy note. */
  onImportFilesPicked(listener: (count: number) => void): () => void
  /** Lets the DM save the Library, or only the given Stat Blocks, as a file in an outside format. */
  exportLibrary(format: string, statBlockIds?: string[]): Promise<LibraryExportResponse>
  /** Lists the Open5e documents that hold creatures or spells (ADR-0021, ADR-0028). */
  open5eDocuments(): Promise<Open5eDocumentsResponse>
  /**
   * Downloads a whole Open5e document's creatures, or its spells, by the key `open5eDocuments` listed it under, into
   * the Library, written once at the end. Its progress events carry `downloadId`. `report` is null when cancelled; a
   * failed page answers an error. Either way the Library is unchanged.
   */
  importOpen5eDocument(documentKey: string, downloadId: number, content: Open5eContent): Promise<LibraryImportResponse>
  /** Cancels the Open5e download under way, if any. */
  cancelOpen5eImport(): Promise<void>
  onOpen5eProgress(listener: (progress: Open5eProgressEvent) => void): () => void
  // Character Sheets (#277). Main reads only a PDF the DM picks in its dialog or the one a PC's stored sheet names; a
  // window never gives it a path. A failed import answers a message for the DM and changes nothing.
  /**
   * Lets the DM pick a More Purple More Better PDF and gives it to a PC, replacing the sheet it had; with null, makes a PC
   * named after the sheet's character, whose id is `createdId`.
   */
  importCharacterSheet(pcId: string | null): Promise<DispatchResponse>
  /** Reads a PC's sheet again from the PDF it came from, or, when that has moved, from the one the DM then picks. */
  reimportCharacterSheet(pcId: string): Promise<DispatchResponse>
  /** What to ask about the spells of a sheet just imported, for one import at a time (#488); null when that is over, also because the PC or its sheet is gone. */
  onSheetSpells(listener: (ask: SheetSpellAsk | null) => void): () => void
  /**
   * The DM's choices by question id, for the `onSheetSpells` with this id; one left out decides nothing. Answers with the Library after, and what there
   * is to ask next comes by `onSheetSpells`. A failed one changes nothing and stays open.
   */
  answerSheetSpells(askId: number, choices: Record<string, SpellChoice>): Promise<LibraryResponse>
  /** Whether the PDF of a PC's sheet was modified after the import, or that main does not follow its path. */
  characterSheetChanged(pcId: string): Promise<SheetChange>
  /** `opened` counts the Projects opened, so another number is another Project, also when it is the same file again. */
  onDmModel(listener: (model: DmViewModel, opened: number) => void): () => void
  /** Saves the Vault window and the Item windows of Project `opened` (#401); dropped when another was opened since. */
  arrangeWindows(opened: number, arrangement: WindowArrangement): Promise<void>
  // Notes (#272): paths are inside the Project's Notes folder (`DmViewModel.notesFolder`), with `/`; others are refused.
  /** Lets the DM pick the Project's Notes folder, which new Projects then start with. The path, or null when cancelled. */
  chooseNotesFolder(): Promise<NotesResponse<string | null>>
  /** Every file and folder in the Notes folder, depth first and sorted; hidden ones (`.obsidian`, `.trash`) are left out. */
  listNotes(): Promise<NotesResponse<NoteEntry[]>>
  readNote(path: string): Promise<NotesResponse<string>>
  /** A file's bytes, such as an image a Note shows (`![[map.png]]`). */
  readNoteFile(path: string): Promise<NotesResponse<Uint8Array>>
  /**
   * Saves a Note; the last save wins against other apps. With `over` (a Story Board's save, #525) it writes only while the file still holds that text:
   * else the answer is the text it holds now, and nothing was written. A file that is gone is then an error, and not made again.
   */
  writeNote(path: string, text: string, over?: string): Promise<NotesResponse<string | null>>
  /** Makes a Note (`.md`) with its folders; refuses one that exists. */
  createNote(path: string, text?: string): Promise<NotesResponse>
  createNoteFolder(path: string): Promise<NotesResponse>
  /** Saves a file dropped or pasted into a folder ('' for the top level) under its name, numbered when taken, never overwriting (#326); its path. */
  addNoteFile(folder: string, name: string, bytes: Uint8Array): Promise<NotesResponse<string>>
  /**
   * Add file… (#331): main asks for files in the computer's dialog and copies them into `folder` like `addNoteFile`:
   * the paths added (none when cancelled) and a message for each file it could not copy.
   */
  pickNoteFiles(folder: string): Promise<NotesResponse<{ added: string[]; failed: string[] }>>
  /**
   * Import from Notion… (#289): main asks for the zip of a "Markdown & CSV" export and copies its pages into a folder of
   * the Notes folder, as Notes; Notes from an earlier import are updated. Null when the DM cancels; writes nothing when
   * it fails, or while Notes changed on both sides wait for `resolveNotionImport`.
   */
  importNotion(): Promise<NotesResponse<NotionImportResult | null>>
  /**
   * Finishes the waiting Notion import with the DM's choices by page id, or drops it with null (then the answer is null).
   * Answers conflicts again, writing nothing, when one has no choice or its Note was edited since.
   */
  resolveNotionImport(choices: Record<string, NotionChoice> | null): Promise<NotesResponse<NotionImportResult | null>>
  /** How far the running Notion import is, from 0 to 1; the first comes once the DM has picked the zip (#372). */
  onNotionProgress(listener: (fraction: number) => void): () => void
  /** Opens a file in the Notes folder in the computer's default app, for a link to something neither a Note nor an image (#326). */
  openNoteFile(path: string): Promise<NotesResponse>
  /** Renames or moves a Note, file or folder, and rewrites the links to it in every Note. */
  moveNote(from: string, to: string): Promise<NotesResponse>
  /** Deletes a Note, file or folder into the Notes folder's `.trash`; its path there, so moveNote back undoes it. Ask the DM first with the app's own dialog. */
  trashNote(path: string): Promise<NotesResponse<string>>
  /** Whether the Notes folder is an Obsidian vault, so the Notes tree offers Open in Obsidian. */
  isObsidianVault(): Promise<NotesResponse<boolean>>
  /** Opens a Note in Obsidian (`obsidian://open`); refused when the folder is not a vault. */
  openInObsidian(path: string): Promise<NotesResponse>
  /** Watches the open files of the Notes folder for changes on disk, replacing the last watched ones; [] stops watching. Only `dm/watchedFiles.ts` calls it. */
  watchNotes(paths: string[]): Promise<NotesResponse>
  /** A watched file's text after it changed on disk, by this app or another (Obsidian); null when it was deleted. */
  onNoteChanged(listener: (change: { path: string; text: string | null }) => void): () => void
  /** Opens a web page in the computer's browser, from a Story Board's card (#524); refuses anything but `http` and `https`. */
  openWebPage(url: string): Promise<NotesResponse>
  /** A file was added, moved, renamed or deleted in the Notes folder from this app, so a listing of it is stale. */
  onNotesListChanged(listener: () => void): () => void
  /** The mouse Back/Forward buttons as Windows sends them to the app window (`app-command`), not to the page. */
  onAppCommand(listener: (command: 'browser-backward' | 'browser-forward') => void): () => void
  /** With each `onDmModel` too, in the same moment, so a page that takes both draws them at once. */
  onStatus(listener: (status: AppStatus) => void): () => void
  // Both screens
  /** A Map Piece image of the open Project, by the id a Map Piece in either screen's model names. */
  mapImage(imageId: string): Promise<BytesResponse>
  /** A Token Image of the open Project (WebP), by the id a Token in either screen's model names. */
  tokenImage(imageId: string): Promise<BytesResponse>
  /** An uploaded Condition Icon (128 px WebP), by the id a Token's marks name (ADR-0032). */
  conditionIcon(iconId: string): Promise<BytesResponse>
  /** An uploaded Marker Texture's sprite sheet (PNG), by the `image` id either screen's model names (#286). */
  markerTexture(imageId: string): Promise<BytesResponse>
  /** An image of a Handout players see (#319), by the id the Table View window model names. */
  handoutImage(imageId: string): Promise<BytesResponse>
  /** The Map is drawn: this window just showed the first frame that has every Map Piece of its Map in it (#510). */
  mapDrawn(): void
  // Table View window
  /** Null means black: nothing has been Sent yet. `animations` is this computer's switch (#285). `modelNumber` is for `playerModelDrawn`. */
  onPlayerModel(listener: (model: TableViewWindowModel | null, animations: boolean, modelNumber: number) => void): () => void
  /**
   * The model with this number is drawn with all its Map's images, or is black (#514). The window stays invisible until then. Resolves to
   * whether players see it now; false when a newer model is on its way, which then has to be told of too.
   */
  playerModelDrawn(modelNumber: number): Promise<boolean>
  /** The images of the open Map, to load ahead so that a Send shows it at once (#517). All the window is told of a Map before its Send. */
  onLoadAhead(listener: (images: MapPieceImage[]) => void): () => void
  /** The Theme in use (#422): once the window is ready, before its first model, and at every change; apart from Send. */
  onTheme(listener: (theme: Theme) => void): () => void
  /** Whether the DM View has something that is not saved and may not be lost: while it has, main keeps it open and asks it to ask the DM (`onAskToLeave`, #525). */
  setUnsaved(unsaved: boolean): void
  /** The DM quits with something unsaved. Answer at once with `setUnsaved`, or the next try closes the app; then close the window when the DM leaves. */
  onAskToLeave(listener: () => void): () => void
  /** Asks the main process to send the current models again. */
  ready(): void
}

export const IPC = {
  dispatch: 'dm:dispatch',
  importMap: 'dm:import-map',
  addMapPiece: 'dm:add-map-piece',
  openProject: 'dm:open-project',
  newProject: 'dm:new-project',
  openSample: 'dm:open-sample',
  tourSeen: 'dm:tour-seen',
  saveProjectAs: 'dm:save-project-as',
  chooseTableDisplay: 'dm:choose-table-display',
  showTableViewWindow: 'dm:show-table-view-window',
  showAndSend: 'dm:show-and-send',
  hideTableViewWindow: 'dm:hide-table-view-window',
  identifyDisplays: 'dm:identify-displays',
  setResolutionOverride: 'dm:set-resolution-override',
  setDiagonalUnit: 'dm:set-diagonal-unit',
  setAnimations: 'dm:set-animations',
  setPanelWidth: 'dm:set-panel-width',
  appearance: 'dm:appearance',
  setAppearance: 'dm:set-appearance',
  exportTheme: 'dm:export-theme',
  importTheme: 'dm:import-theme',
  setCheckForUpdates: 'dm:set-check-for-updates',
  checkForUpdates: 'dm:check-for-updates',
  restartToInstall: 'dm:restart-to-install',
  openFolder: 'dm:open-folder',
  loadLibrary: 'library:load',
  chooseLibraryFolder: 'library:choose-folder',
  libraryImageSource: 'library:image-source',
  storeLibraryImage: 'library:store-image',
  libraryImage: 'library:image',
  library: 'library:edit',
  libraryIntake: 'library:intake',
  resolveLibraryClashes: 'library:resolve-clashes',
  pickConditionIcon: 'library:pick-condition-icon',
  pickMarkerTexture: 'library:pick-marker-texture',
  importLibrary: 'library:import',
  importFilesPicked: 'library:import-files-picked',
  exportLibrary: 'library:export',
  open5eDocuments: 'library:open5e-documents',
  importOpen5eDocument: 'library:open5e-import',
  cancelOpen5eImport: 'library:open5e-cancel',
  open5eProgress: 'library:open5e-progress',
  importCharacterSheet: 'sheet:import',
  reimportCharacterSheet: 'sheet:reimport',
  characterSheetChanged: 'sheet:changed',
  sheetSpells: 'sheet:spells',
  answerSheetSpells: 'sheet:answer-spells',
  chooseNotesFolder: 'notes:choose-folder',
  listNotes: 'notes:list',
  readNote: 'notes:read',
  readNoteFile: 'notes:read-file',
  writeNote: 'notes:write',
  createNote: 'notes:create-note',
  createNoteFolder: 'notes:create-folder',
  addNoteFile: 'notes:add-file',
  pickNoteFiles: 'notes:pick-files',
  importNotion: 'notes:import-notion',
  resolveNotionImport: 'notes:resolve-notion-import',
  notionProgress: 'notes:notion-progress',
  openNoteFile: 'notes:open-file',
  moveNote: 'notes:move',
  trashNote: 'notes:trash',
  watchNotes: 'notes:watch',
  isObsidianVault: 'notes:is-obsidian-vault',
  openInObsidian: 'notes:open-in-obsidian',
  openWebPage: 'notes:open-web-page',
  noteChanged: 'notes:changed',
  notesListChanged: 'notes:list-changed',
  appCommand: 'app:command',
  arrangeWindows: 'dm:arrange-windows',
  dmModel: 'model:dm',
  playerModel: 'model:player',
  playerModelDrawn: 'model:player-drawn',
  loadAhead: 'map:load-ahead',
  theme: 'app:theme',
  status: 'app:status',
  mapImage: 'map:image',
  tokenImage: 'token:image',
  conditionIcon: 'condition:icon',
  markerTexture: 'marker:texture',
  handoutImage: 'handout:image',
  ready: 'app:ready',
  unsaved: 'dm:unsaved',
  askToLeave: 'app:ask-to-leave',
  mapDrawn: 'app:map-drawn',
} as const
