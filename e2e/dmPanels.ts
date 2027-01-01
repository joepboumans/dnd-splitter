import { expect, type Locator, type Page } from '@playwright/test'
import type { FoldingSection } from '../src/core/turnFolds'
import type { TurnBoxSection } from '../src/core/turnBox'
import type { SheetFold } from '../src/renderer/src/dm/useSheetFolds'
import type { ResizablePanel } from '../src/shared/panelWidths'
import { box, windowBox } from './boxes'

// Where things are on the DM View: the one file that names the Hotbar, the Dock and what opens under it, the Vault and the
// Combat column, so a layout change moves them here and not in every spec (#377, #382). A spec about one of those panels itself
// may still name it.
//
// `open…` does nothing when it is open already, and waits until it shows; after closing it another way, assert that it is
// hidden first. `close…` wants it open, and waits until it is gone. `pick…` and `select…` click, and `set…` sets a width as
// dragging the edge does. The others return a Locator without touching anything.

// ---- Tools

export type ToolName = 'Select' | 'Table View' | 'Path' | 'Polygon' | 'Rectangle' | 'Edit corners' | 'Fog' | 'Ping' | 'Ruler'
export type MarkerToolName = 'Sphere' | 'Cone' | 'Line' | 'Cube'

/** The Hotbar at the bottom centre: Undo and Redo, then the tools. */
export const hotbar = (dm: Page): Locator => dm.getByRole('navigation', { name: 'Hotbar' })

export const undoButton = (dm: Page): Locator => hotbar(dm).getByRole('button', { name: 'Undo', exact: true })
export const redoButton = (dm: Page): Locator => hotbar(dm).getByRole('button', { name: 'Redo', exact: true })

/** What sits right above the Hotbar, one thing at a time: a tool's options or the selected Effect Marker's Map box. */
export const aboveHotbar = (dm: Page): Locator => dm.locator('.above-hotbar')

/** A tool's button; `aria-pressed` says whether it is in hand. */
export const toolButton = (dm: Page, name: ToolName): Locator => hotbar(dm).getByRole('button', { name, exact: true })

/** Takes a tool in hand by its button. */
export const pickTool = (dm: Page, name: ToolName): Promise<void> => toolButton(dm, name).click()

/** The Effect Markers button; its title starts with the active Effect Marker tool's name ("Cone · …"). */
export const effectMarkersButton = (dm: Page): Locator => hotbar(dm).getByRole('button', { name: 'Effect Markers', exact: true })

/** The menu the Effect Markers button opens. */
export const effectMarkersMenu = (dm: Page): Locator => dm.getByRole('menu', { name: 'Effect Markers' })

/** Picks Sphere, Cone, Line or Cube from the Effect Markers menu (ADR-0033). */
export async function pickEffectMarkerTool(dm: Page, name: MarkerToolName): Promise<void> {
  await effectMarkersButton(dm).click()
  await effectMarkersMenu(dm).getByRole('menuitemradio', { name, exact: true }).click()
}

/** The options of the tool in hand; a selected Effect Marker's Map box can have their place. */
export const toolOptions = (dm: Page, tool: ToolName | MarkerToolName | 'Map Pieces' | 'Calibrate' | 'Place Area' | 'Place Token' | 'Pin on Map'): Locator => aboveHotbar(dm).getByRole('region', { name: `${tool} options`, exact: true })

// ---- The Send box

/** The box at the bottom right: the Unsent Changes, Revert, Send (or Show Table View, or Show and Send) and the Table Zoom. */
export const sendBox = (dm: Page): Locator => dm.getByRole('region', { name: 'Send box' })

/** What stands open above the Send box, in amber: that Send switches players to another Map, or that they are still off Table Scale. */
export const sendWarning = (dm: Page): Locator => dm.locator('.send-box-warning')

