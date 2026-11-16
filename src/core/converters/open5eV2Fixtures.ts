/**
 * Hand-made Open5e v2 API responses for tests. api.open5e.com could not be reached when these were written, so they
 * follow the shapes Open5e's v2 `/documents/` and `/creatures/` endpoints return (field names and nesting as the API
 * writes them), trimmed to a few creatures. No test fetches from the network.
 */

const srd2014Document = {
  name: 'System Reference Document 5.1',
  key: 'srd-2014',
  type: 'SOURCE',
  display_name: '5e 2014 Rules',
  publisher: { name: 'Wizards of the Coast', key: 'wizards-of-the-coast' },
  gamesystem: { name: '5th Edition 2014', key: '5e-2014' },
  permalink: 'https://dnd.wizards.com/resources/systems-reference-document',
}

/** An Aboleth as `/v2/creatures/?document__key=srd-2014` returns it. */
export const aboleth = {
  url: 'https://api.open5e.com/v2/creatures/srd_aboleth/',
  key: 'srd_aboleth',
  name: 'Aboleth',
  document: srd2014Document,
  size: { name: 'Large', key: 'large', url: 'https://api.open5e.com/v2/sizes/large/' },
  type: { name: 'Aberration', key: 'aberration', url: 'https://api.open5e.com/v2/creaturetypes/aberration/' },
  category: 'Monsters',
  subcategory: null,
  alignment: 'lawful evil',
  challenge_rating: 10.0,
  experience_points: 5900,
  proficiency_bonus: null,
  speed: { walk: 10, swim: 40, unit: 'feet' },
  speed_all: { unit: 'feet', walk: 10, crawl: 0, hover: false, fly: 0, burrow: 0, climb: 0, swim: 40 },
  languages: {
    as_string: 'Deep Speech, telepathy 120 ft.',
    data: [{ name: 'Deep Speech', key: 'deep-speech', desc: '' }],
  },
  armor_class: 17,
  armor_detail: 'natural armor',
  hit_points: 135,
  hit_dice: '18d10+36',
  ability_scores: { strength: 21, dexterity: 9, constitution: 15, intelligence: 18, wisdom: 15, charisma: 18 },
  modifiers: { strength: 5, dexterity: -1, constitution: 2, intelligence: 4, wisdom: 2, charisma: 4 },
  initiative_bonus: -1,
  saving_throws: { constitution: 6, intelligence: 8, wisdom: 6 },
  saving_throws_all: { strength: 5, dexterity: -1, constitution: 6, intelligence: 8, wisdom: 6, charisma: 4 },
  skill_bonuses: { history: 12, perception: 10 },
  passive_perception: 20,
  resistances_and_immunities: {
    damage_immunities_display: '',
    damage_resistances_display: '',
    damage_vulnerabilities_display: '',
    condition_immunities_display: '',
    damage_immunities: [],
    damage_resistances: [],
    damage_vulnerabilities: [],
    condition_immunities: [],
  },
  normal_sight_range: 10560,
  darkvision_range: 120,
  blindsight_range: null,
  tremorsense_range: null,
  truesight_range: null,
  traits: [
    { name: 'Amphibious', desc: 'The aboleth can breathe air and water.' },
    { name: 'Mucous Cloud', desc: 'While underwater, the aboleth is surrounded by transformative mucus.' },
  ],
  actions: [
    {
      name: 'Tentacle',
      desc: 'Melee Weapon Attack: +9 to hit, reach 10 ft., one target. Hit: 12 (2d6 + 5) bludgeoning damage.',
      action_type: 'ACTION',
      order_in_statblock: 2,
      legendary_action_cost: null,
      usage_limits: null,
      attacks: [],
    },
    { name: 'Multiattack', desc: 'The aboleth makes three tentacle attacks.', action_type: 'ACTION', order_in_statblock: 1, legendary_action_cost: null, usage_limits: null },
    { name: 'Enslave', desc: 'The aboleth targets one creature it can see within 30 feet of it.', action_type: 'ACTION', order_in_statblock: 3, legendary_action_cost: null, usage_limits: { type: 'PER_DAY', param: 3 } },
    { name: 'Detect', desc: 'The aboleth makes a Wisdom (Perception) check.', action_type: 'LEGENDARY_ACTION', order_in_statblock: 4, legendary_action_cost: 1, usage_limits: null },
    { name: 'Psychic Drain', desc: 'One creature charmed by the aboleth takes 10 (3d6) psychic damage.', action_type: 'LEGENDARY_ACTION', order_in_statblock: 6, legendary_action_cost: 2, usage_limits: null },
    { name: 'Tail Swipe', desc: 'The aboleth makes one tail attack.', action_type: 'LEGENDARY_ACTION', order_in_statblock: 5, legendary_action_cost: 1, usage_limits: null },
  ],
  illustration: {
    name: 'Aboleth',
    key: 'aboleth',
    file_url: '/static/img/object_illustrations/open5e-illustrations/monsters/aboleth.png',
    alt_text: 'An aboleth',
    attribution: 'Open5e',
  },
  environments: [],
  creaturesets: [],
}

