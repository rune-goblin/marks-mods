import { DEGREE, asDegree, type Degree } from '@/counteract/rules';

/** Prismatic sphere functions as a prismatic wall shaped as a 10-foot burst. */
export const KINDS = {
  wall: { slug: 'prismatic-wall', rank: 8, img: 'systems/pf2e/icons/spells/prismatic-wall.webp' },
  sphere: { slug: 'prismatic-sphere', rank: 9, img: 'systems/pf2e/icons/spells/prismatic-sphere.webp' },
} as const;
export type WallKind = keyof typeof KINDS;

export const SPHERE_RADIUS_FEET = 10;
/** Bright light reaches 20 feet from the wall, and dim light the 20 feet past that. */
export const BRIGHT_LIGHT_FEET = 20;
export const DIM_LIGHT_FEET = 40;
export const WALL_LENGTH_FEET = 60;

export function kindOfSlug(slug: string | null | undefined): WallKind | null {
  return (Object.keys(KINDS) as WallKind[]).find((kind) => KINDS[kind].slug === slug) ?? null;
}

export function readKind(value: unknown): WallKind {
  return value === 'sphere' ? 'sphere' : 'wall';
}

/** Outermost first: counteracting must follow this order. */
export const LAYERS = ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet'] as const;
export type LayerId = (typeof LAYERS)[number];
/** The seven layers a creature passing through saves against, plus the light's save on approach. */
export type CheckId = LayerId | 'light';

export type SaveType = 'reflex' | 'fortitude' | 'will';
export type DamageType = 'fire' | 'acid' | 'electricity' | 'poison';
export type ConditionSlug = 'enfeebled' | 'slowed' | 'confused' | 'blinded' | 'dazzled';

export const CONDITION_IDS: Record<ConditionSlug, string> = {
  enfeebled: 'MIRkyAjyBeXivMa7',
  slowed: 'xYTAsEpcJE1Ccni3',
  confused: 'yblD8fOR1J8rDwEQ',
  blinded: 'XgEqL1kFApUbl5Z2',
  dazzled: 'TkIyaNPgTZFBCCuh',
};

export const SPELL_IDS = {
  coneOfCold: '3puDanGfpEt6jK5k',
  gustOfWind: 'g8QqHpv2CWDwmIm1',
  disintegrate: 'r7ihOgKv19eJQnik',
  magicPassage: '115Xp9E38CJENhNS',
  forceBarrage: 'gKKqvLohtrSJj3BM',
  holyLight: 'DyiD239dNS7RIxZE',
  dispelMagic: '9HpwDN4MYQJnW0LG',
  petrify: 'znv4ECL7ZtuiagtA',
  warpMind: '8kJbiBEjMWG4VUjs',
  interplanarTeleport: '5bTt2CvYHPvaR7QQ',
} as const;
export type SpellKey = keyof typeof SPELL_IDS;

export function spellUuid(key: SpellKey): string {
  return `Compendium.pf2e.spells-srd.Item.${SPELL_IDS[key]}`;
}

export function conditionUuid(slug: ConditionSlug): string {
  return `Compendium.pf2e.conditionitems.Item.${CONDITION_IDS[slug]}`;
}

export interface CheckDef {
  id: CheckId;
  save: SaveType;
  basic: boolean;
  damage: { amount: number; type: DamageType } | null;
  color: string;
  /** The spell that counteracts this layer; the light has none of its own. */
  counter: SpellKey | null;
  /** The spell whose effects this layer imposes. */
  imposes: SpellKey | null;
}

