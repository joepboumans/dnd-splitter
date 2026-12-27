import { expect, test, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, cutOff, inside, right, themeColour } from './boxes'
import { editItem, itemWindow, newItem, openItem, openRow, openTransfer, openVault, setItemWindowWidth, vaultSection, vaultRow, vaultWindow, type NewItemName, type VaultSectionName } from './dmPanels'
import { resizeDm, withApp } from './electronApp'

// What the Library keeps is made and edited in an Item window opened from the Vault (#398).

const shots = process.env.E2E_SHOTS
const shot = (at: Locator | Page, name: string) => (shots ? at.screenshot({ path: `${shots}/${name}.png` }) : Promise.resolve())

/** The fields and buttons of a form that a DM could not use: too narrow to read, past the edge of its window, or over another one. */
const unusable = (form: Locator) =>
  form.evaluate((form) => {
    const body = form.closest('.item-window-body')!.getBoundingClientRect()
    const name = (e: Element) => e.getAttribute('aria-label') ?? e.textContent
    const all = [...form.querySelectorAll('input, select, textarea, button')].filter((e) => e.checkVisibility()).map((e) => ({ e, r: e.getBoundingClientRect() }))
    const bad = all.flatMap(({ e, r }) => {
      const text = e.matches('textarea, input:not([inputmode=numeric], [type=color], [type=number])')
      // A select is as wide as its longest choice, or as the room there is.
      if (r.width < (text ? 90 : e.matches('select') ? 60 : 0)) return [`${name(e)} is ${Math.round(r.width)} px wide`]
      if (r.width < 18 || r.height < 18) return [`${name(e)} is ${Math.round(r.width)}x${Math.round(r.height)}`]
      if (r.left < body.left || r.right > body.right) return [`${name(e)} is past the edge`]
      return []
    })
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) if (!a.e.contains(b.e) && a.r.left < b.r.right - 0.5 && b.r.left < a.r.right - 0.5 && a.r.top < b.r.bottom - 0.5 && b.r.top < a.r.bottom - 0.5) bad.push(`${name(a.e)} is over ${name(b.e)}`)
    return bad
  })

const EDITORS: { make: NewItemName; section: VaultSectionName; called: string; fill: (form: Locator) => Promise<void> }[] = [
  {
    make: 'New Stat Block',
    section: 'Stat Blocks',
    called: 'Bugbear Chief',
    fill: async (form) => {
      await form.getByLabel('Name', { exact: true }).fill('Bugbear Chief')
      await form.getByLabel('AC', { exact: true }).fill('17')
      await form.getByLabel('HP', { exact: true }).fill('65')
      await form.getByLabel('Speed').fill('30 ft.')
      await form.getByRole('button', { name: 'Add', exact: true }).first().click()
      await form.getByLabel('Traits 1 name').fill('Brute')
      await form.getByLabel('Traits 1 text').fill('A melee weapon deals one extra die of its damage when the bugbear hits with it.')
    },
  },
  {
    make: 'New Spell',
    section: 'Spells',
    called: 'Searing Fan',
    fill: async (form) => {
      await form.getByLabel('Name', { exact: true }).fill('Searing Fan')
      await form.getByLabel('Shape').selectOption('line')
      await form.getByLabel('Size in feet').fill('60')
      await form.getByLabel('Width in feet').fill('5')
      await form.getByLabel('Damage type').selectOption('fire')
      await form.getByRole('button', { name: 'Built-in' }).click()
    },
  },
  {
    make: 'New Lair Actions',
    section: 'Lair Actions',
    called: 'Haunted Crypt',
    fill: async (form) => {
      await form.getByLabel('Name', { exact: true }).fill('Haunted Crypt')
      await form.getByLabel('Action 1 name').fill('Grasping Hands')
      await form.getByLabel('Action 1 text').fill('Skeletal hands burst from the floor.')
      await form.getByRole('button', { name: 'Add action' }).click()
      await form.getByLabel('Action 2 name').fill('Wailing Wind')
    },
  },
  {
    make: 'New Custom Condition',
    section: 'Conditions',
    called: 'Hunter’s Mark',
    fill: async (form) => {
      await form.getByLabel('Name', { exact: true }).fill('Hunter’s Mark')
      await form.getByLabel('Description').fill('1d6 extra damage from the ranger')
    },
  },
  {
    make: 'New Feature Template',
    section: 'Feature Templates',
    called: 'Rending Claws',
    fill: async (form) => {
      await form.getByLabel('Template name').fill('Rending Claws')
      await form.getByLabel('Template section').selectOption('actions')
      await form.getByLabel('Template text').fill('Melee Weapon Attack: {atk:str} to hit, reach 5 ft., one target. Hit: {dmg:1d8+str} slashing damage.')
    },
  },
]

