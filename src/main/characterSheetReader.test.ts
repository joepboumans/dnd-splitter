import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { characterSheetPdf } from './characterSheetFixtures'
import { CharacterSheetError, readCharacterSheet } from './characterSheetReader'

describe('readCharacterSheet: the header', () => {
  it('reads the stats at the top of the sheet, and its version', async () => {
    const { data, sheetVersion, unreadFields } = await readCharacterSheet(await characterSheetPdf())
    expect(data.header).toEqual({
      name: 'Brannor Vale',
      classAndLevels: 'Cleric (Light Domain) 6',
      level: 6,
      race: 'Tiefling',
      ac: 18,
      hpMax: 45,
      speed: '30 ft',
      initiative: -1,
      proficiencyBonus: 3,
      passivePerception: 17,
    })
    expect(sheetVersion).toBe('13.2.3+241220')
    expect(unreadFields).toEqual([])
  })

  it('names a test version in full', async () => {
    const info = { Title: 'x', SheetVersion: '24.0.1', SheetVersionType: 'beta2', SheetVersionBuild: '250101' }
    expect((await readCharacterSheet(await characterSheetPdf({ info }))).sheetVersion).toBe('24.0.1-beta2+250101')
  })

  it('leaves a blank field empty without calling it unread', async () => {
    const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf({ fields: { Race: '', AC: ' ' } }))
    expect(data.header).toMatchObject({ race: null, ac: null })
    expect(unreadFields).toEqual([])
  })

  it('reads the rest of a sheet with missing or odd fields, and lists those', async () => {
    const bytes = await characterSheetPdf({ omit: ['Passive Perception', 'Speed'], fields: { AC: 'ask me' } })
    const { data, unreadFields } = await readCharacterSheet(bytes)
    expect(data.header).toMatchObject({ name: 'Brannor Vale', hpMax: 45, ac: null, speed: null, passivePerception: null })
    expect(unreadFields.sort()).toEqual(['AC', 'Passive Perception', 'Speed'])
  })
})

describe('readCharacterSheet: files that are no sheet', () => {
  const failure = (bytes: Uint8Array) => readCharacterSheet(bytes).then(() => null, (error: unknown) => error)

  it.each([
    ['empty', new Uint8Array()],
    ['no PDF', new TextEncoder().encode('just some text')],
    ['a PDF header and garbage', new TextEncoder().encode('%PDF-1.7\n1 0 obj << /Broken')],
  ])('says it cannot read a file that is %s', async (_, bytes) => {
    const error = await failure(bytes)
    expect(error).toBeInstanceOf(CharacterSheetError)
    expect(error).toMatchObject({ reason: 'unreadable-pdf' })
  })

  it('says a sheet cut off halfway cannot be read', async () => {
    const bytes = await characterSheetPdf()
    expect(await failure(bytes.slice(0, bytes.length / 2))).toMatchObject({ name: 'CharacterSheetError' })
  })

  it('says a PDF without form fields is no MPMB sheet', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage()
    expect(await failure(await pdf.save())).toMatchObject({ reason: 'not-an-mpmb-sheet' })
  })

  it('says a sheet printed to PDF lost its fields', async () => {
    expect(await failure(await characterSheetPdf({ omit: [/./] }))).toMatchObject({ reason: 'not-an-mpmb-sheet', message: expect.stringContaining('printed') })
  })

  it('says another form is no MPMB sheet, even with a field or two of the same name', async () => {
    const bytes = await characterSheetPdf({ omit: [/./], fields: { AC: '15', Race: 'Elf', CharacterName: 'Someone' }, info: null })
    expect(await failure(bytes)).toMatchObject({ reason: 'not-an-mpmb-sheet' })
  })

  it('still reads a sheet that lost its document info', async () => {
    const { data, sheetVersion } = await readCharacterSheet(await characterSheetPdf({ info: null }))
    expect(data.header.name).toBe('Brannor Vale')
    expect(sheetVersion).toBeNull()
  })
})

