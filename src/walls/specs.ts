import { MODULE_ID } from '@/constants';
import { arms, basicSave, chromatic, dice, noted, saveFor, strike, unsaved, type Hazard, type HazardState } from './hazards';

export type Sense = 'none' | 'normal';

export interface WallSenses {
  move: Sense;
  sight: Sense;
  light: Sense;
  sound: Sense;
}

export interface Defense {
  ac: number;
  hardness: number;
  hp: number;
}

export type Placement = 'line' | 'edges' | 'squares' | 'burst';

export type Style =
  /** A physical wall: a dark edge under a coloured core. */
  | { kind: 'solid'; color: number; edge: number }
  /** A 5-foot-thick wall of energy, plants or weather, filling its squares. */
  | { kind: 'band'; color: number; alpha: number }
  /** A thin sheet of light or force. */
  | { kind: 'glow'; color: number; alpha: number };

export interface WallSpec {
  /** The spell's id in PF2e's spell compendium. */
  spellId: string;
  slug: string;
  /** The lang key under `marks-mods.walls`. */
  key: string;
  baseRank: number;
  placement: Placement;
  /** The wall's length, or a burst's radius. */
  lengthFeet: number;
  /** A burst's surroundings, this far out from it, are the spell's area beyond the burst itself. */
  aroundFeet?: number;
  /** A burst seen from above: its core, a tiling ground for its surroundings, and a sheet of spires strewn over that ground. */
  burstArt?: BurstArt;
  /** Ranks where a fixed heightened entry changes the spell, each described under `<key>.heightened.<rank>`. */
  heightened?: number[];
  /** A ring is offered as well as a line, at this rank and up. */
  ringFromRank?: number;
  ringRadiusFeet?: number;
  /** Occupies the squares it passes through, rather than the borders between them. */
  thick: boolean;
  senses: WallSenses;
  /** The wall has Hit Points, per section of `sectionFeet` or for the whole wall. */
  defense?(rank: number, choice?: string | null): Defense;
  /** What the caster chooses between after placing at this rank: a metal, or a wall of flesh's feature. */
  choices?(rank: number): string[];
  sectionFeet?: number;
  immunities?: string[];
  weaknesses?: { type: string; value: number }[];
  traits?: string[];
  /** The wall's squares are difficult terrain. */
  difficult?(rank: number): boolean;
  /** A destroyed section leaves difficult terrain behind, strewn with chunks of this tint. */
  remains?: {
    tint: number;
    damage?(rank: number): string;
    /** Fire leaves nothing behind, so the GM gets a button to clear what the section left. */
    meltsInFire?: boolean;
  };
  light?: { bright: number; dim: number };
  /** The damage, saves and attacks the wall deals to creatures, which the GM sends on cards. */
  hazards?(state: HazardState): Hazard[];
  /** PF2e senses that see through a sight-blocking wall at this rank. */
  seeThrough?(rank: number): string[];
  /** Unseen: the GM sees it, and players once the GM reveals one of its tokens. */
  invisible?: boolean;
  style: Style;
  /** A painted strip laid along the wall in place of its drawn style, `width` in grid squares. */
  strip?: StripArt;
  img?: string;
  /** Art that shows the caster's choice, in place of `img` and `strip`. */
  art?(choice: string | null): { img: string; strip: StripArt };
}

export interface BurstArt {
  /** Variants of the core; each burst shows one, the same on every client. */
  cores: string[];
  ground: string;
  /** Six sprites, three across and two down. */
  spires: string;
}

export interface StripArt {
  src: string;
  width: number;
}

const NONE: WallSenses = { move: 'none', sight: 'none', light: 'none', sound: 'none' };
const SOLID: WallSenses = { move: 'normal', sight: 'normal', light: 'normal', sound: 'normal' };
const BLOCKS_MOVE: WallSenses = { ...NONE, move: 'normal' };
const BLOCKS_SIGHT: WallSenses = { ...NONE, sight: 'normal' };

const asset = (name: string) => `modules/${MODULE_ID}/assets/${name}.webp`;
const burst = (name: string, cores: number): BurstArt => ({
  cores: Array.from({ length: cores }, (_, index) => `modules/${MODULE_ID}/assets/bursts/${name}-core-${index + 1}.webp`),
  ground: `modules/${MODULE_ID}/assets/bursts/${name}-ground.webp`,
  spires: `modules/${MODULE_ID}/assets/bursts/${name}-spires.webp`,
});
const strip = (name: string, width: number) => ({ src: `modules/${MODULE_ID}/assets/strips/${name}.webp`, width });
const above = (rank: number, base: number, every = 1) => Math.max(0, Math.floor((rank - base) / every));

