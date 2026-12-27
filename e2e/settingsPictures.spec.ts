import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { IPC, type AppStatus } from '../src/shared/api'
import { folderSetting, openAppearance, openFile, openSettingsPage } from './dmPanels'
import { mapFollowed, openNarrowCombatTracker, resizeDm, settled, withApp } from './electronApp'
import { drawArt, px, SIZES, slug, SQUARE } from './pictures'
import { dispatch } from './pixels'

/**
 * Not a test of behaviour: pictures of File and every page of Settings (#405), for the DM to judge by eye, at both sizes:
 *
 *   E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/settingsPictures.spec.ts
 *
 * They are in `<folder>/1280x800` and `<folder>/1920x1080`, named by the size of the window, frame included. The paths in
 * them are made up. Without `E2E_SHOTS` it is skipped.
 */
const shots = process.env.E2E_SHOTS

for (const size of SIZES) {
  const at = size.join('x')
  test(`Settings and File pictures at ${at}`, { tag: '@pictures' }, async () => {
    test.skip(!shots, 'needs E2E_SHOTS')
    const folder = join(shots!, at)
    mkdirSync(folder, { recursive: true })
    await withApp(async (app, dm) => {
      const save = async (name: string) => {
        await settled(dm)
        await dm.waitForTimeout(400)
        await dm.screenshot({ path: join(folder, `${name}.png`) })
      }
      const close = async () => {
        await dm.keyboard.press('Escape')
        await expect(dm.locator('.dock-popup')).toHaveCount(0)
      }
      await resizeDm(app, dm, size[0], size[1])
      const { map } = await drawArt(dm, 'light')
      await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Ruined hall' }), map)
      await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: SQUARE, offsetX: 0, offsetY: 0 } })
      await dispatch(dm, { type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: px(1, 1), to: px(7, 5) }] })
      await dispatch(dm, { type: 'addPc', name: 'Brannor' })
      await openNarrowCombatTracker(dm)
      await mapFollowed(dm)

      await openFile(dm)
      await save('file-not-saved-yet')
      const status = await dm.evaluate(
        () =>
          new Promise<AppStatus>((resolve) => {
            window.dndSplitter.onStatus(resolve)
            void window.dndSplitter.setAnimations(true)
          }),
      )
      const tell = (over: Partial<AppStatus>) =>
        app.evaluate(({ BrowserWindow }, [channel, status]) => {
          BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('dm.html'))!.webContents.send(channel, status)
        }, [IPC.status, { ...status, ...over }] as const)
      const filePath = 'D:\\Campaigns\\The Sunken Keep\\ruined-hall.dndsplit'
      await tell({ filePath })
      await expect(dm.getByText(filePath)).toBeVisible()
      await save('file')
      await tell({ filePath, lastError: 'Autosave failed: the disk is full' })
      await expect(dm.getByRole('alert')).toBeVisible()
      await save('file-save-failed')
      await close()
      await tell({ filePath })
      await dm.getByRole('alert').click()

      for (const page of ['Table View', 'Appearance'] as const) {
        const open = await openSettingsPage(dm, page)
        await save(`settings-${slug(page)}`)
        // What a small window scrolls to.
        if (await open.evaluate((e) => (e.scrollTo(0, e.scrollHeight), e.scrollTop > 0))) await save(`settings-${slug(page)}-scrolled`)
      }
      const appearance = await openAppearance(dm)
      await appearance.getByRole('button', { name: 'Customise' }).click()
      await expect(appearance.getByRole('button', { name: 'Delete Theme' })).toBeVisible()
      await save('settings-appearance-customised')
      await appearance.getByRole('radio', { name: 'Default', exact: true }).click({ force: true })

      await openSettingsPage(dm, 'Folders')
      const library = await dm.evaluate(() => window.dndSplitter.loadLibrary())
      if (!library.ok) throw new Error(library.error)
      await app.evaluate(({ ipcMain }, [channel, answer]) => {
        ipcMain.removeHandler(channel)
        ipcMain.handle(channel, () => answer)
      }, [IPC.chooseLibraryFolder, { ok: true, library: { ...library.library, folder: 'D:\\Campaigns\\Library' } }] as const)
      await folderSetting(dm, 'Library folder').getByRole('button', { name: 'Choose…' }).click()
      await expect(folderSetting(dm, 'Library folder')).toContainText('D:\\Campaigns\\Library')
      await save('settings-folders-no-notes')
      await dispatch(dm, { type: 'setNotesFolder', path: 'D:\\Campaigns\\The Sunken Keep\\Notes' })
      await expect(folderSetting(dm, 'Notes folder')).toContainText('Sunken Keep')
      await save('settings-folders')
      const updates = await openSettingsPage(dm, 'Updates')
      await save('settings-updates')
      await updates.getByRole('button', { name: 'Check now' }).click()
      await expect(updates.getByRole('status')).toContainText('development run')
      await save('settings-updates-checked')
      await openSettingsPage(dm, 'Guided tour')
      await save('settings-guided-tour')
    })
  })
}
