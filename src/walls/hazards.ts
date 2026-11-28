import { DEGREE, type Degree } from '@/counteract/rules';
import { CHECKS, outcomeOf } from '@/prismatic/rules';
import {
  NOTHING,
  basicMultiplier,
  degreeKey,
  outcome,
  strikeMultiplier,
  type DamagePart,
  type Duration,
  type Outcome,
  type RollSpec,
  type SaveType,
} from '@/shared/hazardRules';
import type { ChromaticColor } from './specs';

/** Something a wall does to a creature that meets it, sent to that creature on a card. */
export interface Hazard {
  id: string;
  /** Names its label and prompt under `walls.hazard.<text>`. */
  text: string;
  roll: RollSpec | null;
  outcome(degree: Degree | null): Outcome;
}

/** What the wall's hazards depend on beyond its rank: the caster's choices, and what it left behind. */
export interface HazardState {
  rank: number;
  color: ChromaticColor | null;
  penalty: boolean;
  choice: string | null;
  /** A destroyed section has left remains. */
  remains: boolean;
}

export function dice(count: number, faces: number, type: string): DamagePart {
  return { formula: `${count}d${faces}`, type };
}

/** Damage with no save. */
export function unsaved(id: string, damage: DamagePart[]): Hazard {
  return { id, text: id, roll: null, outcome: () => outcome({ damage }) };
}

export function basicSave(id: string, save: SaveType, damage: DamagePart[]): Hazard {
  return {
    id,
    text: id,
    roll: { kind: 'save', save, basic: true },
    outcome: (degree) => (degree === null ? NOTHING : outcome({ damage, multiplier: basicMultiplier(degree) })),
  };
}

/** A save whose degrees each have their own result. */
export function saveFor(id: string, save: SaveType, byDegree: (degree: Degree) => Outcome): Hazard {
  return {
    id,
    text: id,
    roll: { kind: 'save', save, basic: false },
    outcome: (degree) => (degree === null ? NOTHING : byDegree(degree)),
  };
}

/** A Strike with the caster's spell attack modifier. */
export function strike(id: string, damage: DamagePart[]): Hazard {
  return {
    id,
    text: id,
    roll: { kind: 'attack' },
    outcome: (degree) => (degree === null ? NOTHING : outcome({ damage, multiplier: strikeMultiplier(degree) })),
  };
}

/** The degree names the GM's note, under `walls.outcome.<id>.<degree>`. */
export function noted(id: string): (degree: Degree) => Outcome {
  return (degree) => outcome({ manual: `${id}.${degreeKey(degree)}` });
}

/**
 * A chromatic wall's colour works as the matching prismatic layer, which takes a 5th-rank wall's
 * damage. At 7th rank each damaging colour deals 10 more, and a wall that rolled an 8 gives its
 * saves a −2 circumstance penalty.
 */
export function chromatic(color: ChromaticColor, rank: number, penalty: boolean): Hazard {
  const { save, basic } = CHECKS[color];
  const extra = rank >= 7 ? 10 : 0;
  return {
    id: color,
    text: 'pass',
    roll: { kind: 'save', save, basic, ...(penalty ? { penalty: -2 } : {}) },
    outcome: (degree) => (degree === null ? NOTHING : outcomeOf(color, degree, extra)),
  };
}

/** Held by a wall of flesh's arms "for 1 round": from the end of the turn it was caught to the end of its next. */
const HELD: Duration = { value: 1, unit: 'rounds', expiry: 'turn-end' };

export function arms(): Hazard {
  return saveFor('arms', 'reflex', (degree) => {
    if (degree === DEGREE.criticalFailure) {
      return outcome({ effects: [{ key: 'restrained', condition: { slug: 'restrained', value: null }, duration: HELD }] });
    }
    if (degree === DEGREE.failure) {
      return outcome({ effects: [{ key: 'grabbed', condition: { slug: 'grabbed', value: null }, duration: HELD }] });
    }
    return NOTHING;
  });
}
