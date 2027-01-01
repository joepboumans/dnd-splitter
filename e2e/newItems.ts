import type { Locator, Page } from '@playwright/test'
import type { SpellFields } from '../src/core/spellDraft'
import type { NewItemName, VaultSectionName } from './dmPanels'

// New items for the Library: what the DM fills in for one of each kind (#398), for the specs of their editors and for the pictures of them,
// and Spells saved without an editor.

export const EDITORS: { make: NewItemName; section: VaultSectionName; called: string; fill: (form: Locator) => Promise<void> }[] = [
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

/** Saves Spells in the Library; the DM View shows them once it reads the Library again. */
export const addSpells = (dm: Page, spells: readonly SpellFields[]): Promise<void> =>
  dm.evaluate(async (spells) => {
    for (const spell of spells) {
      const r = await window.dndSplitter.library({ type: 'createSpell', spell })
      if (!r.ok) throw new Error(r.error)
    }
  }, spells)