/** Points at the count of Unsent Changes, and returns the text that then says what they are, or why they can't be Sent. */
export async function readUnsent(dm: Page): Promise<Locator> {
  await sendBox(dm).locator('.send-box-count').hover()
  return shown(sendBox(dm).getByRole('tooltip'))
}

/** The Table Zoom in the Send box: a step out, the zoom now (a click goes back to Table Scale) and a step in. */
export const tableZoom = (dm: Page) => {
  const group = sendBox(dm).getByRole('group', { name: 'Table Zoom' })
  return { group, out: group.getByRole('button', { name: 'Zoom out' }), now: group.locator('.table-zoom-now'), in: group.getByRole('button', { name: 'Zoom in' }) }
}

// ---- The Dock, and what opens from it

/** The row of buttons at the top right. */
export const dock = (dm: Page): Locator => dm.getByRole('navigation', { name: 'Dock' })

/** The place under the Dock, whatever is open there, one thing at a time; no box while nothing is. */
export const underDock = (dm: Page): Locator => dm.locator('.under-dock')

/** The buttons that open and close a part of the DM View; `aria-pressed` says whether it is open. */
export const panelButton = (dm: Page, name: 'On this Map' | 'Combat Tracker' | 'Vault' | 'Settings' | 'File' | 'Help'): Locator =>
  dock(dm).getByRole('button', { name, exact: true })