describe('readCharacterSheet: abilities and skills', () => {
  it('reads the abilities with their saves', async () => {
    const { data } = await readCharacterSheet(await characterSheetPdf())
    expect(data.abilities).toEqual([
      { ability: 'Str', score: 14, modifier: 2, save: 2, saveProficient: false },
      { ability: 'Dex', score: 8, modifier: -1, save: -1, saveProficient: false },
      { ability: 'Con', score: 14, modifier: 2, save: 2, saveProficient: false },
      { ability: 'Int', score: 10, modifier: 0, save: 0, saveProficient: false },
      { ability: 'Wis', score: 18, modifier: 4, save: 7, saveProficient: true },
      { ability: 'Cha', score: 12, modifier: 1, save: 4, saveProficient: true },
    ])
  })

  it('reads the skills of a sheet sorted by name', async () => {
    const { skills } = (await readCharacterSheet(await characterSheetPdf())).data
    expect(skills).toHaveLength(18)
    expect(skills.slice(0, 7)).toEqual([
      { name: 'Acrobatics', ability: 'Dex', modifier: -1, proficient: false, expertise: false },
      { name: 'Animal Handling', ability: 'Wis', modifier: 4, proficient: false, expertise: false },
      { name: 'Arcana', ability: 'Int', modifier: 0, proficient: false, expertise: false },
      { name: 'Athletics', ability: 'Str', modifier: 2, proficient: false, expertise: false },
      { name: 'Deception', ability: 'Cha', modifier: 1, proficient: false, expertise: false },
      { name: 'History', ability: 'Int', modifier: 6, proficient: true, expertise: true },
      { name: 'Insight', ability: 'Wis', modifier: 7, proficient: true, expertise: false },
    ])
  })

  // On a sheet sorted by ability the first line is Athletics, but its field is still named after Acrobatics.
  const byAbility =
    'Athletics (Str)\r\rAcrobatics (Dex)\r\rSleight of Hand (Dex)\r\rStealth (Dex)\r\rArcana (Int)\r\rHistory (Int)\r\r' +
    'Investigation (Int)\r\rNature (Int)\r\rReligion (Int)\r\rAnimal Handling (Wis)\r\rInsight (Wis)\r\rMedicine (Wis)\r\r' +
    'Perception (Wis)\r\rSurvival (Wis)\r\rDeception (Cha)\r\rIntimidation (Cha)\r\rPerformance (Cha)\r\rPersuasion (Cha)'
  const shifted = { Acr: '9', 'Acr Prof': true, Ani: '-1', Perf: '7', 'Perf Prof': true }

  it.each([
    ['its list of names', { fields: { ...shifted, 'Text.SkillsNames': byAbility } }],
    ['its tooltip, when the list is empty', { fields: { ...shifted, 'Text.SkillsNames': '' }, tooltips: { 'Text.SkillsNames': 'abilities' } }],
  ])('reads the skills of a sheet sorted by ability from %s', async (_, options) => {
    const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf(options))
    expect(data.skills.slice(0, 3)).toEqual([
      { name: 'Athletics', ability: 'Str', modifier: 9, proficient: true, expertise: false },
      { name: 'Acrobatics', ability: 'Dex', modifier: -1, proficient: false, expertise: false },
      { name: 'Sleight of Hand', ability: 'Dex', modifier: 0, proficient: false, expertise: false },
    ])
    expect(data.skills[12]).toEqual({ name: 'Perception', ability: 'Wis', modifier: 7, proficient: true, expertise: false })
    expect(data.skills[17].name).toBe('Persuasion')
    expect(unreadFields).toEqual([])
  })

  it('takes the order for by name when the sheet does not tell, and says so', async () => {
    const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf({ omit: ['Text.SkillsNames'] }))
    expect(data.skills[0].name).toBe('Acrobatics')
    expect(unreadFields).toEqual(['Text.SkillsNames'])
  })

  it('lists the fields missing from one ability and one skill', async () => {
    const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf({ omit: ['Wis ST Prof', 'Ste'] }))
    expect(data.abilities[4]).toEqual({ ability: 'Wis', score: 18, modifier: 4, save: 7, saveProficient: false })
    expect(data.skills[16]).toMatchObject({ name: 'Stealth', modifier: null })
    expect(unreadFields.sort()).toEqual(['Ste', 'Wis ST Prof'])
  })
})

