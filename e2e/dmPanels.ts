import { expect, type Locator, type Page } from '@playwright/test'

// Where things are on the DM View: the one file that names the Tool Rail, the right panel, the drawers and the Detail
// window, so a layout change moves them here and not in every spec (#377, #382). A spec about one of those panels itself
// may still name it.
//
// `open…` and `close…` do nothing when it is already so, and wait until it shows. `pick…` and `select…` click. The others
// return a Locator without touching anything.

// ---- Tools

export type ToolName = 'Select' | 'Table View' | 'Path' | 'Polygon' | 'Rectangle' | 'Edit corners' | 'Fog' | 'Ping' | 'Ruler'
export type MarkerToolName = 'Sphere' | 'Cone' | 'Line' | 'Cube'

/** The Tool Rail: the tools and, under them, the DM View's own buttons. */
export const toolRail = (dm: Page): Locator => dm.getByRole('navigation', { name: 'Tools' })

/** A tool's button; `aria-pressed` says whether it is in hand. */
export const toolButton = (dm: Page, name: ToolName): Locator => toolRail(dm).getByRole('button', { name, exact: true })

/** Takes a tool in hand by its button. */
export const pickTool = (dm: Page, name: ToolName): Promise<void> => toolButton(dm, name).click()

/** The Effect Markers button; its title starts with the active Effect Marker tool's name ("Cone · …"). */
export const effectMarkersButton = (dm: Page): Locator => toolRail(dm).getByRole('button', { name: 'Effect Markers', exact: true })

/** The menu the Effect Markers button opens. */
export const effectMarkersMenu = (dm: Page): Locator => dm.getByRole('menu', { name: 'Effect Markers' })

/** Picks Sphere, Cone, Line or Cube from the Effect Markers menu (ADR-0033). */
export async function pickEffectMarkerTool(dm: Page, name: MarkerToolName): Promise<void> {
  await effectMarkersButton(dm).click()
  await effectMarkersMenu(dm).getByRole('menuitemradio', { name, exact: true }).click()
}

/** The options of the tool in hand, which show while nothing it edits is selected. */
export const toolOptions = (dm: Page, tool: ToolName | MarkerToolName | 'Map Pieces' | 'Calibrate'): Locator => inRightPanel(dm, `${tool} options`)

// ---- What opens beside the Map

/** The buttons that open and close a part of the DM View; `aria-pressed` says whether it is open. */
export const panelButton = (dm: Page, name: 'Combat Tracker' | 'Library' | 'Notes' | 'Table View settings' | 'File' | 'Help'): Locator =>
  toolRail(dm).getByRole('button', { name, exact: true })

export const libraryDrawer = (dm: Page): Locator => dm.getByRole('complementary', { name: 'Library' })
export const openLibrary = (dm: Page): Promise<Locator> => opened(panelButton(dm, 'Library'), libraryDrawer(dm))
/** Closes the Library by its button. */
export const closeLibrary = (dm: Page): Promise<void> => closed(panelButton(dm, 'Library'), libraryDrawer(dm))

/** The Notes drawer, docked or floating. */
export const notesDrawer = (dm: Page): Locator => dm.getByRole('complementary', { name: 'Notes' })
export const openNotes = (dm: Page): Promise<Locator> => opened(panelButton(dm, 'Notes'), notesDrawer(dm))
/** Closes the Notes drawer by its button. */
export const closeNotes = (dm: Page): Promise<void> => closed(panelButton(dm, 'Notes'), notesDrawer(dm))

/** File: the Project file, Import Map and Appearance. */
export const fileDialog = (dm: Page): Locator => dm.getByRole('dialog', { name: 'File' })
export const openFile = (dm: Page): Promise<Locator> => opened(panelButton(dm, 'File'), fileDialog(dm))

export const tableViewSettingsDialog = (dm: Page): Locator => dm.getByRole('dialog', { name: 'Table View settings' })
/** Opens the Table View settings (unless they are open already) and returns them. */
export const tableViewSettings = (dm: Page): Promise<Locator> => opened(panelButton(dm, 'Table View settings'), tableViewSettingsDialog(dm))

export const helpDialog = (dm: Page): Locator => dm.getByRole('dialog', { name: 'Help', exact: true })
export const openHelp = (dm: Page): Promise<Locator> => opened(panelButton(dm, 'Help'), helpDialog(dm))

// ---- The Areas and Effect Markers lists, and a selected Area

/** The right panel. Only to say what it does not hold, or about the panel itself. */
export const rightPanel = (dm: Page): Locator => dm.locator('.sidebar')

const inRightPanel = (dm: Page, region: string): Locator => rightPanel(dm).getByRole('region', { name: region, exact: true })

export const areasList = (dm: Page): Locator => inRightPanel(dm, 'Areas')
export const effectMarkersList = (dm: Page): Locator => inRightPanel(dm, 'Effect Markers')

/**
 * The list of Areas, or of Effect Markers, once it shows. Call it again after something took the list's place (a
 * selected Area, a tool's options, a drawer) and went.
 */
export const openAreas = (dm: Page): Promise<Locator> => shown(areasList(dm))
export const openEffectMarkers = (dm: Page): Promise<Locator> => shown(effectMarkersList(dm))

/** The one selected Area: its name, Reveal, rename, Shapes. */
export const selectedArea = (dm: Page): Locator => inRightPanel(dm, 'Selected Area')
/** The selected Areas, when there are several. */
export const selectedAreas = (dm: Page): Locator => inRightPanel(dm, 'Selected Areas')

/** Selects an Area from the list, and returns where it shows. */
export async function selectArea(dm: Page, name: string): Promise<Locator> {
  await (await openAreas(dm)).getByText(name, { exact: true }).click()
  return shown(selectedArea(dm))
}

/** Selects the first Effect Marker called `label` in the list. Its options are in the Map box. */
export async function selectEffectMarker(dm: Page, label: string): Promise<void> {
  await (await openEffectMarkers(dm)).getByText(label, { exact: true }).first().click()
}

// ---- The Details of what is selected

/** The Details of the selected Token, PC or Lair (the Detail window); open while there is one. */
export const selectedDetails = (dm: Page): Locator => dm.getByRole('region', { name: 'Detail window' })

/** The box the Details are in, which has their width and scrolls. */
export const selectedDetailsBox = (dm: Page): Locator => dm.locator('.detail-window')

/** Makes the Details `width` px wide, open or not, as dragging their edge does. */
export const setDetailsWidth = (dm: Page, width: number): Promise<void> => dm.evaluate((width) => window.dndSplitter.setPanelWidth('detailWindow', width), width)

// ----

async function shown(place: Locator): Promise<Locator> {
  await expect(place).toBeVisible()
  return place
}

async function opened(button: Locator, place: Locator): Promise<Locator> {
  if (!(await place.isVisible())) await button.click()
  return shown(place)
}

async function closed(button: Locator, place: Locator): Promise<void> {
  if (await place.isVisible()) await button.click()
  await expect(place).toBeHidden()
}