/** The cold damage dice of the ice a destroyed Wall of Ice section leaves. */
const iceDice = (rank: number) => 2 + above(rank, 5, 2);

export function artOf(spec: WallSpec, choice: string | null): { img?: string; strip?: StripArt } {
  return spec.art?.(choice) ?? { img: spec.img, strip: spec.strip };
}

/** Wall of Flesh grows one of these, chosen when it's cast. */
export const FLESH_FEATURES = ['mouths', 'eyes', 'arms'] as const;

/** The structure statistics of each metal Wall of Metal can be (GM Core, precious materials). */
export const METALS = {
  iron: { hardness: 18, hp: 72 },
  coldIronLow: { hardness: 18, hp: 72 },
  silverStandard: { hardness: 14, hp: 56 },
  silverHigh: { hardness: 20, hp: 80 },
  dawnsilverStandard: { hardness: 18, hp: 72 },
  coldIronStandard: { hardness: 22, hp: 88 },
  dawnsilverHigh: { hardness: 24, hp: 96 },
  coldIronHigh: { hardness: 28, hp: 112 },
  adamantineStandard: { hardness: 28, hp: 112 },
} as const;

export type Metal = keyof typeof METALS;

/** The metals the spell names at a rank: its base list, replaced by each heightened entry in turn. */
export function metalsFor(rank: number): Metal[] {
  if (rank >= 10) return ['coldIronHigh', 'adamantineStandard'];
  if (rank >= 9) return ['dawnsilverHigh'];
  if (rank >= 8) return ['coldIronStandard'];
  if (rank >= 7) return ['silverHigh', 'dawnsilverStandard'];
  return ['iron', 'coldIronLow', 'silverStandard'];
}

/** The caster's chosen metal, or the strongest the rank allows until they choose. */
export function metalFor(rank: number, chosen?: string | null): Defense & { material: Metal } {
  const options = metalsFor(rank);
  const material = options.find((metal) => metal === chosen) ?? options.reduce((best, metal) => (METALS[metal].hp > METALS[best].hp ? metal : best));
  return { ac: 10, ...METALS[material], material };
}

const CRIT_PRECISION = ['critical-hits', 'precision'];

