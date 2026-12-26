export const CHECK_GROUPS = ['discovery', 'skills'] as const;
export type CheckGroup = (typeof CHECK_GROUPS)[number];
export const MODIFIER_GROUPS = ['resistances', 'weaknesses'] as const;
export type ModifierGroup = (typeof MODIFIER_GROUPS)[number];

export const PANES = ['checks', 'results', 'modifiers'] as const;
export type Pane = (typeof PANES)[number];

export const LORE = 'lore';

export interface InfluenceCheck {
  id: string;
  /** A skill slug, "perception", or `LORE`, whose name sits in `lore`. */
  skill: string;
  lore: string;
  dc: number | null;
  hint: string;
}

export interface InfluenceThreshold {
  id: string;
  points: number | null;
  text: string;
}

export interface InfluenceModifier {
  id: string;
  text: string;
  /** The size of the DC change: a resistance adds it, a weakness subtracts it. Zero leaves the effect to the GM. */
  dc: number | null;
  /** Ids of the Influence skills it covers, or null for all of them. */
  covers: string[] | null;
}

export interface InfluenceEncounter {
  id: string;
  name: string;
  img: string;
  goal: string;
  level: number | null;
  perception: number | null;
  will: number | null;
  rounds: number | null;
  discovery: InfluenceCheck[];
  skills: InfluenceCheck[];
  thresholds: InfluenceThreshold[];
  resistances: InfluenceModifier[];
  weaknesses: InfluenceModifier[];
  penalty: string;
}

export interface InfluenceState {
  shown: boolean;
  points: number;
  round: number;
  /** Linked encounters on a scene share one round. */
  linked: boolean;
  revealed: string[];
  active: string[];
}

export interface PlayedEncounter {
  encounter: InfluenceEncounter;
  state: InfluenceState;
}

/** What a player's tracker draws: only the entries the GM has revealed. */
export interface InfluenceView {
  name: string;
  img: string;
  thresholds: number[];
  rounds: number | null;
  checks: Record<CheckGroup, InfluenceCheck[]>;
  modifiers: Record<ModifierGroup, Pick<InfluenceModifier, 'id' | 'text' | 'dc'>[]>;
}

export interface SkillChoice {
  slug: string;
  label: string;
}

/** What the editor copies from a creature on the scene. */
export interface CreatureSummary {
  id: string;
  name: string;
  img: string;
  level: number;
  perception: number;
  will: number;
}

export const initialState = (): InfluenceState => ({ shown: false, points: 0, round: 1, linked: true, revealed: [], active: [] });

export const DIFFICULTIES = {
  incrediblyEasy: -10,
  veryEasy: -5,
  easy: -2,
  standard: 0,
  hard: 2,
  veryHard: 5,
  incrediblyHard: 10,
} as const;
export type Difficulty = keyof typeof DIFFICULTIES;
export const DIFFICULTY_KEYS = Object.keys(DIFFICULTIES) as Difficulty[];

export const MIN_LEVEL = -1;
export const MAX_LEVEL = 25;
// PF2e keeps its own copy of the level-based DC table private to the system bundle.
const LEVEL_DCS = [13, 14, 15, 16, 18, 19, 20, 22, 23, 24, 26, 27, 28, 30, 31, 32, 34, 35, 36, 38, 39, 40, 42, 44, 46, 48, 50];

/** `pwol` applies PF2e's Proficiency Without Level variant. */
export function levelDC(level: number | null, difficulty: Difficulty = 'standard', pwol = false): number | null {
  if (level === null) return null;
  const base = LEVEL_DCS[level - MIN_LEVEL];
  return base === undefined ? null : base + DIFFICULTIES[difficulty] - (pwol ? Math.max(level, 0) : 0);
}

export function difficultyOf(level: number | null, dc: number | null, pwol = false): Difficulty | null {
  if (dc === null) return null;
  return DIFFICULTY_KEYS.find((key) => levelDC(level, key, pwol) === dc) ?? null;
}

/** Moves a DC set by difficulty to the new level; one typed by hand stays. */
export function relevelDC(dc: number | null, from: number | null, to: number | null, pwol = false): number | null {
  const difficulty = difficultyOf(from, dc, pwol);
  return difficulty ? (levelDC(to, difficulty, pwol) ?? dc) : dc;
}

