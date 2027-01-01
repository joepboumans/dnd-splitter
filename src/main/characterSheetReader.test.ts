import { PDFArray, PDFBool, PDFDict, PDFDocument, PDFHexString, PDFName, type PDFObject } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { characterSheetPdf, FIGHTER_WARLOCK, spellRows, stringifiedSpells, WARLOCK, WARLOCK_OWN_TABLE, WARLOCK_SORCERER, workTime, type SheetPdfOptions } from './characterSheetFixtures'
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

describe('readCharacterSheet: values a PDF stores another way', () => {
  /** Brannor Vale's sheet with the value of one top-level field replaced. */
  async function sheetWith(name: string, value: (pdf: PDFDocument) => PDFObject) {
    const pdf = await PDFDocument.load(await characterSheetPdf())
    const fields = pdf.catalog.lookup(PDFName.of('AcroForm'), PDFDict).lookup(PDFName.of('Fields'), PDFArray)
    const all = Array.from({ length: fields.size() }, (_, i) => fields.lookup(i, PDFDict))
    all.find((field) => field.lookup(PDFName.of('T'), PDFHexString).decodeText() === name)!.set(PDFName.of('V'), value(pdf))
    return readCharacterSheet(await pdf.save({ updateFieldAppearances: false }))
  }

  it.each([
    ['in Unicode', [0xfe, 0xff, 0x25, 0xc6, 0x00, 0x20, 0x00, 0x52, 0x00, 0x61, 0x00, 0x67, 0x00, 0x65], '\u25C6 Rage'],
    ['in the PDF\u2019s own encoding', [0x80, 0x20, 0x52, 0x61, 0x67, 0x65], '\u2022 Rage'],
  ])('reads a long text kept as a stream, %s', async (_, bytes, text) => {
    const { data, unreadFields } = await sheetWith('Class Features', (pdf) => pdf.context.register(pdf.context.flateStream(new Uint8Array(bytes))))
    expect(data.classFeatures).toBe(text)
    expect(unreadFields).toEqual([])
  })

  it.each<[string, (pdf: PDFDocument) => PDFObject]>([
    ['a list', (pdf) => pdf.context.obj(['Rage'])],
    ['a yes or no', () => PDFBool.True],
    ['a stream it cannot unpack', (pdf) => pdf.context.register(pdf.context.stream('Rage', { Filter: 'JPXDecode' }))],
  ])('lists a value that is %s as unread, instead of taking the field for blank', async (_, value) => {
    const { data, unreadFields } = await sheetWith('Class Features', value)
    expect(data.classFeatures).toBeNull()
    expect(data.header.name).toBe('Brannor Vale')
    expect(unreadFields).toEqual(['Class Features'])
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
    expect(error).toMatchObject({ message: expect.stringContaining('could not be read') })
  })

  it('says a sheet cut off halfway cannot be read', async () => {
    const bytes = await characterSheetPdf()
    expect(await failure(bytes.slice(0, bytes.length / 2))).toMatchObject({ name: 'CharacterSheetError' })
  })

  it('says a PDF without form fields is no MPMB sheet', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage()
    expect(await failure(await pdf.save())).toMatchObject({ message: 'This PDF is not a More Purple More Better character sheet.' })
  })

  it('says a sheet printed to PDF lost its fields', async () => {
    expect(await failure(await characterSheetPdf({ omit: [/./] }))).toMatchObject({ message: expect.stringContaining('printed') })
  })

  it('says another form is no MPMB sheet, even with a field or two of the same name', async () => {
    const bytes = await characterSheetPdf({ omit: [/./], fields: { AC: '15', Race: 'Elf', CharacterName: 'Someone' }, info: null })
    expect(await failure(bytes)).toMatchObject({ message: 'This PDF is not a More Purple More Better character sheet.' })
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
      { name: 'Channel Divinity', uses: '2', recovery: 'short rest', sources: ['Cleric: Channel Divinity'] },
      { name: 'Hellish Rebuke', uses: '1', recovery: 'long rest', sources: ['Tiefling: Infernal Legacy'] },
    ])
  })

  it('reads the actions, bonus actions and reactions in the sheet\u2019s words, with where each came from', async () => {
    const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf({
      fields: { 'Bonus Action 1': 'Second Wind (1d10+2)', 'Bonus Action 2': 'Shout at the goblin' },
      tooltips: { 'Bonus Action 1': 'The "Second Wind" bonus action was gained from: \u2022 Fighter: Second Wind' },
    }))
    expect(data.actionLines).toEqual({
      actions: [
        { text: 'Channel Divinity: Turn Undead', sources: ['Cleric: Channel Divinity: Turn Undead'] },
        { text: 'Channel Divinity: Radiance of the Dawn', sources: ['Light Domain: Channel Divinity: Radiance of the Dawn'] },
      ],
      // The player's own line has no tooltip.
      bonusActions: [{ text: 'Second Wind (1d10+2)', sources: ['Fighter: Second Wind'] }, { text: 'Shout at the goblin', sources: [] }],
      reactions: [{ text: 'Warding Flare (impose disadvantage)', sources: ['Light Domain: Warding Flare'] }],
    })
    expect(unreadFields).toEqual([])
  })

  it.each([
    ['several sources', 'The "Dash" bonus action was gained from:\r \u2022 Rogue: Cunning Action\r \u2022 Monk: Step of\r  the Wind.', ['Rogue: Cunning Action', 'Monk: Step of the Wind']],
    ['a full stop at the end of each', 'The "Dash" bonus action was gained from:\u2022Rogue: Cunning Action .\u2022 Boots.', ['Rogue: Cunning Action', 'Boots']],
    ['line breaks in the wording', 'The "Dash" bonus action was\rgained  from :\r\r\u2022\tRogue: Cunning Action\r', ['Rogue: Cunning Action']],
    ['the same source twice', 'The "Dash" bonus action was gained from: \u2022 Boots \u2022 Boots.', ['Boots']],
    ['a name that says "gained from"', 'The "Power gained from Rage" bonus action was gained from: \u2022 Barbarian: Rage', ['Barbarian: Rage']],
    ['other words', 'Type a bonus action here', []],
  ])('reads a tooltip with %s', async (_, tooltip, sources) => {
    const { data } = await readCharacterSheet(await characterSheetPdf({ fields: { 'Bonus Action 1': 'Dash' }, tooltips: { 'Bonus Action 1': tooltip } }))
    expect(data.actionLines!.bonusActions).toEqual([{ text: 'Dash', sources }])
  })

  it('lists missing action lines as unread, once for each kind', async () => {
    const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf({ omit: [/^(Bonus )?Action /, /^Reaction /] }))
    expect(data.actionLines).toEqual({ actions: [], bonusActions: [], reactions: [] })
    expect(unreadFields.sort()).toEqual(['Action N', 'Bonus Action N', 'Reaction N'])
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

describe('readCharacterSheet: whether spell slots come back on a short rest (#439)', () => {
  const back = async (options: SheetPdfOptions) => (await readCharacterSheet(await characterSheetPdf(options))).data.spells.slotsBackOnShortRest
  const memory = (source: string): SheetPdfOptions => ({ ...WARLOCK, fields: { ...WARLOCK.fields, 'CurrentSpells.Stringified': source } })

  it('they do for a warlock, also with a class that gives none', async () => {
    expect(await back(WARLOCK)).toBe(true)
    expect(await back(FIGHTER_WARLOCK)).toBe(true)
  })

  it('they do not when another class gives slots too, from the usual slot table or its own', async () => {
    expect(await back(WARLOCK_SORCERER)).toBeUndefined()
    expect(await back(WARLOCK_OWN_TABLE)).toBeUndefined()
  })

  it('they do not for a sheet without a warlock, or one whose memory does not say', async () => {
    expect(await back({})).toBeUndefined()
    expect(await back(memory('nonsense'))).toBeUndefined()
    expect(await back(memory(stringifiedSpells('{warlock:{name:"Warlock", level:3}}')))).toBeUndefined()
    // A class with a factor that can not be read may give slots.
    expect(await back(memory(stringifiedSpells('{warlock:{factor:[1, "warlock"]}, odd:{factor:"some"}}')))).toBeUndefined()
  })
})

describe('readCharacterSheet: spells', () => {
  /** Each spell without its details, which have tests of their own below. */
  const spellsOf = async (options: Parameters<typeof characterSheetPdf>[0]) => {
    const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf(options))
    const known = data.spells.known.map(({ name, level, group }) => ({ name, level, group }))
    return { known, canPrepare: data.spells.canPrepare.map(({ name, level }) => ({ name, level })), unreadFields }
  }
  const names = (spells: { name: string }[]) => spells.map((spell) => spell.name)
  const NO_ROWS = /^P\d+\.SS/

  it('puts what a prepared caster always has apart from the class list to prepare from', async () => {
    const { known, canPrepare, unreadFields } = await spellsOf({})
    expect(known).toEqual([
      { name: 'Guidance', level: 0, group: 'cantrip' },
      { name: 'Sacred Flame', level: 0, group: 'cantrip' },
      { name: 'Burning Hands', level: 1, group: 'always-prepared' },
      { name: 'Fireball', level: 3, group: 'always-prepared' },
      { name: 'Thaumaturgy', level: 0, group: 'race' },
      { name: 'Hellish Rebuke', level: 1, group: 'race' },
    ])
    expect(canPrepare).toEqual([
      { name: 'Detect Magic (R)', level: 1 },
      { name: 'Prot. from Evil/Good', level: 1 },
      { name: 'Shield of Faith', level: 1 },
      { name: 'Spirit Guardians', level: 3 },
    ])
    expect(unreadFields).toEqual([])
  })

  it('gives a caster who does not prepare all their spells as known', async () => {
    const { known, canPrepare } = await spellsOf({
      omit: [NO_ROWS],
      fields: {
        'CurrentSpells.Stringified': stringifiedSpells(
          '{sorcerer:{name:"Sorcerer", level:3, typeSp:"known", known:{cantrips:4, spells:[2, 3, 4]}, selectCa:["fire bolt"], selectSp:["shield"]},' +
            '"magic initiate":{name:"Magic Initiate", typeSp:"feat", selectCa:["light"]}}',
        ),
        ...spellRows('P4.SSfront', [
          ['', 'setheader##sorcerer##0'],
          ['', 'setdivider##0##0'],
          ['SPELL', 'setcaptions##'],
          ['Fire Bolt', 'fire bolt####sorcerer'],
          ['', 'setdivider##1##1'],
          ['SPELL', 'setcaptions##'],
          ['Shield', 'shield####sorcerer'],
          ['', 'setheader##magic initiate##1'],
          ['', 'setdivider##0##2'],
          ['Light', 'light##atwill##magic initiate'],
        ]),
      },
    })
    expect(known).toEqual([
      { name: 'Fire Bolt', level: 0, group: 'cantrip' },
      { name: 'Shield', level: 1, group: 'known' },
      { name: 'Light', level: 0, group: 'feat' },
    ])
    expect(canPrepare).toEqual([])
  })

  // MPMB draws the first divider at the top of a spell page without a row for it; only the divider's own text has its level.
  it.each([
    ['Cantrips (0 Level)', 0],
    ['1st Level', 1],
    ['Something else', null],
  ])('reads the level of the first spells of a page from the divider above them: %s', async (divider, level) => {
    const { known } = await spellsOf({
      omit: [NO_ROWS, 'CurrentSpells.Stringified'],
      fields: {
        ...spellRows('P4.SSfront', [
          ['SPELL', 'setcaptions##'],
          ['Spark', 'spark####sorcerer'],
          ['', 'setdivider##3##1'],
          ['Storm', 'storm####sorcerer'],
        ]),
        'P4.SSfront.spellsdiv.Text.0': divider,
        'P4.SSfront.spellsdiv.Text.1': '3rd Level',
      },
    })
    expect(known).toMatchObject([
      { name: 'Spark', level },
      { name: 'Storm', level: 3 },
    ])
  })

  it('does not take a divider further down for one at the top of the page', async () => {
    const { known } = await spellsOf({
      omit: [NO_ROWS, 'CurrentSpells.Stringified'],
      fields: {
        ...spellRows('P4.SSfront', [
          ['Spark', 'spark####sorcerer'],
          ['', 'setdivider##3##0'],
          ['Storm', 'storm####sorcerer'],
        ]),
        'P4.SSfront.spellsdiv.Text.0': '3rd Level',
      },
    })
    expect(known).toMatchObject([
      { name: 'Spark', level: null },
      { name: 'Storm', level: 3 },
    ])
  })

  it('lets a wizard prepare from the spellbook, extra spells included', async () => {
    const { known, canPrepare } = await spellsOf({
      omit: [NO_ROWS],
      fields: {
        'CurrentSpells.Stringified': stringifiedSpells(
          '{wizard:{name:"Wizard", level:1, typeSp:"book", known:{cantrips:3, spells:"book", prepared:true}, selectCa:["light"], selectSp:["shield"], extra:["sleep"]}}',
        ),
        ...spellRows('P4.SSfront', [
          ['', 'setdivider##0##0'],
          ['Light', 'light##atwill##wizard'],
          ['', 'setdivider##1##1'],
          ['Shield', 'shield##checkbox##wizard'],
          ['Sleep', 'sleep##checkbox##wizard'],
        ]),
      },
    })
    expect(names(known)).toEqual(['Light'])
    expect(names(canPrepare)).toEqual(['Shield', 'Sleep'])
  })

  // With "full class list" chosen, MPMB prints every spell of the class and ticks the ones the PC has.
  const fullList = (source: string, key: string) => ({
    omit: [NO_ROWS],
    fields: {
      'CurrentSpells.Stringified': stringifiedSpells(source),
      ...spellRows('P4.SSfront', [
        ['', 'setdivider##0##0'],
        ['Guidance', `guidance##checkedbox##${key}`],
        ['Light', `light##checkbox##${key}`],
        ['', 'setdivider##1##1'],
        ['Bless', `bless##checkedbox##${key}`],
        ['Burning Hands', `burning hands##markedbox##${key}`],
        ['Shield', `shield##checkbox##${key}`],
        ['Sleep', `sleep##checkbox##${key}`],
      ]),
    },
  })

  it('takes unticked spells of a cleric\'s full class list as ones to prepare, and leaves unticked cantrips out', async () => {
    const cleric = '{cleric:{name:"Cleric", level:1, typeSp:"list", typeList:4, known:{cantrips:3, spells:"list", prepared:true}, selectCa:["guidance"], extra:["burning hands"], selectBo:["sleep"], selectSp:[]}}'
    const { known, canPrepare } = await spellsOf(fullList(cleric, 'cleric'))
    expect(known).toMatchObject([
      { name: 'Guidance', group: 'cantrip' },
      { name: 'Burning Hands', group: 'always-prepared' },
      { name: 'Sleep', group: 'known' },
    ])
    expect(names(canPrepare)).toEqual(['Bless', 'Shield'])
  })

  it('leaves out of a wizard\'s full class list what is not in the spellbook', async () => {
    const wizard = '{wizard:{name:"Wizard", level:1, typeSp:"book", typeList:4, known:{cantrips:3, spells:"book", prepared:true}, selectCa:["guidance"], selectSp:["bless"], selectSpSB:["sleep"]}}'
    const { known, canPrepare } = await spellsOf(fullList(wizard, 'wizard'))
    expect(names(known)).toEqual(['Guidance', 'Burning Hands'])
    expect(names(canPrepare)).toEqual(['Bless', 'Sleep'])
  })

  it('never lists a cantrip as one to prepare, also for a class that picks them anew each day', async () => {
    const cleric = '{cleric:{name:"Cleric", level:1, typeSp:"list", preparedCantrips:true, known:{cantrips:3, spells:"list", prepared:true}, selectCa:["guidance"]}}'
    const { known, canPrepare } = await spellsOf(fullList(cleric, 'cleric'))
    expect(names(known)).toEqual(['Guidance', 'Burning Hands'])
    expect(names(canPrepare)).toEqual(['Bless', 'Shield', 'Sleep'])
  })

  it('has only the picked cantrips as known when the usual class list prints them all', async () => {
    const { known, canPrepare } = await spellsOf({
      fields: spellRows('P5.SSfront', [
        ['', 'setdivider##0##0'],
        ['Light', 'light##checkbox##cleric'],
        ['Mending', 'mending##atwill##cleric'],
      ]),
    })
    expect(names(known.filter((spell) => spell.group === 'cantrip'))).toEqual(['Guidance', 'Sacred Flame'])
    expect(canPrepare.filter((spell) => spell.level === 0)).toEqual([])
  })

  describe('spells of a level the PC cannot prepare yet', () => {
    const upTo3rd = (level: number, slots: Record<string, string>) => ({
      omit: [NO_ROWS, /^SpellSlots/],
      fields: {
        ...slots,
        'CurrentSpells.Stringified': stringifiedSpells(`{cleric:{name:"Cleric", level:${level}, typeSp:"list", known:{cantrips:3, spells:"list", prepared:true}, selectCa:[]}}`),
        ...spellRows('P4.SSfront', [
          ['', 'setdivider##1##0'],
          ['Bless', 'bless##checkbox##cleric'],
          ['', 'setdivider##2##1'],
          ['Aid', 'aid##checkbox##cleric'],
          ['', 'setdivider##3##2'],
          ['Revivify', 'revivify##checkbox##cleric'],
        ]),
      },
    })
    const slot = (level: number) => `SpellSlots.CheckboxesSet.lvl${level}`

    it('are left out above the highest spell slot', async () => {
      const { canPrepare } = await spellsOf(upTo3rd(20, { [slot(1)]: '4', [slot(2)]: '2', [slot(3)]: '0' }))
      expect(names(canPrepare)).toEqual(['Bless', 'Aid'])
    })

    it('are left out by the level in that class, since several classes together have higher slots', async () => {
      const { canPrepare } = await spellsOf(upTo3rd(3, { [slot(1)]: '4', [slot(2)]: '3', [slot(3)]: '3' }))
      expect(names(canPrepare)).toEqual(['Bless', 'Aid'])
    })

    it('stay when the sheet has no slots and no class level to go by', async () => {
      const { canPrepare } = await spellsOf(upTo3rd(0, {}))
      expect(names(canPrepare)).toEqual(['Bless', 'Aid', 'Revivify'])
    })
  })

  it('leaves unticked rows of a sorcerer\'s full class list out', async () => {
    const sorcerer = '{sorcerer:{name:"Sorcerer", level:1, typeSp:"known", typeList:4, known:{cantrips:4, spells:[2]}, selectCa:["guidance"], selectSp:["bless", "sleep"], extra:["burning hands"], extraSpecial:true}}'
    const { known, canPrepare } = await spellsOf(fullList(sorcerer, 'sorcerer'))
    expect(names(known)).toEqual(['Guidance', 'Bless', 'Burning Hands', 'Sleep'])
    expect(canPrepare).toEqual([])
  })

  // With "only prepared spells" chosen, MPMB prints `selectPrep` and leaves the rest of the spellbook off the page.
  it('has a wizard who prints only prepared spells know those, and prepare from the rest of the spellbook', async () => {
    const { known, canPrepare } = await spellsOf({
      omit: [NO_ROWS],
      fields: {
        'CurrentSpells.Stringified': stringifiedSpells(
          '{wizard:{name:"Wizard", level:5, typeSp:"book", typeList:3, known:{cantrips:3, spells:"book", prepared:true}, selectCa:["light"], selectSp:["shield", "sleep", "fly"], selectPrep:["shield"]}}',
        ),
        ...spellRows('P4.SSfront', [
          ['', 'setdivider##0##0'],
          ['Light', 'light####wizard'],
          ['', 'setdivider##1##1'],
          ['Shield', 'shield####wizard'],
        ]),
      },
    })
    expect(known).toMatchObject([{ name: 'Light', group: 'cantrip' }, { name: 'Shield', group: 'known' }])
    expect(names(canPrepare)).toEqual(['Sleep', 'Fly'])
  })

  it('finds a wizard\'s spells past the twentieth, which the sheet keeps apart', async () => {
    const { canPrepare } = await spellsOf({
      omit: [NO_ROWS],
      fields: {
        'CurrentSpells.Stringified': stringifiedSpells(
          '{wizard:{name:"Wizard", level:9, typeSp:"book", known:{cantrips:4, spells:"book", prepared:true}, selectCa:[], selectSp:["shield"], selectSpSB:["wall of force"]}}',
        ),
      },
    })
    expect(names(canPrepare)).toEqual(['Shield', 'Wall of Force'])
  })

  it('writes the newer ritual sign as (R), and skips blank lines and headers', async () => {
    const { canPrepare } = await spellsOf({
      omit: [NO_ROWS],
      fields: spellRows('P6.SSfront', [
        ['', 'setdivider##1##0'],
        ['    SPELL', 'setcaptions##pr'],
        ['Detect Magic \u00AE', 'detect magic##checkbox##cleric'],
        ['______', '___'],
      ]),
    })
    expect(names(canPrepare)).toEqual(['Detect Magic (R)'])
  })

  it('takes the chosen spells from the sheet memory when it has no spell pages, and says levels are missing', async () => {
    const { known, canPrepare, unreadFields } = await spellsOf({ omit: [NO_ROWS] })
    expect(known).toEqual([
      { name: 'Guidance', level: 0, group: 'cantrip' },
      { name: 'Sacred Flame', level: 0, group: 'cantrip' },
      { name: 'Burning Hands', level: null, group: 'always-prepared' },
      { name: 'Fireball', level: null, group: 'always-prepared' },
      { name: 'Flame Strike', level: null, group: 'always-prepared' },
      { name: 'Thaumaturgy', level: null, group: 'race' },
      { name: 'Hellish Rebuke', level: null, group: 'race' },
    ])
    expect(canPrepare).toEqual([])
    expect(unreadFields).toEqual(['PN.SSfront.spells.name.N'])
  })

  it('sorts the rows by their own notes when the sheet memory cannot be read', async () => {
    const { known, canPrepare, unreadFields } = await spellsOf({ fields: { 'CurrentSpells.Stringified': '({cleric:#1={name:' } })
    expect(known).toContainEqual({ name: 'Burning Hands', level: 1, group: 'always-prepared' })
    expect(names(known)).toEqual(['Guidance', 'Sacred Flame', 'Burning Hands', 'Fireball', 'Thaumaturgy', 'Hellish Rebuke'])
    expect(names(canPrepare)).toEqual(['Detect Magic (R)', 'Prot. from Evil/Good', 'Shield of Faith', 'Spirit Guardians'])
    expect(unreadFields).toEqual(['CurrentSpells.Stringified'])
  })

  it('goes by the spell names when the rows lost their notes', async () => {
    const { known, canPrepare, unreadFields } = await spellsOf({ omit: [/spells\.remember/] })
    expect(names(known)).toEqual(['Guidance', 'Sacred Flame', 'Burning Hands', 'Fireball', 'Thaumaturgy', 'Hellish Rebuke'])
    expect(canPrepare).toContainEqual({ name: 'Prot. from Evil/Good', level: null })
    expect(unreadFields).toEqual(['PN.SSfront.spells.remember.N'])
  })

  it('reads a sheet without any spells', async () => {
    const { known, canPrepare, unreadFields } = await spellsOf({ omit: [NO_ROWS], fields: { 'CurrentSpells.Stringified': '({})##########({incl:[], excl:[]})' } })
    expect([known, canPrepare, unreadFields]).toEqual([[], [], []])
  })

  it('reads a memory with JavaScript\'s own word for nothing in it', async () => {
    const source = '{cleric:{name:"Cleric", level:1, typeSp:"list", maxSpell:(void 0), known:{prepared:true}, selectCa:["ask (void 0)"]}}'
    const { known, unreadFields } = await spellsOf({ omit: [NO_ROWS], fields: { 'CurrentSpells.Stringified': stringifiedSpells(source) } })
    expect(known).toEqual([{ name: 'Ask (void 0)', level: 0, group: 'cantrip' }])
    expect(unreadFields).toEqual(['PN.SSfront.spells.name.N'])
  })
})