// Red to green take a 5th-rank chromatic wall's damage; blue to violet a 7th-rank one's effects.
export const CHECKS: Record<CheckId, CheckDef> = {
  red: {
    id: 'red',
    save: 'reflex',
    basic: true,
    damage: { amount: 20, type: 'fire' },
    color: '#e53935',
    counter: 'coneOfCold',
    imposes: null,
  },
  orange: {
    id: 'orange',
    save: 'reflex',
    basic: true,
    damage: { amount: 25, type: 'acid' },
    color: '#fb8c00',
    counter: 'gustOfWind',
    imposes: null,
  },
  yellow: {
    id: 'yellow',
    save: 'reflex',
    basic: true,
    damage: { amount: 30, type: 'electricity' },
    color: '#fdd835',
    counter: 'disintegrate',
    imposes: null,
  },
  green: {
    id: 'green',
    save: 'fortitude',
    basic: true,
    damage: { amount: 10, type: 'poison' },
    color: '#43a047',
    counter: 'magicPassage',
    imposes: null,
  },
  blue: {
    id: 'blue',
    save: 'fortitude',
    basic: false,
    damage: null,
    color: '#1e88e5',
    counter: 'forceBarrage',
    imposes: 'petrify',
  },
  indigo: {
    id: 'indigo',
    save: 'will',
    basic: false,
    damage: null,
    color: '#3949ab',
    counter: 'holyLight',
    imposes: 'warpMind',
  },
  violet: {
    id: 'violet',
    save: 'will',
    basic: false,
    damage: null,
    color: '#8e24aa',
    counter: 'dispelMagic',
    imposes: 'interplanarTeleport',
  },
  light: {
    id: 'light',
    save: 'will',
    basic: false,
    damage: null,
    color: '#fffde7',
    counter: null,
    imposes: null,
  },
};

export type Layers = Record<LayerId, boolean>;

export function allLayers(): Layers {
  return Object.fromEntries(LAYERS.map((layer) => [layer, true])) as Layers;
}

export function activeLayers(layers: Layers): LayerId[] {
  return LAYERS.filter((layer) => layers[layer]);
}

/** Only the outermost layer still standing can be counteracted. */
export function nextToCounteract(layers: Layers): LayerId | null {
  return activeLayers(layers)[0] ?? null;
}

export function readLayers(value: unknown): Layers {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(LAYERS.map((layer) => [layer, source[layer] !== false])) as Layers;
}

export function isCheckId(value: unknown): value is CheckId {
  return typeof value === 'string' && Object.hasOwn(CHECKS, value);
}

export const DEGREE_KEYS = ['criticalFailure', 'failure', 'success', 'criticalSuccess'] as const;
export type DegreeKey = (typeof DEGREE_KEYS)[number];

export function degreeKey(degree: Degree): DegreeKey {
  return DEGREE_KEYS[degree];
}

export function degreeFromOutcome(value: unknown): Degree | null {
  const index = DEGREE_KEYS.indexOf(value as DegreeKey);
  return index < 0 ? null : asDegree(index);
}

/** A basic save: nothing, half (rounded down), full, or double. */
export function basicDamage(amount: number, degree: Degree): number {
  switch (degree) {
    case DEGREE.criticalSuccess:
      return 0;
    case DEGREE.success:
      return Math.floor(amount / 2);
    case DEGREE.failure:
      return amount;
    case DEGREE.criticalFailure:
      return amount * 2;
  }
}

export type Duration =
  | { value: number; unit: 'rounds' | 'minutes' | 'hours'; expiry: 'turn-start' | 'turn-end' }
  | { value: -1; unit: 'unlimited'; expiry: null };

const ROUND = { value: 1, unit: 'rounds', expiry: 'turn-start' } as const;
const MINUTE = { value: 1, unit: 'minutes', expiry: 'turn-start' } as const;
const UNLIMITED = { value: -1, unit: 'unlimited', expiry: null } as const;

/** An effect item on the creature: it grants `condition` for its duration, or only reminds. */
export interface EffectSpec {
  /** Names the effect's text in `prismatic.effect.<key>`. */
  key: string;
  condition: { slug: ConditionSlug; value: number | null } | null;
  duration: Duration;
}

export interface Outcome {
  damage: { amount: number; type: DamageType } | null;
  effects: EffectSpec[];
  /** Conditions with no duration of their own; they stay until removed. */
  conditions: { slug: ConditionSlug; value: number | null }[];
  /** Something only the GM can resolve, such as a trip to another plane. */
  manual: boolean;
}

const NOTHING: Outcome = { damage: null, effects: [], conditions: [], manual: false };