export const newCheck = (id: string, skill: string, level: number | null, pwol = false): InfluenceCheck => ({
  id,
  skill,
  lore: '',
  dc: levelDC(level, 'standard', pwol),
  hint: '',
});
/** The party that PF2e balances its encounters for. */
export const PARTY_SIZE = 4;
export const newThreshold = (id: string, points: number): InfluenceThreshold => ({ id, points, text: '' });
/** GM Core's usual and stronger DC changes, and an effect with none. */
export const EFFECTS = { typical: 2, strong: 5, other: 0 } as const;
export type Effect = keyof typeof EFFECTS | 'custom';
export const EFFECT_KEYS: readonly Effect[] = ['typical', 'strong', 'custom', 'other'];
export const effectOf = (dc: number | null): Effect =>
  (Object.keys(EFFECTS) as (keyof typeof EFFECTS)[]).find((key) => EFFECTS[key] === dc) ?? 'custom';

export const newModifier = (id: string): InfluenceModifier => ({ id, text: '', dc: 2, covers: null });

export function newEncounter(id: () => string): InfluenceEncounter {
  return {
    id: id(),
    name: '',
    img: '',
    goal: '',
    level: null,
    perception: null,
    will: null,
    rounds: 3,
    discovery: [newCheck(id(), 'perception', null)],
    skills: [newCheck(id(), 'diplomacy', null)],
    thresholds: [4, 6, 8].map((points) => newThreshold(id(), points)),
    resistances: [],
    weaknesses: [],
    penalty: '',
  };
}

export function checkLabel(check: Pick<InfluenceCheck, 'skill' | 'lore'>, skills: readonly SkillChoice[]): string {
  if (check.skill === LORE) return check.lore;
  return skills.find((skill) => skill.slug === check.skill)?.label ?? check.skill;
}

/** The change that the modifiers in force make to one Influence skill's DC. */
export function dcShift(encounter: InfluenceEncounter, active: readonly string[], checkId: string): number {
  const total = (group: ModifierGroup) =>
    encounter[group]
      .filter((modifier) => active.includes(modifier.id) && (modifier.covers?.includes(checkId) ?? true))
      .reduce((sum, modifier) => sum + (modifier.dc ?? 0), 0);
  return total('resistances') - total('weaknesses');
}

export function shiftedChecks(encounter: InfluenceEncounter, active: readonly string[]): (InfluenceCheck & { shift: number })[] {
  return encounter.skills.map((check) => {
    const shift = dcShift(encounter, active, check.id);
    return { ...check, dc: check.dc === null ? null : check.dc + shift, shift };
  });
}

export function playerView(encounter: InfluenceEncounter, state: InfluenceState): InfluenceView {
  const seen = <T extends { id: string }>(entries: T[]) => entries.filter((entry) => state.revealed.includes(entry.id));
  const modifiers = (group: ModifierGroup) => seen(encounter[group]).map(({ id, text, dc }) => ({ id, text, dc }));
  return {
    name: encounter.name,
    img: encounter.img,
    thresholds: thresholdPoints(encounter),
    rounds: encounter.rounds,
    checks: {
      discovery: seen(encounter.discovery),
      skills: seen(shiftedChecks(encounter, state.active)).map(({ shift: _, ...check }) => check),
    },
    modifiers: { resistances: modifiers('resistances'), weaknesses: modifiers('weaknesses') },
  };
}

export const thresholdPoints = (encounter: InfluenceEncounter): number[] => encounter.thresholds.map((t) => t.points ?? 0);

/** Deleting a skill takes it out of every modifier; one left covering nothing then fails `issues()`. */
export function withoutSkill(encounter: InfluenceEncounter, checkId: string): Pick<InfluenceEncounter, 'skills' | ModifierGroup> {
  const uncover = (modifiers: InfluenceModifier[]) =>
    modifiers.map((modifier) => ({ ...modifier, covers: modifier.covers?.filter((id) => id !== checkId) ?? null }));
  return {
    skills: encounter.skills.filter((check) => check.id !== checkId),
    resistances: uncover(encounter.resistances),
    weaknesses: uncover(encounter.weaknesses),
  };
}

/** An edit in play keeps the running total and drops what it knew of deleted entries. */
export function reconcile(state: InfluenceState, encounter: InfluenceEncounter): InfluenceState {
  const modifiers = [...encounter.resistances, ...encounter.weaknesses].map((entry) => entry.id);
  const all = [...encounter.discovery, ...encounter.skills].map((entry) => entry.id).concat(modifiers);
  return {
    ...state,
    revealed: state.revealed.filter((id) => all.includes(id)),
    active: state.active.filter((id) => modifiers.includes(id)),
  };
}

const isOther = (id: string) => (played: PlayedEncounter) => played.encounter.id !== id;
const linkedRound = (all: readonly PlayedEncounter[], id: string): number | undefined =>
  all.filter(isOther(id)).find(({ state }) => state.linked)?.state.round;