describe('readCharacterSheet: what the sheet says of each spell', () => {
  const read = async (options: Parameters<typeof characterSheetPdf>[0] = {}) => {
    const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf(options))
    const { known, canPrepare } = data.spells
    return { spell: (name: string) => [...known, ...canPrepare].find((s) => s.name === name), unreadFields }
  }
  const none = { time: null, range: null, save: null, duration: null, description: null }

  it('reads its key, casting time, range, save, duration and description, in the sheet\u2019s words', async () => {
    const { spell, unreadFields } = await read()
    expect(spell('Sacred Flame')).toEqual({
      name: 'Sacred Flame', level: 0, group: 'cantrip', key: 'sacred flame', source: 'cleric',
      time: '1 a', range: '60 ft', save: 'Dex', duration: 'Instantaneous', description: '1 crea save or 2d8 Radiant dmg; no bonus from cover',
    })
    // The key is the full name, also of a spell that is only there to prepare.
    expect(spell('Prot. from Evil/Good')).toMatchObject({ key: 'protection from evil and good', time: '1 a', duration: 'Conc, 10 min' })
    expect(unreadFields).toEqual([])
  })

  it('has no save for the dash the sheet prints when there is none', async () => {
    expect((await read()).spell('Guidance')).toMatchObject({ save: null })
  })

  it('leaves a blank cell empty without calling it unread', async () => {
    const { spell, unreadFields } = await read({ fields: spellRows('P6.SSfront', [['Light', 'light##atwill##tiefling']]) })
    expect(spell('Light')).toMatchObject({ key: 'light', ...none })
    expect(unreadFields).toEqual([])
  })

  it('gives a spell that is only in the sheet\u2019s memory a key and nothing else', async () => {
    const { spell } = await read({ omit: [/^P\d+\.SS/] })
    expect(spell('Hellish Rebuke')).toEqual({ name: 'Hellish Rebuke', level: null, group: 'race', key: 'hellish rebuke', source: 'tiefling', ...none })
  })

  it('lists a missing column as unread once, and reads the others', async () => {
    const { spell, unreadFields } = await read({ omit: [/spells\.time/, /spells\.range/] })
    expect(spell('Fireball')).toMatchObject({ time: null, range: null, save: 'Dex' })
    expect(unreadFields.sort()).toEqual(['PN.SSfront.spells.range.N', 'PN.SSfront.spells.time.N'])
  })

  it('goes by the name for the key of a row that lost its note', async () => {
    expect((await read({ omit: [/spells\.remember/] })).spell('Detect Magic (R)')).toMatchObject({ key: 'detect magic', time: '1 a' })
  })
})

