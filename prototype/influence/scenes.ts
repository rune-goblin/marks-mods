import { initialState, levelDC, type CreatureSummary, type Difficulty, type InfluenceEncounter, type InfluenceState, type SkillChoice } from '@/influence/model';

export interface PlayedEncounter {
  encounter: InfluenceEncounter;
  state: InfluenceState;
}

export interface MockScene {
  id: string;
  name: string;
  map: 'hall' | 'bridge' | 'crossroads';
  creatures: CreatureSummary[];
  encounters: PlayedEncounter[];
}

export const SKILLS: SkillChoice[] = [
  'Acrobatics', 'Arcana', 'Athletics', 'Crafting', 'Deception', 'Diplomacy', 'Intimidation', 'Medicine', 'Nature',
  'Occultism', 'Perception', 'Performance', 'Religion', 'Society', 'Stealth', 'Survival', 'Thievery',
].map((label) => ({ slug: label.toLowerCase(), label }));

function portrait(back: string, coat: string, skin: string, hair: string, extra = ''): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="${back}"/><path d="M18 46Q14 12 40 11T62 46L58 60H22z" fill="${hair}"/><path d="M8 80Q12 57 40 57T72 80z" fill="${coat}"/><path d="M33 46h14v14q-7 6-14 0z" fill="${skin}"/><ellipse cx="40" cy="36" rx="14" ry="17" fill="${skin}"/><path d="M25 33Q28 17 41 18T55 33Q46 29 42 23 35 31 25 33z" fill="${hair}"/><circle cx="35" cy="37" r="1.7"/><circle cx="46" cy="37" r="1.7"/><path d="M35 45q5 3 10 0" fill="none" stroke="#5b2b20" stroke-width="1.6"/>${extra}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const crown = '<path d="M27 20l2-11 6 6 5-9 5 9 6-6 2 11z" fill="#e0b84e"/>';
const tusks = '<path d="M34 46l-2-7 5 6zM46 46l2-7-5 6z" fill="#f4ecd2"/>';
const hat = '<path d="M14 26Q40 14 66 26L52 21 44 2 28 20z" fill="#3b2a55"/>';

const CREATURES: Record<string, CreatureSummary> = {
  duchess: { id: 'duchess', name: 'Duchess Ismene', img: portrait('#4a2136', '#7d2440', '#e2b596', '#2c1a18', crown), level: 7, perception: 17, will: 18 },
  steward: { id: 'steward', name: 'Corvin the Steward', img: portrait('#22364a', '#27435e', '#c98f6b', '#8d8a86'), level: 5, perception: 14, will: 12 },
  troll: { id: 'troll', name: 'Grumbold', img: portrait('#29402f', '#6b5434', '#7f9c6c', '#3a4a2f', tusks), level: 5, perception: 11, will: 10 },
  witch: { id: 'witch', name: 'Hesper the Hedge Witch', img: portrait('#3c3557', '#574a86', '#a8714f', '#d8d2c4', hat), level: 4, perception: 13, will: 13 },
  captain: { id: 'captain', name: 'Captain Rusk', img: portrait('#4b3a24', '#5b6470', '#d8a27c', '#8a3f1f'), level: 6, perception: 14, will: 13 },
};

const from = ({ id, name, img, level, perception, will }: CreatureSummary) => ({ id: `${id}-encounter`, name, img, level, perception, will });
const check = (id: string, level: number, skill: string, difficulty: Difficulty, hint = '', lore = '') => ({ id, skill, lore, dc: levelDC(level, difficulty), hint });

const duchess: InfluenceEncounter = {
  ...from(CREATURES.duchess!),
  goal: 'Win soldiers for the northern pass',
  rounds: 3,
  discovery: [check('d1', 7, 'perception', 'standard'), check('d2', 7, 'lore', 'easy', '', 'Heraldry Lore')],
  skills: [
    check('d3', 7, 'society', 'easy', 'honour her house before asking'),
    check('d4', 7, 'diplomacy', 'standard'),
    check('d5', 7, 'performance', 'standard', 'play the song from her wedding'),
    check('d6', 7, 'intimidation', 'veryHard'),
  ],
  thresholds: [
    { id: 'd7', points: 4, text: 'She lends the party a letter of safe passage.' },
    { id: 'd8', points: 6, text: 'She sends twenty soldiers to hold the pass.' },
    { id: 'd9', points: 8, text: 'She rides north with her full household guard.' },
  ],
  resistances: [{ id: 'd10', text: 'Threats at her own table insult her.', dc: 5, covers: ['d4', 'd6'] }],
  weaknesses: [{ id: 'd11', text: 'She misses her late husband and warms to anyone who speaks well of him.', dc: 2, covers: null }],
  penalty: 'A critical failure sends one of her allies out of the hall.',
};

const steward: InfluenceEncounter = {
  ...from(CREATURES.steward!),
  goal: 'Learn who poisoned the wine',
  rounds: 3,
  discovery: [check('s1', 5, 'perception', 'standard')],
  skills: [check('s2', 5, 'deception', 'standard', 'claim to know already'), check('s3', 5, 'diplomacy', 'hard')],
  thresholds: [
    { id: 's4', points: 3, text: 'He admits that a stranger visited the cellar.' },
    { id: 's5', points: 5, text: 'He names the cupbearer.' },
  ],
  resistances: [],
  weaknesses: [{ id: 's6', text: 'A promise of protection calms him.', dc: 2, covers: null }],
  penalty: '',
};

const troll: InfluenceEncounter = {
  ...from(CREATURES.troll!),
  goal: 'Cross the bridge without a fight',
  rounds: null,
  discovery: [check('t1', 5, 'nature', 'standard')],
  skills: [check('t2', 5, 'athletics', 'easy', 'win a wrestling match'), check('t3', 5, 'diplomacy', 'standard', 'offer a goat'), check('t4', 5, 'intimidation', 'hard')],
  thresholds: [
    { id: 't5', points: 3, text: 'He lets the party cross for the usual toll.' },
    { id: 't6', points: 5, text: 'He waives the toll and shares news of the road.' },
  ],
  resistances: [{ id: 't7', text: 'Open flame frightens him.', dc: 2, covers: null }],
  weaknesses: [],
  penalty: 'A critical failure doubles the toll.',
};

export const scenes = (): MockScene[] => [
  {
    id: 'hall',
    name: 'Winter banquet',
    map: 'hall',
    creatures: [CREATURES.duchess!, CREATURES.steward!],
    encounters: [
      { encounter: duchess, state: { shown: true, points: 3, round: 2, linked: true, revealed: ['d3', 'd11'], active: ['d11'] } },
      { encounter: steward, state: initialState() },
    ],
  },
  { id: 'bridge', name: 'Toll bridge', map: 'bridge', creatures: [CREATURES.troll!], encounters: [{ encounter: troll, state: initialState() }] },
  { id: 'crossroads', name: 'Old crossroads', map: 'crossroads', creatures: [CREATURES.witch!, CREATURES.captain!], encounters: [] },
];