const withState = (all: readonly PlayedEncounter[], id: string, edit: (state: InfluenceState) => Partial<InfluenceState>): PlayedEncounter[] =>
  all.map((played) => (isOther(id)(played) ? played : { ...played, state: { ...played.state, ...edit(played.state) } }));

/** Sets one encounter's round, and every linked one's with it when it is linked. */
function withRound(all: readonly PlayedEncounter[], id: string, next: (round: number) => number): PlayedEncounter[] {
  const target = all.find((played) => played.encounter.id === id);
  if (!target) return [...all];
  const round = next(target.state.round);
  return all.map((played) =>
    played === target || (target.state.linked && played.state.linked) ? { ...played, state: { ...played.state, round } } : played,
  );
}

export const stepRound = (all: readonly PlayedEncounter[], id: string, by: number): PlayedEncounter[] =>
  withRound(all, id, (round) => adjust(round, by, 1));

/** An encounter that links takes the round the others are on; one that unlinks keeps its own. */
export const toggleLink = (all: readonly PlayedEncounter[], id: string): PlayedEncounter[] =>
  withState(all, id, ({ linked, round }) => ({ linked: !linked, round: linked ? round : (linkedRound(all, id) ?? round) }));

export const resetProgress = (all: readonly PlayedEncounter[], id: string): PlayedEncounter[] =>
  withState(withRound(all, id, () => 1), id, ({ linked }) => ({ ...initialState(), linked }));

export const sharesRound = (all: readonly PlayedEncounter[], id: string): boolean =>
  all.some(({ encounter, state }) => encounter.id === id && state.linked) && linkedRound(all, id) !== undefined;

export function withEncounter(all: readonly PlayedEncounter[], encounter: InfluenceEncounter): PlayedEncounter[] {
  if (all.every(isOther(encounter.id))) {
    const state = initialState();
    return [...all, { encounter, state: { ...state, round: linkedRound(all, encounter.id) ?? state.round } }];
  }
  return all.map((played) => (isOther(encounter.id)(played) ? played : { encounter, state: reconcile(played.state, encounter) }));
}

export type IssueKey =
  | 'name'
  | 'noSkills'
  | 'noDiscovery'
  | 'noThresholds'
  | 'dc'
  | 'lore'
  | 'points'
  | 'order'
  | 'thresholdText'
  | 'modifierText'
  | 'change'
  | 'covers';
/** The order in which a new encounter is built: Discover reveals Influence skills, so the skills come first. */
export const STEPS = ['creature', 'skills', 'discovery', 'results', 'modifiers'] as const;
export type Step = (typeof STEPS)[number];

/** `id` names the row at fault, when there is one. */
export interface Issue {
  key: IssueKey;
  step: Step;
  id?: string;
}

/** The editor's tab for each step; the creature's fields sit above the tabs. */
export const STEP_PANE: Record<Step, Pane | null> = {
  creature: null,
  skills: 'checks',
  discovery: 'checks',
  results: 'results',
  modifiers: 'modifiers',
};

const whole = (value: number | null): value is number => Number.isInteger(value) && value! > 0;

export function issues(encounter: InfluenceEncounter): Issue[] {
  const found: Issue[] = [];
  if (!encounter.name.trim()) found.push({ key: 'name', step: 'creature' });
  if (!encounter.skills.length) found.push({ key: 'noSkills', step: 'skills' });
  if (!encounter.discovery.length) found.push({ key: 'noDiscovery', step: 'discovery' });
  for (const step of ['skills', 'discovery'] as const) {
    for (const { id, dc, skill, lore } of encounter[step]) {
      if (!whole(dc)) found.push({ key: 'dc', step, id });
      if (skill === LORE && !lore.trim()) found.push({ key: 'lore', step, id });
    }
  }
  if (!encounter.thresholds.length) found.push({ key: 'noThresholds', step: 'results' });
  encounter.thresholds.forEach(({ id, points, text }, i) => {
    const previous = encounter.thresholds[i - 1]?.points ?? 0;
    if (!whole(points)) found.push({ key: 'points', step: 'results', id });
    else if (points <= previous) found.push({ key: 'order', step: 'results', id });
    if (!text.trim()) found.push({ key: 'thresholdText', step: 'results', id });
  });
  for (const { id, text, dc, covers } of [...encounter.resistances, ...encounter.weaknesses]) {
    if (!text.trim()) found.push({ key: 'modifierText', step: 'modifiers', id });
    if (dc !== 0 && !whole(dc)) found.push({ key: 'change', step: 'modifiers', id });
    if (dc !== 0 && covers?.length === 0) found.push({ key: 'covers', step: 'modifiers', id });
  }
  return found;
}