/** The Vault: a window over the Map that lists what the DM keeps, moved by its header (#396). */
export const vaultWindow = (dm: Page): Locator => dm.getByRole('dialog', { name: 'Vault', exact: true })
/** Opens it whole, unfolded when it is folded to its title bar, at the section last used or at `section`. */
export async function openVault(dm: Page, section?: VaultSectionName): Promise<Locator> {
  const vault = await opened(panelButton(dm, 'Vault'), vaultWindow(dm))
  if ((await vaultFold(dm).getAttribute('aria-expanded')) !== 'true') await vaultFold(dm).click()
  if (section) {
    await vaultSection(dm, section).click()
    // Its rows replace the last section's a moment after its button answers: until then a row found is about to go.
    const kinds = expect(vault.getByRole('heading', { level: 3 }).filter({ visible: true, hasNotText: 'On Stat Blocks' }))
    await (section === 'All' ? kinds.not : kinds).toHaveCount(1)
  }
  return vault
}
/** The button in the Vault's title bar that folds it to that bar and unfolds it; `aria-expanded` says whether it is unfolded (#400). */
export const vaultFold = (dm: Page): Locator => vaultWindow(dm).getByRole('button', { name: /^(Fold|Unfold) the Vault$/ })
/** Closes the Vault by its button in the Dock, which first unfolds a folded one. */
export async function closeVault(dm: Page): Promise<void> {
  await openVault(dm)
  await closed(panelButton(dm, 'Vault'), vaultWindow(dm))
}
/** The Vault's sections, in the order of their buttons. */
export const VAULT_SECTIONS = ['All', 'Notes', 'Stat Blocks', 'Spells', 'Lair Actions', 'Conditions', 'Feature Templates', 'Marker Textures', 'Import and export'] as const
export type VaultSectionName = (typeof VAULT_SECTIONS)[number]
/** The button of a section of the Vault; `aria-pressed` says whether it shows. */
export const vaultSection = (dm: Page, name: VaultSectionName): Locator => vaultWindow(dm).getByRole('group', { name: 'Sections' }).getByRole('button', { name, exact: true })
/** An item's row in the Vault: a click opens the item, a drag of a Stat Block places a Token. */
export const vaultRow = (dm: Page, name: string): Locator => vaultWindow(dm).getByRole('listitem').filter({ has: dm.getByRole('button', { name: `Open ${name}`, exact: true }) })
/** The part of an item's row that opens it. */
export const openRow = (dm: Page, name: string): Locator => vaultRow(dm, name).getByRole('button', { name: `Open ${name}`, exact: true })
/** What the button beside the Vault's search makes, by the section it is there in (#398). */
const NEW_ITEMS = { 'New Stat Block': 'Stat Blocks', 'New Spell': 'Spells', 'New Lair Actions': 'Lair Actions', 'New Custom Condition': 'Conditions', 'New Feature Template': 'Feature Templates' } as const
export type NewItemName = keyof typeof NEW_ITEMS
/** The window over the Map that shows an item: a Note, one of the Library, or a new one by what its editor is called. */
export const itemWindow = (dm: Page, name: string): Locator => dm.getByRole('dialog', { name: `Item window ${name}`, exact: true })
/** Moves an Item window or the Vault left where the edge of the DM View would stop it before it is `width` px wide. */
export async function makeRoomFor(dm: Page, win: Locator, width: number): Promise<void> {
  const from = await box(win)
  const over = from.x + width + 12 - (await windowBox(dm)).width
  if (over > 0) {
    // Left of everything on the title bar: in a Note's, Back starts 12 px in (#408).
    await dm.mouse.move(from.x + 8, from.y + 14)
    await dm.mouse.down()
    await dm.mouse.move(from.x + 8 - over, from.y + 14, { steps: 4 })
    await dm.mouse.up()
    await expect.poll(async () => (await box(win)).x).toBeLessThan(from.x)
  }
}
/** Makes an Item window or the Vault `width` px wide by its corner, wherever it opened. */
export async function setItemWindowWidth(dm: Page, win: Locator, width: number): Promise<void> {
  await makeRoomFor(dm, win, width)
  const { x, y, width: now, height } = await box(win)
  await dm.mouse.move(x + now - 4, y + height - 4)
  await dm.mouse.down()
  await dm.mouse.move(x + width - 4, y + height - 4, { steps: 4 })
  await dm.mouse.up()
  await expect.poll(async () => Math.round((await box(win)).width)).toBe(width)
}
/** Opens an item from its row in the Vault, in the Reading window, and returns that. In a small DM View the Vault folds. */
export async function openItem(dm: Page, section: VaultSectionName, name: string): Promise<Locator> {
  await openVault(dm, section)
  await openRow(dm, name).click()
  return shown(itemWindow(dm, name))
}
/** Opens the editor for a new item from the Vault, and returns its window. */
export async function newItem(dm: Page, name: NewItemName): Promise<Locator> {
  await openVault(dm, NEW_ITEMS[name])
  await vaultWindow(dm).getByRole('button', { name, exact: true }).click()
  return shown(itemWindow(dm, name))
}
/** Opens an item and its editor, and returns its window. */
export async function editItem(dm: Page, section: VaultSectionName, name: string): Promise<Locator> {
  const card = await openItem(dm, section, name)
  await card.getByRole('button', { name: `Edit ${name}`, exact: true }).click()
  await shown(card.getByRole('form'))
  return card
}
/** Place on a Stat Block's or Spell's row. */
export const vaultPlace = (dm: Page, name: string): Locator => vaultWindow(dm).getByRole('button', { name: `Place ${name}`, exact: true })

/** The search over the section of the Vault that shows (#397); the Spells section's is the Spell search. */
export const vaultSearch = (dm: Page): Locator => vaultWindow(dm).getByRole('searchbox')
/** The button that opens the filters of the Vault's section, with how many are on. */
export const vaultFiltersButton = (dm: Page): Locator => vaultWindow(dm).getByRole('button', { name: /^Filters( \(\d\))?$/ })
/** The filters of the section, opened. */
export const vaultFilters = (dm: Page): Locator => vaultWindow(dm).getByRole('group', { name: /^(Stat Blocks|Spells) filters$/ })

/** Import and export in the Vault, with the Library folder. */
export const transferSection = (dm: Page): Locator => vaultWindow(dm).getByRole('region', { name: 'Import and export', exact: true })
/** Opens the Vault at Import and export. */
export const openTransfer = async (dm: Page): Promise<Locator> => (await openVault(dm, 'Import and export'), shown(transferSection(dm)))
/** Reads library.json again: the button in the Vault, which is open. */
export const reloadLibrary = (dm: Page): Promise<void> => vaultWindow(dm).getByRole('button', { name: 'Reload Library' }).filter({ visible: true }).click()