for (const { make, section, called, fill } of EDITORS) {
  test(`${make} opens its editor in an Item window, usable at 280 px and roomy at 440 px; saved, its card and its row show (#398)`, { tag: make === 'New Stat Block' ? '@core' : [] }, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1700, 1000)
      const win = await newItem(dm, make)
      const form = win.getByRole('form', { name: make, exact: true })
      await fill(form)
      await expect(win.locator('.item-window-title')).toHaveText(`${make} •`)
      // The Vault stays the list it was, with nothing of the editor in it.
      await expect(vaultWindow(dm).getByRole('form')).toHaveCount(0)

      const save = form.getByRole('button', { name: 'Save', exact: true })
      const labels = form.locator('.field:visible > span:first-child')
      for (const width of [280, 440]) {
        await setItemWindowWidth(dm, win, width)
        expect(await unusable(form), `${width} px`).toEqual([])
        expect(await cutOff(win.locator('.item-window-body')), `${width} px`).toEqual([])
        // Save is in reach by scrolling only down.
        await save.scrollIntoViewIfNeeded()
        expect(inside(await box(save), await box(win))).toBe(true)
        // A label stands above its field where that needs the width, and beside it where there is room.
        const [label, field] = [await box(labels.first()), await box(form.getByRole('textbox').first())]
        if (width === 280) expect(field.y).toBeGreaterThanOrEqual(label.y + label.height - 1)
        else expect(field.x).toBeGreaterThanOrEqual(right(label))
        expect(field.width).toBeGreaterThan(width === 280 ? 200 : 260)
        await shot(win, `editor-${make.replaceAll(' ', '-')}-${width}`)
        await form.getByRole('textbox').first().scrollIntoViewIfNeeded()
        await shot(win, `editor-${make.replaceAll(' ', '-')}-${width}-top`)
      }

      await save.click()
      const card = itemWindow(dm, called)
      await expect(card.getByRole('button', { name: /^Edit / })).toBeVisible()
      await expect(card.getByRole('form')).toHaveCount(0)
      await expect(win).toHaveCount(0)
      // The same window: it is where the editor was.
      expect((await box(card)).width).toBe(440)
      await setItemWindowWidth(dm, card, 280)
      expect(await cutOff(card.locator('.item-window-body'))).toEqual([])
      await shot(card, `card-${make.replaceAll(' ', '-')}-280`)
      await openVault(dm, section)
      await expect(vaultRow(dm, called)).toBeVisible()
      await vaultRow(dm, called).scrollIntoViewIfNeeded()
      await shot(dm, `saved-${make.replaceAll(' ', '-')}`)

      // Edited, in the same place, with what was saved in it.
      await openRow(dm, called).click()
      await editItem(dm, section, called)
      await expect(card.getByRole('form').getByRole('button', { name: 'Save', exact: true })).toBeVisible()
      await card.getByRole('button', { name: 'Cancel' }).click()
      await expect(card.getByRole('form')).toHaveCount(0)
    }))
}

const SECTIONS: VaultSectionName[] = ['All', 'Notes', 'Stat Blocks', 'Spells', 'Lair Actions', 'Conditions', 'Feature Templates', 'Marker Textures', 'Import and export']