// The skills with an example hint of their own; a skill that a module adds takes the lore example.
const HINTED = new Set([
  'acrobatics', 'arcana', 'athletics', 'crafting', 'deception', 'diplomacy', 'intimidation', 'medicine', 'nature',
  'occultism', 'perception', 'performance', 'religion', 'society', 'stealth', 'survival', 'thievery',
]);
export const hintKey = (group: CheckGroup, skill: string): string => `hints.${group}.${HINTED.has(skill) ? skill : LORE}`;

/** The track ends at the last threshold, however high the total climbs; with no thresholds it grows with the points. */
export const meterLength = (thresholds: readonly number[], points: number): number => Math.max(0, ...thresholds) || Math.max(points, 1);

/** The meter's steps, split after each threshold so that a line never breaks on the way to one. */
export function meterGroups(thresholds: readonly number[], points: number): number[][] {
  const length = meterLength(thresholds, points);
  const ends = [...new Set([...thresholds, length])].filter((end) => end > 0).sort((a, b) => a - b);
  return ends.map((end, i) => {
    const start = ends[i - 1] ?? 0;
    return Array.from({ length: end - start }, (_, step) => start + step + 1);
  });
}

export const adjust = (value: number, by: number, min: number): number => Math.max(min, value + by);

export const toggled = (keys: readonly string[], key: string): string[] =>
  keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];

const slugify = (text: string): string =>
  text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/** The statistic PF2e rolls: "Heraldry" and "Heraldry Lore" both give "heraldry-lore". */
export function checkSlug({ skill, lore }: Pick<InfluenceCheck, 'skill' | 'lore'>): string {
  return skill === LORE ? `${slugify(lore.replace(/\s*\blore\s*$/i, ''))}-lore` : skill;
}

// The traits of PF2e's own Discover and Influence actions; a secret Discover check rolls blind.
const TRAITS: Record<CheckGroup, string> = { discovery: 'concentrate,secret', skills: 'concentrate,linguistic' };

// PF2e copies an inline check's extra roll options into the roll message, so a roll names the encounter it answers.
const ROLL_OPTION = 'marks-mods:influence';

export function inlineCheck(check: InfluenceCheck, group: CheckGroup, encounterId: string): string {
  const params = [checkSlug(check), `dc:${check.dc}`, 'showDC:all', `traits:${TRAITS[group]}`, `options:${ROLL_OPTION}:${group}:${encounterId}`];
  return `@Check[${params.join('|')}]`;
}

export function rolledCheck(options: readonly string[]): { group: CheckGroup; encounterId: string } | null {
  const [group, encounterId] = options.find((option) => option.startsWith(`${ROLL_OPTION}:`))?.split(':').slice(2) ?? [];
  const known = CHECK_GROUPS.find((name) => name === group);
  return known && encounterId ? { group: known, encounterId } : null;
}

export const DEGREES = ['criticalFailure', 'failure', 'success', 'criticalSuccess'] as const;
export type Degree = (typeof DEGREES)[number];

export const INFLUENCE_GAIN: Record<Degree, number> = { criticalSuccess: 2, success: 1, failure: 0, criticalFailure: -1 };

const GAINED = `${ROLL_OPTION}-gained:`;

/** What a roll already added to the total. PF2e copies a roll's options into its reroll, so the reroll can take it back. */
export const gainedBefore = (options: readonly string[]): number =>
  Number(options.find((option) => option.startsWith(GAINED))?.slice(GAINED.length) ?? 0);

export const withGained = (options: readonly string[], gained: number): string[] => [
  ...options.filter((option) => !option.startsWith(GAINED)),
  ...(gained ? [`${GAINED}${gained}`] : []),
];

/** The total after an Influence roll, and what the roll itself changed; a reroll replaces what the first roll gained. */
export function scoreRoll(points: number, outcome: Degree, before = 0): { to: number; gained: number } {
  const base = Math.max(0, points - before);
  const to = Math.max(0, base + INFLUENCE_GAIN[outcome]);
  return { to, gained: to - base };
}

/** Discover teaches the Influence skill with the lowest DC the party doesn't know yet; a critical success may teach two. */
export function nextSkills({ encounter, state }: PlayedEncounter, count: number): InfluenceCheck[] {
  return shiftedChecks(encounter, state.active)
    .filter((check) => !state.revealed.includes(check.id))
    .sort((a, b) => (a.dc ?? 0) - (b.dc ?? 0))
    .slice(0, count);
}

export const crossedThresholds = (thresholds: readonly InfluenceThreshold[], from: number, to: number): InfluenceThreshold[] =>
  thresholds.filter(({ points }) => points !== null && points > from && points <= to);