/** A small made-up creature with the rarer v2 fields: senses, defences, bonus actions, reactions and a recharge. */
export const emberImp = {
  key: 'srd_ember-imp',
  name: 'Ember Imp',
  document: srd2014Document,
  size: { name: 'Tiny', key: 'tiny' },
  type: { name: 'Fiend', key: 'fiend' },
  category: 'Monsters',
  subcategory: null,
  alignment: 'chaotic evil',
  challenge_rating: 0.25,
  experience_points: 50,
  speed: { walk: 20, fly: 40, hover: true, unit: 'feet' },
  languages: { as_string: '', data: [] },
  armor_class: 13,
  armor_detail: '',
  hit_points: 10,
  hit_dice: '4d4',
  ability_scores: { strength: 6, dexterity: 17, constitution: 10, intelligence: 11, wisdom: 12, charisma: 14 },
  initiative_bonus: 5,
  saving_throws: {},
  skill_bonuses: { sleight_of_hand: 5 },
  passive_perception: 11,
  resistances_and_immunities: {
    damage_immunities_display: 'fire, poison',
    damage_resistances_display: 'cold',
    damage_vulnerabilities_display: 'radiant',
    condition_immunities_display: 'poisoned',
  },
  normal_sight_range: 10560,
  darkvision_range: 120,
  blindsight_range: 10,
  tremorsense_range: null,
  truesight_range: 30,
  traits: [],
  actions: [
    { name: 'Ember Breath', desc: 'Fire in a 15-foot cone.', action_type: 'ACTION', order_in_statblock: 1, legendary_action_cost: null, usage_limits: { type: 'RECHARGE_ON_ROLL', param: 5 } },
    { name: 'Flit', desc: 'The imp moves 10 feet.', action_type: 'BONUS_ACTION', order_in_statblock: 2, legendary_action_cost: null, usage_limits: null },
    { name: 'Spiteful Spark (Recharge 6)', desc: 'When hit, it sparks.', action_type: 'REACTION', order_in_statblock: 3, legendary_action_cost: null, usage_limits: { type: 'RECHARGE_ON_ROLL', param: 6 } },
  ],
  illustration: null,
}

/** One page of `/v2/creatures/` or `/v2/documents/`. */
export const creaturePage = (results: unknown[], count: number, next: string | null = null) => ({ count, next, previous: null, results })

/** A document record as `/v2/documents/` lists it. */
export const documentRecord = (key: string, name: string, publisher: string, licences: { key: string; name: string }[]) => ({
  key,
  name,
  display_name: name,
  desc: '',
  type: 'SOURCE',
  author: '',
  publication_date: '2023-01-01T00:00:00',
  publisher: { name: publisher, key: publisher.toLowerCase().replace(/\W+/g, '-') },
  gamesystem: { name: '5th Edition 2014', key: '5e-2014' },
  licenses: licences,
})

export const CC_BY = { key: 'cc-by-40', name: 'Creative Commons Attribution 4.0' }
export const OGL = { key: 'ogl10a', name: 'Open Gaming License Version 1.0a' }

/**
 * A stand-in for fetch that answers from recorded responses by exact URL, as JSON with status 200. A URL it has no
 * answer for gets a 404, so a test notices any request it did not expect. Every request is logged in `requests`.
 */
export function recordedOpen5e(responses: Record<string, unknown>) {
  const requests: string[] = []
  const fetch = async (url: string, init?: { signal?: AbortSignal }) => {
    requests.push(url)
    if (init?.signal?.aborted) throw new DOMException('This operation was aborted', 'AbortError')
    const found = Object.prototype.hasOwnProperty.call(responses, url)
    return new Response(found ? JSON.stringify(responses[url]) : 'Not found', { status: found ? 200 : 404, statusText: found ? 'OK' : 'Not Found' })
  }
  return { fetch, requests }
}