/** The Vault's Notes section: the Notes folder's tree and what goes with it (#399). */
export const notesSection = (dm: Page): Locator => vaultWindow(dm).getByRole('region', { name: 'Notes', exact: true })
/** Opens the Vault at Notes. */
export const openNotes = async (dm: Page): Promise<Locator> => (await openVault(dm, 'Notes'), shown(notesSection(dm)))
/** The Notes folder's tree. */
export const notesTree = (dm: Page): Locator => notesSection(dm).getByRole('list', { name: 'Notes folder' })
/** A Note, file or folder in the tree, by the name it shows: a click opens it. */
export const noteEntry = (dm: Page, name: string): Locator => notesTree(dm).getByRole('button', { name, exact: true })
/** Pin on Map on a Note's or image's row. */
export const pinOnMap = (dm: Page, name: string): Locator => notesTree(dm).getByRole('button', { name: `Pin ${name} on Map`, exact: true })
/** The Item window that shows a Note. */
export const noteWindow = (dm: Page, name: string): Locator => dm.getByRole('dialog', { name: `Item window ${name}`, exact: true })
/** Opens a Note from the tree in the Reading window, and returns that. The Vault stays open. */
export async function openNote(dm: Page, name: string): Promise<Locator> {
  await openNotes(dm)
  await noteEntry(dm, name).click()
  return shown(noteWindow(dm, name))
}

/** The File pop-up under the Dock: the Project file and Import Map. */
export const filePopup = (dm: Page): Locator => dm.getByRole('dialog', { name: 'File' })
export const openFile = (dm: Page): Promise<Locator> => opened(panelButton(dm, 'File'), filePopup(dm))

/** The Settings pop-up under the Dock, with one of its pages open. */
export const settingsPopup = (dm: Page): Locator => dm.getByRole('dialog', { name: 'Settings', exact: true })
export const openSettings = (dm: Page): Promise<Locator> => opened(panelButton(dm, 'Settings'), settingsPopup(dm))

export type SettingsPageName = 'Table View' | 'Appearance' | 'Folders' | 'Updates' | 'Guided tour'
/** The button in Settings that opens a page; `aria-pressed` says whether it is open. */
export const settingsPageButton = (dm: Page, name: SettingsPageName): Locator =>
  settingsPopup(dm).getByRole('navigation', { name: 'Settings pages' }).getByRole('button', { name, exact: true })
/** A page with its controls. */
export const settingsPage = (dm: Page, name: SettingsPageName): Locator => settingsPopup(dm).getByRole('region', { name, exact: true })
/** Opens Settings on a page, whichever page it was left on. */
export async function openSettingsPage(dm: Page, name: SettingsPageName): Promise<Locator> {
  await openSettings(dm)
  return opened(settingsPageButton(dm, name), settingsPage(dm, name))
}
export const openTableViewSettings = (dm: Page): Promise<Locator> => openSettingsPage(dm, 'Table View')
export const openAppearance = (dm: Page): Promise<Locator> => openSettingsPage(dm, 'Appearance')
/** The Library's part of the Folders page, or the Notes': its path, Choose… and Open folder. */
export const folderSetting = (dm: Page, name: 'Library folder' | 'Notes folder'): Locator => settingsPage(dm, 'Folders').getByRole('group', { name, exact: true })

export const helpDialog = (dm: Page): Locator => dm.getByRole('dialog', { name: 'Help', exact: true })
export const openHelp = (dm: Page): Promise<Locator> => opened(panelButton(dm, 'Help'), helpDialog(dm))

// ---- The Areas and Effect Markers lists, and a selected Area