export const SPECS: WallSpec[] = [
  {
    slug: 'wall-of-force',
    spellId: '7Iela4GgVeO3LfAo',
    key: 'force',
    baseRank: 6,
    placement: 'line',
    lengthFeet: 50,
    thick: false,
    senses: BLOCKS_MOVE,
    defense: (rank) => ({ ac: 10, hardness: 30, hp: 60 + 20 * above(rank, 6, 2) }),
    immunities: CRIT_PRECISION,
    traits: ['force'],
    invisible: true,
    style: { kind: 'glow', color: 0x9ad7ff, alpha: 0.55 },
    img: asset('wall-of-force'),
  },
  {
    slug: 'wall-of-stone',
    spellId: 'kOa055FIrO9Smnya',
    key: 'stone',
    baseRank: 5,
    placement: 'edges',
    lengthFeet: 120,
    thick: false,
    senses: SOLID,
    sectionFeet: 10,
    defense: (rank) => ({ ac: 10, hardness: 14, hp: 50 + 15 * above(rank, 5, 2) }),
    immunities: CRIT_PRECISION,
    traits: ['earth'],
    remains: { tint: 0xffffff },
    style: { kind: 'solid', color: 0x8a7f72, edge: 0x3e3730 },
    strip: strip('wall-of-stone', 0.45),
    img: asset('wall-of-stone'),
  },
  {
    slug: 'wall-of-shrubs',
    spellId: 'MMIPT6jfwHfLPkm5',
    key: 'shrubs',
    baseRank: 1,
    heightened: [3, 5],
    placement: 'line',
    lengthFeet: 60,
    ringFromRank: 5,
    ringRadiusFeet: 15,
    thick: true,
    senses: NONE,
    difficult: (rank) => rank >= 3,
    style: { kind: 'band', color: 0x4f7a3a, alpha: 0.55 },
    strip: strip('wall-of-shrubs', 1),
  },
  {
    slug: 'bonewall-bulwark',
    spellId: '11pQoPJpSH2jp7h6',
    key: 'bonewall',
    baseRank: 3,
    placement: 'line',
    lengthFeet: 10,
    thick: false,
    senses: BLOCKS_MOVE,
    defense: (rank) => ({ ac: 10, hardness: 0, hp: 30 + 10 * above(rank, 3) }),
    hazards: ({ rank }) => [strike('limbs', [dice(3 + above(rank, 3), 10, 'bludgeoning')])],
    style: { kind: 'solid', color: 0xe6dcc3, edge: 0x6b5f4a },
    strip: strip('bonewall-bulwark', 0.55),
    img: asset('bonewall-bulwark'),
  },
  {
    slug: 'wall-of-radiance',
    spellId: 'HWrNMQENi9WSGbnF',
    key: 'radiance',
    baseRank: 3,
    heightened: [4],
    placement: 'line',
    lengthFeet: 60,
    thick: false,
    senses: NONE,
    hazards: ({ rank }) => [basicSave('cross', 'fortitude', [dice(rank >= 4 ? 3 : 2, 6, 'fire')])],
    style: { kind: 'glow', color: 0xfff1a8, alpha: 0.85 },
    img: 'icons/magic/light/beam-deflect-path-yellow.webp',
  },
  {
    slug: 'wall-of-shadow',
    spellId: 'DeF63UTmr7rchF60',
    key: 'shadow',
    baseRank: 3,
    heightened: [5, 7],
    placement: 'line',
    lengthFeet: 60,
    thick: false,
    senses: { ...NONE, sight: 'normal', light: 'normal' },
    seeThrough: (rank) => (rank >= 7 ? ['greater-darkvision'] : ['darkvision', 'greater-darkvision']),
    style: { kind: 'solid', color: 0x17131f, edge: 0x000000 },
  },
  {
    slug: 'wall-of-thorns',
    spellId: 'KsWhliKfUs3IpW3c',
    key: 'thorns',
    baseRank: 3,
    placement: 'line',
    lengthFeet: 60,
    thick: true,
    senses: NONE,
    sectionFeet: 10,
    defense: (rank) => ({ ac: 10, hardness: 10, hp: 20 + 5 * above(rank, 3) }),
    immunities: CRIT_PRECISION,
    traits: ['plant', 'wood'],
    difficult: () => true,
    hazards: ({ rank }) => [unsaved('enter', [dice(3 + above(rank, 3), 4, 'piercing')])],
    style: { kind: 'band', color: 0x3c5a2a, alpha: 0.75 },
    strip: strip('wall-of-thorns', 1),
    img: asset('wall-of-thorns'),
  },
  {
    slug: 'wall-of-virtue',
    spellId: 'ZJOQBqkNErZu1QAa',
    key: 'virtue',
    baseRank: 3,
    placement: 'line',
    lengthFeet: 60,
    ringFromRank: 3,
    ringRadiusFeet: 10,
    thick: true,
    senses: NONE,
    light: { bright: 20, dim: 40 },
    hazards: ({ rank }) => {
      const count = 1 + above(rank, 3, 2);
      return [unsaved('crossOrStart', [dice(count, 8, 'spirit'), dice(count, 8, 'vitality')])];
    },
    style: { kind: 'band', color: 0xffe08a, alpha: 0.4 },
    img: 'systems/pf2e/icons/spells/wall-of-virtue.webp',
  },
  {
    slug: 'wall-of-water',
    spellId: 'LNOwaJAkCfsgTKgV',
    key: 'water',
    baseRank: 3,
    placement: 'line',
    lengthFeet: 60,
    thick: true,
    senses: NONE,
    style: { kind: 'band', color: 0x3a7cc8, alpha: 0.5 },
    strip: strip('wall-of-water', 1),
  },
  {
    slug: 'wall-of-wind',
    spellId: 'it4ZsAi6XgvGcodc',
    key: 'wind',
    baseRank: 3,
    placement: 'squares',
    lengthFeet: 60,
    thick: true,
    senses: NONE,
    difficult: () => true,
    hazards: () => [saveFor('fly', 'fortitude', noted('fly'))],
    style: { kind: 'band', color: 0xd4ecf2, alpha: 0.35 },
    img: 'icons/magic/air/fog-gas-smoke-swirling-white.webp',
  },
  {
    slug: 'garden-of-stone',
    spellId: 'YZiPAxdZFYXu6BvA',
    key: 'garden',
    baseRank: 3,
    placement: 'burst',
    lengthFeet: 10,
    aroundFeet: 20,
    thick: true,
    senses: SOLID,
    defense: (rank) => ({ ac: 10, hardness: 5, hp: 30 + 10 * above(rank, 3) }),
    traits: ['earth'],
    difficult: () => true,
    hazards: ({ rank }) => [basicSave('rise', 'reflex', [dice(3 + above(rank, 3), 10, 'piercing')])],
    style: { kind: 'solid', color: 0x8f8373, edge: 0x3e3730 },
    burstArt: burst('garden-of-stone', 3),
    img: asset('garden-of-stone'),
  },
  {
    slug: 'wall-of-fire',
    spellId: 'IarZrgCeaiUqOuRu',
    key: 'fire',
    baseRank: 4,
    placement: 'line',
    lengthFeet: 60,
    ringFromRank: 4,
    ringRadiusFeet: 10,
    thick: true,
    senses: NONE,
    hazards: ({ rank }) => [unsaved('crossOrStart', [dice(4 + above(rank, 4), 6, 'fire')])],
    style: { kind: 'band', color: 0xff6a1a, alpha: 0.6 },
    strip: strip('wall-of-fire', 1),
    img: 'icons/magic/fire/flame-burning-campfire-rocks.webp',
  },
  {
    slug: 'wall-of-mirrors',
    spellId: 'eONVFSbBiqaDLGey',
    key: 'mirrors',
    baseRank: 4,
    placement: 'line',
    lengthFeet: 50,
    thick: false,
    senses: BLOCKS_MOVE,
    sectionFeet: 10,
    defense: (rank) => ({ ac: 10, hardness: 10, hp: 40 + 10 * above(rank, 4) }),
    immunities: CRIT_PRECISION,
    hazards: () => [basicSave('strike', 'will', [dice(4, 4, 'mental')])],
    style: { kind: 'solid', color: 0xd3deec, edge: 0x5f6d80 },
    img: asset('wall-of-mirrors'),
  },
  {
    slug: 'invisibility-curtain',
    spellId: 'a8xXWCQhIR7o6IvP',
    key: 'curtain',
    baseRank: 4,
    heightened: [7],
    placement: 'line',
    lengthFeet: 60,
    ringFromRank: 4,
    ringRadiusFeet: 10,
    thick: false,
    senses: NONE,
    invisible: true,
    style: { kind: 'glow', color: 0xcdbcff, alpha: 0.5 },
  },
  {
    slug: 'chromatic-wall',
    spellId: 'forsqeofEszBNtLq',
    key: 'chromatic',
    baseRank: 5,
    heightened: [7],
    placement: 'line',
    lengthFeet: 60,
    thick: false,
    senses: BLOCKS_SIGHT,
    light: { bright: 20, dim: 40 },
    hazards: ({ rank, color, penalty }) => (color ? [chromatic(color, rank, penalty)] : []),
    style: { kind: 'glow', color: 0xff3b3b, alpha: 0.9 },
    img: 'systems/pf2e/icons/spells/chromatic-wall.webp',
  },
  {
    slug: 'wall-of-flesh',
    spellId: 'ZLLY6ThJXCCrO0rL',
    key: 'flesh',
    baseRank: 5,
    placement: 'line',
    lengthFeet: 30,
    thick: false,
    senses: SOLID,
    sectionFeet: 5,
    defense: (rank) => ({ ac: 10, hardness: 0, hp: 75 + 10 * above(rank, 5, 2) }),
    choices: () => [...FLESH_FEATURES],
    hazards: ({ rank, choice }) => {
      if (choice === 'mouths') return [strike('mouths', [dice(1 + Math.ceil((rank - 4) / 2), 6, 'piercing')])];
      return choice === 'arms' ? [arms()] : [];
    },
    style: { kind: 'solid', color: 0xa8485a, edge: 0x4a1820 },
    strip: strip('wall-of-flesh-arms', 0.65),
    img: asset('wall-of-flesh-arms'),
    art: (choice) => {
      // The wall shows arms until the caster chooses.
      const feature = FLESH_FEATURES.find((option) => option === choice) ?? 'arms';
      return { img: asset(`wall-of-flesh-${feature}`), strip: strip(`wall-of-flesh-${feature}`, 0.65) };
    },
  },
  {
    slug: 'wall-of-ice',
    spellId: 'R5FHRv7VqyRnxg2t',
    key: 'ice',
    baseRank: 5,
    placement: 'line',
    lengthFeet: 60,
    ringFromRank: 5,
    ringRadiusFeet: 10,
    thick: false,
    senses: SOLID,
    sectionFeet: 10,
    defense: (rank) => ({ ac: 10, hardness: 10, hp: 40 + 10 * above(rank, 5, 2) }),
    immunities: ['critical-hits', 'cold', 'precision'],
    weaknesses: [{ type: 'fire', value: 15 }],
    traits: ['cold', 'water'],
    remains: { tint: 0xbfe4ff, damage: (rank) => `${iceDice(rank)}d6`, meltsInFire: true },
    hazards: ({ rank, remains }) => (remains ? [unsaved('remains', [dice(iceDice(rank), 6, 'cold')])] : []),
    style: { kind: 'solid', color: 0xc4e8ff, edge: 0x4f86ab },
    strip: strip('wall-of-ice', 0.45),
    img: asset('wall-of-ice'),
  },
  {
    slug: 'wall-of-metal',
    spellId: 'CB5TlGv5ZghtMifi',
    key: 'metal',
    baseRank: 6,
    heightened: [7, 8, 9, 10],
    placement: 'line',
    lengthFeet: 60,
    thick: false,
    senses: SOLID,
    sectionFeet: 10,
    defense: (rank, choice) => metalFor(rank, choice),
    choices: metalsFor,
    immunities: CRIT_PRECISION,
    traits: ['metal'],
    style: { kind: 'solid', color: 0x959ca5, edge: 0x383d44 },
    strip: strip('wall-of-metal', 0.3),
    img: asset('wall-of-metal'),
  },
  {
    slug: 'interposing-earth',
    spellId: 'HokKyQl5g655xx9U',
    key: 'earth',
    baseRank: 1,
    heightened: [4],
    placement: 'edges',
    lengthFeet: 5,
    thick: false,
    senses: BLOCKS_MOVE,
    defense: (rank) => (rank >= 4 ? { ac: 5, hardness: 8, hp: 20 } : { ac: 5, hardness: 2, hp: 5 }),
    traits: ['earth'],
    style: { kind: 'solid', color: 0x8a6a44, edge: 0x45311d },
    img: asset('interposing-earth'),
  },
];

