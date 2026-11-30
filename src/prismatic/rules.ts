import { DEGREE, type Degree } from '@/counteract/rules';
import { pf2eSpellUuid } from '@/shared/spells';
import {
  MINUTE,
  NOTHING,
  ROUND,
  UNLIMITED,
  applicableRows as rowsToApply,
  basicDamage,
  isApplied,
  needsApply as rowNeedsApply,
  outcome,
  readCardBase,
  unrolledRows as rowsToRoll,
  type CardFlag as BaseCardFlag,
  type CardRow as BaseCardRow,
  type Outcome,
  type SaveType,
} from '@/shared/hazardRules';

/** Prismatic sphere functions as a prismatic wall shaped as a 10-foot burst. */
export const KINDS = {
  wall: { slug: 'prismatic-wall', spellId: 'iL6TujgTCtRRa0Y0', rank: 8, img: 'systems/pf2e/icons/spells/prismatic-wall.webp' },
  sphere: { slug: 'prismatic-sphere', spellId: 'PngDCmU0MXZkbu0v', rank: 9, img: 'systems/pf2e/icons/spells/prismatic-sphere.webp' },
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

export type DamageType = 'fire' | 'acid' | 'electricity' | 'poison';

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
  return pf2eSpellUuid(SPELL_IDS[key]);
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

/** `extra` is the damage a 7th-rank chromatic wall adds to each damaging colour. */
export function outcomeOf(id: CheckId, degree: Degree, extra = 0): Outcome {
  const check = CHECKS[id];
  const failed = degree <= DEGREE.failure;
  const critFailed = degree === DEGREE.criticalFailure;
  const amount = check.damage ? basicDamage(check.damage.amount + extra, degree) : 0;
  const dealt = check.damage && amount > 0 ? [{ formula: String(amount), type: check.damage.type }] : null;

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
      if (critFailed) return outcome({ manual: 'planeShift' });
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

export type CardRow = BaseCardRow & { check: CheckId };

export interface CardFlag extends BaseCardFlag {
  kind: WallKind;
  wall: string | null;
  dc: number;
  rows: CardRow[];
}

export function readCardFlag(value: unknown): CardFlag | null {
  const base = readCardBase(value, isCheckId);
  if (!base || base.dc === null) return null;
  const flag = value as Partial<CardFlag>;
  return {
    ...base,
    dc: base.dc,
    rows: base.rows as CardRow[],
    kind: readKind(flag.kind),
    wall: typeof flag.wall === 'string' ? flag.wall : null,
  };
}

function resultOf(row: BaseCardRow): Outcome | null {
  return row.degree === null || !isCheckId(row.check) ? null : outcomeOf(row.check, row.degree);
}

export function needsApply(row: CardRow): boolean {
  return rowNeedsApply(row, resultOf(row));
}

export function applicableRows(rows: CardRow[]): number[] {
  return rowsToApply(rows, resultOf);
}

export function unrolledRows(rows: CardRow[]): number[] {
  return rowsToRoll(rows);
}

export { isApplied };