/** "On this Map", with both lists. */
export const onThisMap = (dm: Page): Locator => dm.getByRole('region', { name: 'On this Map', exact: true })
/** Opens it from the Dock; over a selected Area too, whose details come back when it closes. */
export const openOnThisMap = (dm: Page): Promise<Locator> => opened(panelButton(dm, 'On this Map'), onThisMap(dm))
/** Closes it by its button. */
export const closeOnThisMap = (dm: Page): Promise<void> => closed(panelButton(dm, 'On this Map'), onThisMap(dm))
/** The left edge of "On this Map" or a selected Area's details, which the DM drags. */
export const onThisMapResizer = (dm: Page): Locator => dm.getByRole('separator', { name: 'Resize what is under the Dock' })

export const areasList = (dm: Page): Locator => onThisMap(dm).getByRole('region', { name: 'Areas', exact: true })
export const effectMarkersList = (dm: Page): Locator => onThisMap(dm).getByRole('region', { name: 'Effect Markers', exact: true })

/** The list of Areas, or of Effect Markers. It covers the top right of the Map: `closeOnThisMap` before using the Map there. */
export const openAreas = async (dm: Page): Promise<Locator> => (await openOnThisMap(dm), shown(areasList(dm)))
export const openEffectMarkers = async (dm: Page): Promise<Locator> => (await openOnThisMap(dm), shown(effectMarkersList(dm)))

/** The one selected Area: its name, Reveal, rename, Shapes. */
export const selectedArea = (dm: Page): Locator => underDock(dm).getByRole('region', { name: 'Selected Area', exact: true })
/** The selected Areas, when there are several. */
export const selectedAreas = (dm: Page): Locator => underDock(dm).getByRole('region', { name: 'Selected Areas', exact: true })

/** Selects an Area from the list, and returns where it shows. The list comes back once nothing is selected. */
export async function selectArea(dm: Page, name: string): Promise<Locator> {
  await (await openAreas(dm)).getByText(name, { exact: true }).click()
  return shown(selectedArea(dm))
}

/** Selects the one Effect Marker with `label` in its row of the list; fails when there are more. Its options are in the Map box. The list closes again, off the Map. */
export async function selectEffectMarker(dm: Page, label: string): Promise<void> {
  await (await openEffectMarkers(dm)).getByText(label).click()
  await closeOnThisMap(dm)
}

/** Selects the first Effect Marker with `label` in its row, where the label can be there more than once. */
export async function selectFirstEffectMarker(dm: Page, label: string): Promise<void> {
  await (await openEffectMarkers(dm)).getByText(label).first().click()
  await closeOnThisMap(dm)
}

// ---- The Combat column

/** The panel on the left: the Combat Tracker, or during Combat the Turn bar when that is closed, and under it the Turn box or the Details. */
export const combatColumn = (dm: Page): Locator => dm.getByRole('region', { name: 'Combat column', exact: true })
/** The card in it that has the panel's look. */
export const combatColumnCard = (dm: Page): Locator => dm.locator('.combat-column-card')
/** Its right edge, which the DM drags. */
export const combatColumnResizer = (dm: Page): Locator => dm.getByRole('separator', { name: 'Resize the Combat column' })

/** The Turn box: there during Combat with the Combat Tracker open, while the turn's tab is open or nothing with Details is selected. */
export const turnBox = (dm: Page): Locator => dm.getByRole('region', { name: 'Turn box', exact: true })
/** A section of it. Traits, Legendary and Lair fold to their bar (#390). */
export const turnSection = (dm: Page, name: TurnBoxSection['title']): Locator => turnBox(dm).getByRole('region', { name, exact: true })
/** The button on the bar of a section that folds: its name, how many lines it has, and `aria-expanded`. */
export const turnSectionBar = (dm: Page, name: FoldingSection): Locator => turnSection(dm, name).locator('h4 button[aria-expanded]')
/** Opens a section that is folded, and returns it. */
export async function openTurnSection(dm: Page, name: FoldingSection): Promise<Locator> {
  const bar = turnSectionBar(dm, name)
  await expect(bar).toBeVisible()
  if ((await bar.getAttribute('aria-expanded')) !== 'true') await bar.click()
  await expect(bar).toHaveAttribute('aria-expanded', 'true')
  return turnSection(dm, name)
}