function outcome(partial: Partial<Outcome>): Outcome {
  return { ...NOTHING, ...partial };
}

export function outcomeOf(id: CheckId, degree: Degree): Outcome {
  const check = CHECKS[id];
  const failed = degree <= DEGREE.failure;
  const critFailed = degree === DEGREE.criticalFailure;
  const damage = check.damage ? { amount: basicDamage(check.damage.amount, degree), type: check.damage.type } : null;
  const dealt = damage && damage.amount > 0 ? damage : null;

  switch (id) {
    case 'red':
    case 'orange':
    case 'yellow':
      return outcome({ damage: dealt });
    case 'green':
      return outcome({
        damage: dealt,
        effects: failed
          ? [{ key: 'enfeebled', condition: { slug: 'enfeebled', value: 1 }, duration: MINUTE }]
          : [],
      });
    case 'blue':
      if (degree === DEGREE.criticalSuccess) return NOTHING;
      if (degree === DEGREE.success) {
        return outcome({ effects: [{ key: 'stiffening', condition: { slug: 'slowed', value: 1 }, duration: ROUND }] });
      }
      return outcome({
        conditions: [{ slug: 'slowed', value: critFailed ? 2 : 1 }],
        effects: [{ key: 'petrifying', condition: null, duration: UNLIMITED }],
      });
    case 'indigo':
      if (degree === DEGREE.criticalSuccess) return NOTHING;
      if (degree === DEGREE.success) {
        return outcome({
          effects: [{ key: 'befuddled', condition: null, duration: { ...ROUND, expiry: 'turn-end' } }],
        });
      }
      if (critFailed) return outcome({ conditions: [{ slug: 'confused', value: null }] });
      return outcome({ effects: [{ key: 'confused', condition: { slug: 'confused', value: null }, duration: MINUTE }] });
    case 'violet':
      if (critFailed) return outcome({ manual: true });
      if (failed) {
        return outcome({ effects: [{ key: 'slowed', condition: { slug: 'slowed', value: 1 }, duration: MINUTE }] });
      }
      return NOTHING;
    case 'light':
      if (critFailed) {
        return outcome({ effects: [{ key: 'blindedLong', condition: { slug: 'blinded', value: null }, duration: MINUTE }] });
      }
      if (failed) {
        return outcome({ effects: [{ key: 'blinded', condition: { slug: 'blinded', value: null }, duration: ROUND }] });
      }
      if (degree === DEGREE.success) {
        return outcome({ effects: [{ key: 'dazzled', condition: { slug: 'dazzled', value: null }, duration: ROUND }] });
      }
      return NOTHING;
  }
}

export function hasEffect(result: Outcome): boolean {
  return !!result.damage || result.effects.length > 0 || result.conditions.length > 0;
}

export interface Point {
  x: number;
  y: number;
}

export interface LineShape {
  x: number;
  y: number;
  length: number;
  rotation: number;
}

/** A region line runs from (x, y) along `rotation` degrees, clockwise from +x on the canvas. */
export function lineEnds(shape: LineShape): [Point, Point] {
  const radians = (shape.rotation * Math.PI) / 180;
  const end = { x: shape.x + shape.length * Math.cos(radians), y: shape.y + shape.length * Math.sin(radians) };
  return [{ x: shape.x, y: shape.y }, end];
}

export function midpoint([a, b]: [Point, Point]): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export type Geometry = { type: 'line'; ends: [Point, Point] } | { type: 'circle'; center: Point; radius: number };

/** Where the GM's trigger sits: a line's midpoint, or a sphere's top edge, clear of the caster's token. */
export function anchorOf(geometry: Geometry): Point {
  if (geometry.type === 'line') return midpoint(geometry.ends);
  return { x: geometry.center.x, y: geometry.center.y - geometry.radius };
}

export const SPHERE_WALL_SIDES = 24;

