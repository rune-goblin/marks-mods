import { DEGREE, asDegree, type Degree } from '@/counteract/rules';

export type SaveType = 'reflex' | 'fortitude' | 'will';

/** What the creature rolls, or what rolls against it. A row with neither lands as it is. */
export type RollSpec =
  | { kind: 'save'; save: SaveType; basic: boolean; /** A circumstance penalty to the save. */ penalty?: number }
  | { kind: 'attack' };

export type ConditionSlug = 'enfeebled' | 'slowed' | 'confused' | 'blinded' | 'dazzled' | 'grabbed' | 'restrained';

export const CONDITION_IDS: Record<ConditionSlug, string> = {
  enfeebled: 'MIRkyAjyBeXivMa7',
  slowed: 'xYTAsEpcJE1Ccni3',
  confused: 'yblD8fOR1J8rDwEQ',
  blinded: 'XgEqL1kFApUbl5Z2',
  dazzled: 'TkIyaNPgTZFBCCuh',
  grabbed: 'kWc1fhmv9LBiTuei',
  restrained: 'VcDeM8A5oI6VqhbM',
};

export function conditionUuid(slug: ConditionSlug): string {
  return `Compendium.pf2e.conditionitems.Item.${CONDITION_IDS[slug]}`;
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
  return Math.floor(amount * basicMultiplier(degree));
}

export function basicMultiplier(degree: Degree): number {
  switch (degree) {
    case DEGREE.criticalSuccess:
      return 0;
    case DEGREE.success:
      return 0.5;
    case DEGREE.failure:
      return 1;
    case DEGREE.criticalFailure:
      return 2;
  }
}

/** A Strike's damage: double on a critical hit, none on a miss. */
export function strikeMultiplier(degree: Degree): number {
  return degree === DEGREE.criticalSuccess ? 2 : degree === DEGREE.success ? 1 : 0;
}

export type Duration =
  | { value: number; unit: 'rounds' | 'minutes' | 'hours'; expiry: 'turn-start' | 'turn-end' }
  | { value: -1; unit: 'unlimited'; expiry: null };

export const ROUND = { value: 1, unit: 'rounds', expiry: 'turn-start' } as const;
export const MINUTE = { value: 1, unit: 'minutes', expiry: 'turn-start' } as const;
export const UNLIMITED = { value: -1, unit: 'unlimited', expiry: null } as const;

/** An effect item on the creature: it grants `condition` for its duration, or only reminds. */
export interface EffectSpec {
  /** Names the effect's text under the source's `effect.<key>`. */
  key: string;
  condition: { slug: ConditionSlug; value: number | null } | null;
  duration: Duration;
}

/** One instance of damage, as PF2e writes it: `4d6` of `fire`. */
export interface DamagePart {
  formula: string;
  type: string;
}

export interface Outcome {
  damage: DamagePart[] | null;
  /** The share of the rolled damage the creature takes, from its save or the attack against it. */
  multiplier: number;
  effects: EffectSpec[];
  /** Conditions with no duration of their own; they stay until removed. */
  conditions: { slug: ConditionSlug; value: number | null }[];
  /** Something only the GM can resolve, named by its text under the source's `outcome.<key>`. */
  manual: string | null;
}

export const NOTHING: Outcome = { damage: null, multiplier: 1, effects: [], conditions: [], manual: null };

export function outcome(partial: Partial<Outcome>): Outcome {
  return { ...NOTHING, ...partial };
}

export function hasEffect(result: Outcome): boolean {
  return (!!result.damage?.length && result.multiplier > 0) || result.effects.length > 0 || result.conditions.length > 0;
}

/** A PF2e damage formula: `4d6[fire]`, or `{1d8[spirit],1d8[vitality]}` for several instances. */
export function damageFormula(parts: DamagePart[]): string {
  const instances = parts.map(({ formula, type }) => `${formula}[${type}]`);
  return instances.length === 1 ? instances[0] : `{${instances.join(',')}}`;
}

/**
 * The marker a roll carries in its roll options. PF2e's reroll copies the old message's system
 * flags, these options among them, so the reroll's message carries it too. Cards from before the
 * save card was shared carry the prismatic prefix.
 */
const MARKER_PREFIX = 'marks-mods:hazard:';
const MARKER_PREFIXES = [MARKER_PREFIX, 'marks-mods:prismatic:'];

export function rowMarker(key: string, row: number): string {
  return `${MARKER_PREFIX}${key}:${row}`;
}

export function readMarker(options: unknown): { key: string; row: number } | null {
  if (!Array.isArray(options)) return null;
  for (const option of options) {
    const prefix = typeof option === 'string' ? MARKER_PREFIXES.find((candidate) => option.startsWith(candidate)) : undefined;
    if (!prefix) continue;
    const [key, row] = (option as string).slice(prefix.length).split(':');
    const index = Number(row);
    if (key && Number.isInteger(index) && index >= 0) return { key, row: index };
  }
  return null;
}

export interface CardRow {
  check: string;
  degree: Degree | null;
  /** The roll message the degree came from; a reroll replaces it with a new one. */
  roll: string | null;
  rerolled: boolean;
  /** The degree Apply acted on, and the roll message it came from. */
  applied: Degree | null;
  appliedRoll: string | null;
}

/** The fields every card holds; each source adds its own. */
export interface CardFlag {
  /** Matches the card to its rolls. Lowercase, since it rides in a roll option. */
  key: string;
  caster: string | null;
  spell: string | null;
  token: string;
  actor: string;
  dc: number | null;
  rows: CardRow[];
}

export function readCardBase(value: unknown, isCheck: (check: string) => boolean): CardFlag | null {
  if (!value || typeof value !== 'object') return null;
  const flag = value as Partial<CardFlag>;
  if (typeof flag.key !== 'string' || typeof flag.token !== 'string' || typeof flag.actor !== 'string') return null;
  if (!Array.isArray(flag.rows)) return null;
  const text = (field: unknown) => (typeof field === 'string' ? field : null);
  const rows = flag.rows.flatMap((row): CardRow[] =>
    row && typeof row.check === 'string' && isCheck(row.check)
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
    caster: text(flag.caster),
    spell: text(flag.spell),
    token: flag.token,
    actor: flag.actor,
    dc: typeof flag.dc === 'number' && flag.dc > 0 ? flag.dc : null,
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

/** `result` is the row's outcome, or null while it waits on its roll. */
export function needsApply(row: CardRow, result: Outcome | null): boolean {
  return !!result && !isApplied(row) && hasEffect(result);
}

export function applicableRows(rows: CardRow[], resultOf: (row: CardRow) => Outcome | null): number[] {
  return rows.flatMap((row, index) => (needsApply(row, resultOf(row)) ? [index] : []));
}

export function unrolledRows(rows: CardRow[], rolls: (row: CardRow) => boolean = () => true): number[] {
  return rows.flatMap((row, index) => (row.degree === null && rolls(row) ? [index] : []));
}