/** The small bar that is left during Combat with the Combat Tracker closed: whose turn it is, Previous and Next turn. */
export const turnBar = (dm: Page): Locator => dm.getByRole('region', { name: 'Turn bar', exact: true })

/** The Details of the selected Token, PC or Lair; open while there is one, unless the turn's tab is. */
export const selectedDetails = (dm: Page): Locator => dm.getByRole('region', { name: 'Details', exact: true })

/** The tabs under the Combat Tracker: there during Combat while something with Details is selected (#391). */
export const combatTabs = (dm: Page): Locator => dm.getByRole('tablist', { name: 'Turn and Details', exact: true })
/** The active Combatant's, which shows the Turn box. */
export const turnTab = (dm: Page): Locator => combatTabs(dm).getByRole('tab').first()
/** What is selected, which shows its Details. */
export const detailsTab = (dm: Page): Locator => combatTabs(dm).getByRole('tab').last()
/** The ✕ that deselects: on the Details' tab, or in their own title without tabs. */
export const clearSelection = (dm: Page): Locator => combatColumn(dm).getByRole('button', { name: 'Clear selection' })

/** The bar in the Details that folds the name, colour, hide, delete and move during Combat; not there outside it. */
export const detailsFold = (dm: Page): Locator => selectedDetails(dm).locator('.details-fold')
/** Opens it when it is folded. */
export async function unfoldDetails(dm: Page): Promise<void> {
  if ((await detailsFold(dm).getAttribute('aria-expanded')) !== 'true') await detailsFold(dm).click()
  await expect(detailsFold(dm)).toHaveAttribute('aria-expanded', 'true')
}

/** The box the Details are in, which has their width and scrolls. */
export const selectedDetailsBox = (dm: Page): Locator => dm.locator('.details')

/** A section of the Character Sheet in a PC's Details, which folds to a bar (#393). */
export type SheetSectionName = Exclude<SheetFold, 'Can prepare'>
export const sheetSection = (dm: Page, name: SheetSectionName): Locator => selectedDetails(dm).getByRole('article').getByRole('region', { name, exact: true })
/** The button on its bar: its name, how many there are in it, and `aria-expanded`. */
export const sheetSectionBar = (dm: Page, name: SheetSectionName): Locator => sheetSection(dm, name).locator('h4 button[aria-expanded]')
/** Opens a section that is folded, and returns it. */
export async function openSheetSection(dm: Page, name: SheetSectionName): Promise<Locator> {
  await opened(sheetSectionBar(dm, name), sheetSection(dm, name).locator(':scope > :not(h4)'))
  return sheetSection(dm, name)
}

/** Makes the Details `width` px wide, open or not, as dragging the Combat column's edge does. */
export const setDetailsWidth = (dm: Page, width: number): Promise<void> => setWidth(dm, 'combatColumn', width)

/** Makes "On this Map" and a selected Area's details `width` px wide, open or not, as dragging their edge does. */
export const setOnThisMapWidth = (dm: Page, width: number): Promise<void> => setWidth(dm, 'rightPanel', width)

// ----

const setWidth = (dm: Page, panel: ResizablePanel, width: number): Promise<void> =>
  dm.evaluate(([panel, width]) => window.dndSplitter.setPanelWidth(panel, width), [panel, width] as const)

async function shown(place: Locator): Promise<Locator> {
  await expect(place).toBeVisible()
  return place
}

async function opened(button: Locator, place: Locator): Promise<Locator> {
  if (!(await place.isVisible())) await button.click()
  return shown(place)
}

async function closed(button: Locator, place: Locator): Promise<void> {
  await shown(place)
  await button.click()
  await expect(place).toBeHidden()
}
