import { describe, it, expect } from 'vitest';
import { DEGREE } from '@/counteract/rules';
import {
  applicableRows,
  basicDamage,
  basicMultiplier,
  damageFormula,
  degreeFromOutcome,
  hasEffect,
  isApplied,
  outcome,
  readCardBase,
  readMarker,
  rowMarker,
  strikeMultiplier,
  unrolledRows,
} from '@/shared/hazardRules';

const { criticalFailure, failure, success, criticalSuccess } = DEGREE;

describe('basicDamage', () => {
  it.each([
    [criticalSuccess, 0],
    [success, 12],
    [failure, 25],
    [criticalFailure, 50],
  ])('degree %i of 25 deals %i', (degree, amount) => {
    expect(basicDamage(25, degree)).toBe(amount);
  });
});

describe('row marker', () => {
  it('round-trips through roll options', () => {
    const options = ['self:type:character', rowMarker('abc123', 4), 'check:statistic:reflex'];
    expect(readMarker(options)).toEqual({ key: 'abc123', row: 4 });
  });

  it('ignores options without a marker', () => {
    expect(readMarker(['check:statistic:will'])).toBeNull();
    expect(readMarker(null)).toBeNull();
    expect(readMarker(['marks-mods:prismatic:abc:x'])).toBeNull();
  });
});

describe('degreeFromOutcome', () => {
  it('maps PF2e outcome strings', () => {
    expect(degreeFromOutcome('criticalFailure')).toBe(criticalFailure);
    expect(degreeFromOutcome('success')).toBe(success);
    expect(degreeFromOutcome('bogus')).toBeNull();
  });
});

describe('damage multipliers', () => {
  it('halves, keeps or doubles damage for a basic save', () => {
    expect([criticalSuccess, success, failure, criticalFailure].map(basicMultiplier)).toEqual([0, 0.5, 1, 2]);
  });

  it('doubles a critical hit and drops a miss', () => {
    expect([criticalSuccess, success, failure, criticalFailure].map(strikeMultiplier)).toEqual([2, 1, 0, 0]);
  });

  it('has no effect once the multiplier leaves no damage', () => {
    const damage = [{ formula: '4d6', type: 'fire' }];
    expect(hasEffect(outcome({ damage, multiplier: 0 }))).toBe(false);
    expect(hasEffect(outcome({ damage, multiplier: 0.5 }))).toBe(true);
  });
});

describe('damageFormula', () => {
  it('writes one instance plainly and several as a group', () => {
    expect(damageFormula([{ formula: '4d6', type: 'fire' }])).toBe('4d6[fire]');
    expect(
      damageFormula([
        { formula: '2d8', type: 'spirit' },
        { formula: '2d8', type: 'vitality' },
      ]),
    ).toBe('{2d8[spirit],2d8[vitality]}');
  });
});

describe('card rows', () => {
  const base = { key: 'k', token: 'Scene.s.Token.t', actor: 'Actor.a', caster: null, spell: null, dc: 20 };

  it('keeps rows whose check the source knows', () => {
    const flag = readCardBase({ ...base, rows: [{ check: 'fire' }, { check: 'mauve' }] }, (check) => check === 'fire');
    expect(flag?.rows.map((row) => row.check)).toEqual(['fire']);
  });

  it('reads a card without a DC, for rows that need none', () => {
    expect(readCardBase({ ...base, dc: undefined, rows: [] }, () => true)?.dc).toBeNull();
  });

  it('leaves a row without a roll out of Roll all, and ready to apply until applied', () => {
    const flag = readCardBase({ ...base, rows: [{ check: 'burn' }, { check: 'save' }] }, () => true)!;
    const burn = outcome({ damage: [{ formula: '4d6', type: 'fire' }] });
    expect(unrolledRows(flag.rows, (row) => row.check === 'save')).toEqual([1]);
    expect(applicableRows(flag.rows, (row) => (row.check === 'burn' ? burn : null))).toEqual([0]);
    const applied = { ...flag.rows[0], applied: failure };
    expect(isApplied(applied)).toBe(true);
    expect(applicableRows([applied], () => burn)).toEqual([]);
  });
});