describe('readCharacterSheet: a sheet that means harm', () => {
  it.each([
    '({cleric:(globalThis.sheetWasRun = true)})##########({})',
    '(globalThis.sheetWasRun = true, {})##########({})',
    '({get cleric(){ globalThis.sheetWasRun = true }})##########({})',
    '({})); globalThis.sheetWasRun = true; (({})##########({})',
  ])('never runs the code in CurrentSpells.Stringified: %s', async (memory) => {
    const { data, unreadFields } = await readCharacterSheet(await characterSheetPdf({ fields: { 'CurrentSpells.Stringified': memory } }))
    expect(globalThis).not.toHaveProperty('sheetWasRun')
    expect(unreadFields).toEqual(['CurrentSpells.Stringified'])
    expect(data.header.name).toBe('Brannor Vale')
  })

  it('takes __proto__ and constructor as plain names', async () => {
    const source =
      '{"__proto__":{name:"Odd", typeSp:"race", selectBo:["light"], polluted:true}, constructor:{"__proto__":{name:"Hidden", selectCa:["sleep"]}}}'
    const bytes = await characterSheetPdf({
      omit: [/^P\d+\.SS/],
      fields: { 'CurrentSpells.Stringified': stringifiedSpells(source), ...spellRows('P6.SSfront', [['Shield', 'shield##checkbox##toString']]), '__proto__.polluted': 'yes' },
    })
    const { data } = await readCharacterSheet(bytes)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(data.spells.known).toMatchObject([
      { name: 'Shield', level: null, group: 'known' },
      { name: 'Light', level: null, group: 'race' },
    ])
  })

  it('gets out of a field tree that loops back on itself', async () => {
    const pdf = await PDFDocument.load(await characterSheetPdf())
    const fields = pdf.catalog.lookup(PDFName.of('AcroForm'), PDFDict).lookup(PDFName.of('Fields'), PDFArray)
    fields.lookup(0, PDFDict).set(PDFName.of('Kids'), pdf.context.obj([fields.get(0), fields.get(1)]))
    fields.lookup(1, PDFDict).set(PDFName.of('Kids'), pdf.context.obj([fields.get(0)]))
    const { data } = await readCharacterSheet(await pdf.save({ updateFieldAppearances: false }))
    expect(data.header.hpMax).toBe(45)
  })

  it('shrugs off a memory of the wrong shape', async () => {
    const source = '{a:null, b:7, c:{name:{}, known:"x", selectCa:"light", extra:[1, null, ["x"]], selectBo:{length:9}}}'
    const { data } = await readCharacterSheet(await characterSheetPdf({ omit: [/^P\d+\.SS/], fields: { 'CurrentSpells.Stringified': stringifiedSpells(source) } }))
    expect(data.spells.known).toEqual([])
  })

  it('is done soon with a spell name made to take long', async () => {
    const bytes = await characterSheetPdf({ fields: spellRows('P6.SSfront', [[`Light${' '.repeat(60_000)}(R`, 'light##atwill##tiefling']]) })
    let name: string | undefined
    expect(await workTime(async () => (name = (await readCharacterSheet(bytes)).data.spells.known.at(0)?.name))).toBeLessThan(2_000)
    expect(name).toBe('Light (R')
  })

  it('gives plain JSON, as the Project keeps it', async () => {
    const { spellTexts: _, ...reading } = await readCharacterSheet(await characterSheetPdf())
    expect(JSON.parse(JSON.stringify(reading))).toEqual(reading)
  })
})