/** Wall segments as Foundry stores them, [x0, y0, x1, y1] in whole pixels. A sphere becomes a ring. */
export function wallSegments(geometry: Geometry, sides = SPHERE_WALL_SIDES): number[][] {
  if (geometry.type === 'line') {
    const [a, b] = geometry.ends;
    return [[a.x, a.y, b.x, b.y].map(Math.round)];
  }
  const { center, radius } = geometry;
  const points = Array.from({ length: sides }, (_, index) => {
    const angle = (2 * Math.PI * index) / sides;
    return [Math.round(center.x + radius * Math.cos(angle)), Math.round(center.y + radius * Math.sin(angle))];
  });
  return points.map((point, index) => [...point, ...points[(index + 1) % sides]]);
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A sphere is centred on a corner of the caster's space. */
export function nearestCorner(point: Point, space: Rect): Point {
  const x = point.x < space.x + space.width / 2 ? space.x : space.x + space.width;
  const y = point.y < space.y + space.height / 2 ? space.y : space.y + space.height;
  return { x, y };
}

/**
 * The marker a save roll carries in its roll options. PF2e's reroll copies the old message's
 * system flags, these options among them, so the reroll's message carries it too.
 */
const MARKER_PREFIX = 'marks-mods:prismatic:';

export function saveMarker(key: string, row: number): string {
  return `${MARKER_PREFIX}${key}:${row}`;
}

export function readMarker(options: unknown): { key: string; row: number } | null {
  if (!Array.isArray(options)) return null;
  for (const option of options) {
    if (typeof option !== 'string' || !option.startsWith(MARKER_PREFIX)) continue;
    const [key, row] = option.slice(MARKER_PREFIX.length).split(':');
    const index = Number(row);
    if (key && Number.isInteger(index) && index >= 0) return { key, row: index };
  }
  return null;
}

export interface CardRow {
  check: CheckId;
  degree: Degree | null;
  /** The save message the degree came from; a reroll replaces it with a new one. */
  roll: string | null;
  rerolled: boolean;
  /** The degree Apply acted on, and the save message it came from. */
  applied: Degree | null;
  appliedRoll: string | null;
}

export interface CardFlag {
  /** Matches the card to its save rolls. Lowercase, since it rides in a roll option. */
  key: string;
  kind: WallKind;
  wall: string | null;
  caster: string | null;
  spell: string | null;
  token: string;
  actor: string;
  dc: number;
  rows: CardRow[];
}

export function readCardFlag(value: unknown): CardFlag | null {
  if (!value || typeof value !== 'object') return null;
  const flag = value as Partial<CardFlag>;
  if (typeof flag.key !== 'string' || typeof flag.token !== 'string' || typeof flag.actor !== 'string') return null;
  if (typeof flag.dc !== 'number' || !Array.isArray(flag.rows)) return null;
  const text = (field: unknown) => (typeof field === 'string' ? field : null);
  const rows = flag.rows.flatMap((row): CardRow[] =>
    row && isCheckId(row.check)
      ? [
          {
            check: row.check,
            degree: asDegree(row.degree),
            roll: text(row.roll),
            rerolled: row.rerolled === true,
            applied: asDegree(row.applied),
            appliedRoll: text(row.appliedRoll),
          },
        ]
      : [],
  );
  return {
    key: flag.key,
    kind: readKind(flag.kind),
    wall: text(flag.wall),
    caster: text(flag.caster),
    spell: text(flag.spell),
    token: flag.token,
    actor: flag.actor,
    dc: flag.dc,
    rows,
  };
}

/** Applied to the current roll. A reroll after Apply leaves the row ready to apply again. */
export function isApplied(row: CardRow): boolean {
  return row.applied !== null && row.appliedRoll === row.roll;
}

/** A reroll after Apply, whose earlier result is already on the creature. */
export function appliedBefore(row: CardRow): Degree | null {
  return row.applied !== null && !isApplied(row) ? row.applied : null;
}

export function needsApply(row: CardRow): boolean {
  return row.degree !== null && !isApplied(row) && hasEffect(outcomeOf(row.check, row.degree));
}

export function applicableRows(rows: CardRow[]): number[] {
  return rows.flatMap((row, index) => (needsApply(row) ? [index] : []));
}

export function unrolledRows(rows: CardRow[]): number[] {
  return rows.flatMap((row, index) => (row.degree === null ? [index] : []));
}