const BY_SLUG = new Map(SPECS.map((spec) => [spec.slug, spec]));

export function specFor(slug: string | null | undefined): WallSpec | null {
  return (slug && BY_SLUG.get(slug)) || null;
}

export function hasHitPoints(spec: WallSpec): spec is WallSpec & { defense(rank: number, choice?: string | null): Defense } {
  return !!spec.defense;
}

export function rankOf(spec: WallSpec, rank: number | null | undefined): number {
  return Math.max(spec.baseRank, typeof rank === 'number' && Number.isFinite(rank) ? Math.floor(rank) : spec.baseRank);
}

/** The hazard level whose counteract rank, half the level rounded up, matches the spell's rank. */
export function levelForRank(rank: number): number {
  return Math.max(1, rank * 2 - 1);
}

export const CHROMATIC_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet'] as const;
export type ChromaticColor = (typeof CHROMATIC_COLORS)[number];

export const CHROMATIC_HEX: Record<ChromaticColor, number> = {
  red: 0xff3b3b,
  orange: 0xff8a1f,
  yellow: 0xffe03a,
  green: 0x3fd16a,
  blue: 0x3a7dff,
  indigo: 0x5b3fd1,
  violet: 0xb04ce0,
};

/** 1d4 picks the colour; from 7th rank 1d8, where an 8 rerolls and the wall's saves take a −2 penalty. */
export function chromaticColor(rank: number, roll: (faces: number) => number): { color: ChromaticColor; penalty: boolean } {
  if (rank < 7) return { color: CHROMATIC_COLORS[roll(4) - 1], penalty: false };
  const first = roll(8);
  if (first <= 7) return { color: CHROMATIC_COLORS[first - 1], penalty: false };
  return { color: CHROMATIC_COLORS[roll(7) - 1], penalty: true };
}