test('the supporting items stand behind a line after the main sections; every section fits a Vault of 280 px and of 440, and makes and reads again what it lists (#398)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 1000)
    const vault = await openVault(dm)
    const buttons = vault.getByRole('group', { name: 'Sections' }).getByRole('button')
    expect(await buttons.evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).toEqual(SECTIONS)
    const make: Partial<Record<VaultSectionName, string>> = { 'Stat Blocks': 'New Stat Block', Spells: 'New Spell', 'Lair Actions': 'New Lair Actions', Conditions: 'New Custom Condition', 'Feature Templates': 'New Feature Template' }
    for (const width of [440, 280]) {
      await setItemWindowWidth(dm, vault, width)
      const at = await Promise.all((await buttons.all()).map(box))
      const gaps = at.slice(1).map((b, i) => b.x - right(at[i]))
      for (const b of at) expect([b.y, b.height, Math.round(b.width - at[0].width)]).toEqual([at[0].y, at[0].height, 0])
      expect(at[0].width).toBeGreaterThanOrEqual(24)
      // The room for the line is only before the first supporting one.
      gaps.forEach((gap, i) => (i === 5 ? expect(gap).toBeGreaterThan(9) : expect(gap).toBeLessThan(4)))
      const line = await buttons.nth(6).evaluate((b) => (({ content, width, backgroundColor }) => ({ content, width, backgroundColor }))(getComputedStyle(b, '::before')))
      expect(line).toEqual({ content: '""', width: '1px', backgroundColor: await themeColour(dm, 'line') })
      for (const name of SECTIONS) {
        await openVault(dm, name)
        await expect(vaultSection(dm, name)).toHaveCSS('background-color', await themeColour(dm, 'accent'))
        expect(await cutOffRows(vault), `${name}, ${width} px`).toEqual([])
        const plus = vault.getByRole('button', { name: /^New / }).filter({ visible: true })
        const says = make[name]
        if (says) {
          await expect(plus).toHaveAttribute('aria-label', says)
          const [search, add, reload] = [await box(vault.getByRole('searchbox')), await box(plus), await box(vault.getByRole('button', { name: 'Reload Library' }).filter({ visible: true }))]
          expect(search.width).toBeGreaterThan(150)
          expect([right(search) <= add.x, right(add) <= reload.x, right(reload) <= right(await box(vault))]).toEqual([true, true, true])
          expect([add.width, add.height]).toEqual([reload.width, reload.height])
        } else if (name !== 'Notes') await expect(plus).toHaveCount(0)
        await shot(vault, `section-${name.replaceAll(' ', '-')}-${width}`)
      }
    }
  }))

/** What a section of the Vault cuts off without an ellipsis, or lets stick out. */
const cutOffRows = (vault: Locator) =>
  vault.locator('.vault-rows').evaluate((rows) => {
    const edge = rows.getBoundingClientRect()
    return [...rows.querySelectorAll('*')].filter((e) => e.checkVisibility()).flatMap((e) => {
      const { textOverflow, display } = getComputedStyle(e)
      const r = e.getBoundingClientRect()
      const wide = e.clientWidth > 0 && display !== 'inline' && textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 1
      return wide || (r.right > edge.right + 1 && !e.closest('.name, .about')) ? [`<${e.tagName} ${e.getAttribute('class')}> ${e.textContent!.slice(0, 30)}`] : []
    })
  })

test('Import and export: the Library folder over the formats, each with its buttons in line, at 280 and 440 px (#398)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 1000)
    const vault = await openVault(dm)
    const transfer = await openTransfer(dm)
    const folder = transfer.getByText('Library folder: library')
    expect(await folder.getAttribute('title')).toMatch(/library$/)
    for (const width of [440, 280]) {
      await setItemWindowWidth(dm, vault, width)
      expect(await cutOff(transfer)).toEqual([])
      const [text, choose, from] = [await box(folder), await box(transfer.getByRole('button', { name: 'Choose Library folder' })), await box(transfer.getByRole('button', { name: 'From Open5e…' }))]
      expect(right(text)).toBeLessThanOrEqual(choose.x)
      expect(from.y).toBeGreaterThanOrEqual(bottom(choose))
      const around = await box(vault)
      const buttons = await Promise.all((await transfer.getByRole('button').all()).map(box))
      buttons.forEach((b, i) => {
        expect(inside(b, around)).toBe(true)
        for (const other of buttons.slice(i + 1)) expect(apart(b, other)).toBe(true)
      })
    }
  }))

test('the card of a Condition and of a Marker Texture fit 280 and 440 px, with their icon or preview drawn (#398)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 1000)
    for (const [section, name, picture] of [['Conditions', 'Prone', '.condition-icon-preview'], ['Marker Textures', 'Fire', 'canvas']] as const) {
      const card = await openItem(dm, section, name)
      for (const width of [440, 280]) {
        await setItemWindowWidth(dm, card, width)
        expect(await cutOff(card.locator('.item-window-body')), `${name}, ${width} px`).toEqual([])
        const drawn = await box(card.locator(picture).first())
        expect(drawn.width).toBeGreaterThanOrEqual(18)
        expect(inside(drawn, await box(card))).toBe(true)
        await shot(card, `card-${name}-${width}`)
      }
      // Built in, so there is nothing to edit or delete.
      await expect(card.getByRole('button', { name: /^(Edit|Delete) / })).toHaveCount(0)
    }
  }))
