import { MODULE_ID } from '@/constants';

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

export type Placement = 'line' | 'edges' | 'squares';

export type Style =
  /** A physical wall: a dark edge under a coloured core. */
  | { kind: 'solid'; color: number; edge: number }
  /** A 5-foot-thick wall of energy, plants or weather, filling its squares. */
  | { kind: 'band'; color: number; alpha: number }
  /** A thin sheet of light or force. */
  | { kind: 'glow'; color: number; alpha: number };

export interface WallSpec {
  slug: string;
  /** The lang key under `marks-mods.walls`. */
  key: string;
  baseRank: number;
  placement: Placement;
  lengthFeet: number;
  /** A ring is offered as well as a line, at this rank and up. */
  ringFromRank?: number;
  ringRadiusFeet?: number;
  /** Occupies the squares it passes through, rather than the borders between them. */
  thick: boolean;
  senses: WallSenses;
  /** The wall has Hit Points, per section of `sectionFeet` or for the whole wall. */
  defense?(rank: number, material?: string | null): Defense;
  /** The materials the caster chooses between at this rank. */
  materials?(rank: number): string[];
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
  /** PF2e senses that see through a sight-blocking wall at this rank. */
  seeThrough?(rank: number): string[];
  /** Unseen: the GM sees it, and players once the GM reveals one of its tokens. */
  invisible?: boolean;
  style: Style;
  img?: string;
}

const NONE: WallSenses = { move: 'none', sight: 'none', light: 'none', sound: 'none' };
const SOLID: WallSenses = { move: 'normal', sight: 'normal', light: 'normal', sound: 'normal' };
const BLOCKS_MOVE: WallSenses = { ...NONE, move: 'normal' };
const BLOCKS_SIGHT: WallSenses = { ...NONE, sight: 'normal' };

const asset = (name: string) => `modules/${MODULE_ID}/assets/${name}.webp`;
const above = (rank: number, base: number, every = 1) => Math.max(0, Math.floor((rank - base) / every));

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
    img: asset('wall-of-stone'),
  },
  {
    slug: 'wall-of-shrubs',
    key: 'shrubs',
    baseRank: 1,
    placement: 'line',
    lengthFeet: 60,
    ringFromRank: 5,
    ringRadiusFeet: 15,
    thick: true,
    senses: NONE,
    difficult: (rank) => rank >= 3,
    style: { kind: 'band', color: 0x4f7a3a, alpha: 0.55 },
  },
  {
    slug: 'bonewall-bulwark',
    key: 'bonewall',
    baseRank: 3,
    placement: 'line',
    lengthFeet: 10,
    thick: false,
    senses: BLOCKS_MOVE,
    defense: (rank) => ({ ac: 10, hardness: 0, hp: 30 + 10 * above(rank, 3) }),
    style: { kind: 'solid', color: 0xe6dcc3, edge: 0x6b5f4a },
    img: asset('bonewall-bulwark'),
  },
  {
    slug: 'wall-of-radiance',
    key: 'radiance',
    baseRank: 3,
    placement: 'line',
    lengthFeet: 60,
    thick: false,
    senses: NONE,
    style: { kind: 'glow', color: 0xfff1a8, alpha: 0.85 },
  },
  {
    slug: 'wall-of-shadow',
    key: 'shadow',
    baseRank: 3,
    placement: 'line',
    lengthFeet: 60,
    thick: false,
    senses: { ...NONE, sight: 'normal', light: 'normal' },
    seeThrough: (rank) => (rank >= 7 ? ['greater-darkvision'] : ['darkvision', 'greater-darkvision']),
    style: { kind: 'solid', color: 0x17131f, edge: 0x000000 },
  },
  {
    slug: 'wall-of-thorns',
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
    style: { kind: 'band', color: 0x3c5a2a, alpha: 0.75 },
    img: asset('wall-of-thorns'),
  },
  {
    slug: 'wall-of-virtue',
    key: 'virtue',
    baseRank: 3,
    placement: 'line',
    lengthFeet: 60,
    ringFromRank: 3,
    ringRadiusFeet: 10,
    thick: true,
    senses: NONE,
    light: { bright: 20, dim: 40 },
    style: { kind: 'band', color: 0xffe08a, alpha: 0.4 },
  },
  {
    slug: 'wall-of-water',
    key: 'water',
    baseRank: 3,
    placement: 'line',
    lengthFeet: 60,
    thick: true,
    senses: NONE,
    style: { kind: 'band', color: 0x3a7cc8, alpha: 0.5 },
  },
  {
    slug: 'wall-of-wind',
    key: 'wind',
    baseRank: 3,
    placement: 'squares',
    lengthFeet: 60,
    thick: true,
    senses: NONE,
    difficult: () => true,
    style: { kind: 'band', color: 0xd4ecf2, alpha: 0.35 },
  },
  {
    slug: 'wall-of-fire',
    key: 'fire',
    baseRank: 4,
    placement: 'line',
    lengthFeet: 60,
    ringFromRank: 4,
    ringRadiusFeet: 10,
    thick: true,
    senses: NONE,
    style: { kind: 'band', color: 0xff6a1a, alpha: 0.6 },
  },
  {
    slug: 'wall-of-mirrors',
    key: 'mirrors',
    baseRank: 4,
    placement: 'line',
    lengthFeet: 50,
    thick: false,
    senses: BLOCKS_MOVE,
    sectionFeet: 10,
    defense: (rank) => ({ ac: 10, hardness: 10, hp: 40 + 10 * above(rank, 4) }),
    immunities: CRIT_PRECISION,
    style: { kind: 'solid', color: 0xd3deec, edge: 0x5f6d80 },
    img: asset('wall-of-mirrors'),
  },
  {
    slug: 'invisibility-curtain',
    key: 'curtain',
    baseRank: 4,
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
    key: 'chromatic',
    baseRank: 5,
    placement: 'line',
    lengthFeet: 60,
    thick: false,
    senses: BLOCKS_SIGHT,
    light: { bright: 20, dim: 40 },
    style: { kind: 'glow', color: 0xff3b3b, alpha: 0.9 },
  },
  {
    slug: 'wall-of-flesh',
    key: 'flesh',
    baseRank: 5,
    placement: 'line',
    lengthFeet: 30,
    thick: false,
    senses: SOLID,
    sectionFeet: 5,
    defense: (rank) => ({ ac: 10, hardness: 0, hp: 75 + 10 * above(rank, 5, 2) }),
    style: { kind: 'solid', color: 0xa8485a, edge: 0x4a1820 },
    img: asset('wall-of-flesh'),
  },
  {
    slug: 'wall-of-ice',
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
    remains: { tint: 0xbfe4ff, damage: (rank) => `${2 + above(rank, 5, 2)}d6`, meltsInFire: true },
    style: { kind: 'solid', color: 0xc4e8ff, edge: 0x4f86ab },
    img: asset('wall-of-ice'),
  },
  {
    slug: 'wall-of-metal',
    key: 'metal',
    baseRank: 6,
    placement: 'line',
    lengthFeet: 60,
    thick: false,
    senses: SOLID,
    sectionFeet: 10,
    defense: (rank, material) => metalFor(rank, material),
    materials: metalsFor,
    immunities: CRIT_PRECISION,
    traits: ['metal'],
    style: { kind: 'solid', color: 0x959ca5, edge: 0x383d44 },
    img: asset('wall-of-metal'),
  },
  {
    slug: 'interposing-earth',
    key: 'earth',
    baseRank: 1,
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

export function hasHitPoints(spec: WallSpec): spec is WallSpec & { defense(rank: number, material?: string | null): Defense } {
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