describe('readCharacterSheet: attacks and features', () => {
  it('reads the attacks, leaving out empty rows', async () => {
    const { data } = await readCharacterSheet(await characterSheetPdf())
    expect(data.attacks).toEqual([
      { name: 'Mace', toHit: '+5', damage: '1d6+2', damageType: 'Bludgeoning', range: 'Melee', description: null },
      { name: 'Sacred Flame', toHit: 'DC 15', damage: '2d8', damageType: 'Radiant', range: '60 ft', description: 'Dex save, success - no damage' },
    ])
  })

  it('reads the class features as one text with its line breaks', async () => {
    const { data } = await readCharacterSheet(await characterSheetPdf())
    expect(data.classFeatures).toBe('Cleric (Light Domain), level 6:\n\n\u25C6 Channel Divinity (Cleric 2, PHB 58)\n   Turn Undead or Radiance of the Dawn')
  })

  it('reads feats, and limited-use features with their uses', async () => {
    const { data } = await readCharacterSheet(await characterSheetPdf())
    expect(data.feats).toEqual([{ name: 'War Caster', note: 'PHB 170', description: 'Advantage on Constitution saves to keep Concentration.' }])
    expect(data.limitedFeatures).toEqual([
      { name: 'Channel Divinity', uses: '2', recovery: 'short rest' },
      { name: 'Hellish Rebuke', uses: '1', recovery: 'long rest' },
    ])
  })

  it('reads as many rows as the sheet has, in the order of their numbers', async () => {
    const row = (n: number) => ({ [`Limited Feature ${n}`]: `Feature ${n}`, [`Limited Feature Max Usages ${n}`]: '1', [`Limited Feature Recovery ${n}`]: 'dawn' })
    const { data } = await readCharacterSheet(await characterSheetPdf({ fields: { ...row(16), ...row(4) } }))
    expect(data.limitedFeatures.map((f) => f.name)).toEqual(['Channel Divinity', 'Hellish Rebuke', 'Feature 4', 'Feature 16'])
  })

  it('lists a whole kind of row that is missing once, and a missing column by its row', async () => {
    const bytes = await characterSheetPdf({ omit: [/^Feat /, 'Attack.1.Damage Type'] })
    const { data, unreadFields } = await readCharacterSheet(bytes)
    expect(data.feats).toEqual([])
    expect(data.attacks[0]).toMatchObject({ name: 'Mace', damageType: null })
    expect(unreadFields.sort()).toEqual(['Attack.1.Damage Type', 'Feat Name N'])
  })
})

describe('readCharacterSheet: spell slots', () => {
  it('reads the slots of each level that has any', async () => {
    const { data } = await readCharacterSheet(await characterSheetPdf())
    expect(data.spells.slots).toEqual([{ level: 1, total: 4 }, { level: 2, total: 3 }, { level: 3, total: 3 }])
  })

  it('finds the slots on the spell page when the first page has none', async () => {
    const bytes = await characterSheetPdf({ omit: [/^SpellSlots/], fields: { 'P6.SSfront.SpellSlots.CheckboxesSet.lvl1': '2' } })
    expect((await readCharacterSheet(bytes)).data.spells.slots).toEqual([{ level: 1, total: 2 }])
  })

  it('lists missing slots as unread', async () => {
    const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf({ omit: [/^SpellSlots/] }))
    expect(data.spells.slots).toEqual([])
    expect(unreadFields).toEqual(['SpellSlots.CheckboxesSet.lvlN'])
  })
})
