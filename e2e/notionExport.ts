import type { ElectronApplication, Page } from '@playwright/test'

/** What main's file dialog answers from now on: the picked file, or null for Cancel. */
export const pickFile = (app: ElectronApplication, path: string | null) =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: !path, filePaths: path ? [path] : [] })) as typeof dialog.showOpenDialog
  }, path)

/** The Theme's colour `name` (such as `--panel`), as `getComputedStyle` writes it. */
export const themeColour = (page: Page, name: string) =>
  page.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.color = `var(${name})`
    const colour = getComputedStyle(probe).color
    probe.remove()
    return colour
  }, name)
