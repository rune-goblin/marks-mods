import { describe, it, expect } from 'vitest';
import { DEGREE } from '@/counteract/rules';
import {
  CHECKS,
  LAYERS,
  KINDS,
  allLayers,
  anchorOf,
  applicableRows,
  appliedBefore,
  basicDamage,
  degreeFromOutcome,
  hasEffect,
  isApplied,
  kindOfSlug,
  lineEnds,
  midpoint,
  nearestCorner,
  nextToCounteract,
  outcomeOf,
  readCardFlag,
  readLayers,
  readKind,
  readMarker,
  saveMarker,
  unrolledRows,
  wallSegments,
} from '@/prismatic/rules';

const { criticalFailure, failure, success, criticalSuccess } = DEGREE;

describe('layers', () => {
  it('runs red to violet with the chromatic wall saves', () => {
    expect(LAYERS).toEqual(['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet']);
    expect(LAYERS.map((layer) => CHECKS[layer].save)).toEqual([
      'reflex',
      'reflex',
      'reflex',
      'fortitude',
      'fortitude',
      'will',
      'will',
    ]);
  });

  it('names a counteracting spell for every layer', () => {
    expect(LAYERS.map((layer) => CHECKS[layer].counter)).toEqual([
      'coneOfCold',
      'gustOfWind',
      'disintegrate',
      'magicPassage',
      'forceBarrage',
      'holyLight',
      'dispelMagic',
    ]);
  });

  it('starts with every layer standing', () => {
    expect(Object.values(allLayers()).every(Boolean)).toBe(true);
  });

  it('reads missing layers as standing and false as counteracted', () => {
    const layers = readLayers({ red: false, orange: 'yes' });
    expect(layers.red).toBe(false);
    expect(layers.orange).toBe(true);
    expect(layers.violet).toBe(true);
    expect(readLayers(null).green).toBe(true);
  });

  it('offers only the outermost standing layer to counteract', () => {
    expect(nextToCounteract(allLayers())).toBe('red');
    expect(nextToCounteract({ ...allLayers(), red: false, orange: false })).toBe('yellow');
    const none = Object.fromEntries(LAYERS.map((layer) => [layer, false])) as ReturnType<typeof allLayers>;
    expect(nextToCounteract(none)).toBeNull();
  });
});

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

describe('outcomeOf', () => {
  it('deals each damage layer its own type', () => {
    expect(outcomeOf('red', failure).damage).toEqual({ amount: 20, type: 'fire' });
    expect(outcomeOf('orange', success).damage).toEqual({ amount: 12, type: 'acid' });
    expect(outcomeOf('yellow', criticalFailure).damage).toEqual({ amount: 60, type: 'electricity' });
    expect(outcomeOf('red', criticalSuccess).damage).toBeNull();
  });

  it('enfeebles on a failed green save only', () => {
    expect(outcomeOf('green', success).effects).toEqual([]);
    expect(outcomeOf('green', success).damage).toEqual({ amount: 5, type: 'poison' });
    const failed = outcomeOf('green', failure);
    expect(failed.damage).toEqual({ amount: 10, type: 'poison' });
    expect(failed.effects[0].condition).toEqual({ slug: 'enfeebled', value: 1 });
    expect(failed.effects[0].duration).toMatchObject({ value: 1, unit: 'minutes' });
    expect(outcomeOf('green', criticalFailure).effects[0].condition).toEqual({ slug: 'enfeebled', value: 1 });
  });

  it('applies petrify from the blue layer', () => {
    expect(hasEffect(outcomeOf('blue', criticalSuccess))).toBe(false);
    expect(outcomeOf('blue', success).effects[0]).toMatchObject({
      condition: { slug: 'slowed', value: 1 },
      duration: { value: 1, unit: 'rounds' },
    });
    expect(outcomeOf('blue', failure).conditions).toEqual([{ slug: 'slowed', value: 1 }]);
    expect(outcomeOf('blue', criticalFailure).conditions).toEqual([{ slug: 'slowed', value: 2 }]);
    expect(outcomeOf('blue', failure).effects[0]).toMatchObject({ key: 'petrifying', condition: null });
  });

  it('applies warp mind from the indigo layer', () => {
    expect(hasEffect(outcomeOf('indigo', criticalSuccess))).toBe(false);
    expect(outcomeOf('indigo', success).effects[0]).toMatchObject({ key: 'befuddled', condition: null });
    expect(outcomeOf('indigo', failure).effects[0]).toMatchObject({
      condition: { slug: 'confused', value: null },
      duration: { value: 1, unit: 'minutes' },
    });
    expect(outcomeOf('indigo', criticalFailure).conditions).toEqual([{ slug: 'confused', value: null }]);
  });

  it('slows on a failed violet save and leaves a critical failure to the GM', () => {
    expect(hasEffect(outcomeOf('violet', success))).toBe(false);
    expect(outcomeOf('violet', failure).effects[0].condition).toEqual({ slug: 'slowed', value: 1 });
    const banished = outcomeOf('violet', criticalFailure);
    expect(banished.manual).toBe(true);
    expect(hasEffect(banished)).toBe(false);
  });

  it('dazzles or blinds from the light', () => {
    expect(hasEffect(outcomeOf('light', criticalSuccess))).toBe(false);
    expect(outcomeOf('light', success).effects[0].condition?.slug).toBe('dazzled');
    expect(outcomeOf('light', failure).effects[0]).toMatchObject({
      condition: { slug: 'blinded' },
      duration: { unit: 'rounds' },
    });
    expect(outcomeOf('light', criticalFailure).effects[0]).toMatchObject({
      condition: { slug: 'blinded' },
      duration: { unit: 'minutes' },
    });
  });
});

describe('lineEnds', () => {
  it('runs along +x at rotation 0', () => {
    expect(lineEnds({ x: 100, y: 50, length: 600, rotation: 0 })).toEqual([
      { x: 100, y: 50 },
      { x: 700, y: 50 },
    ]);
  });

  it('turns clockwise on the canvas', () => {
    const [, end] = lineEnds({ x: 0, y: 0, length: 100, rotation: 90 });
    expect(end.x).toBeCloseTo(0);
    expect(end.y).toBeCloseTo(100);
  });

  it('finds the midpoint', () => {
    expect(midpoint([{ x: 0, y: 0 }, { x: 600, y: 200 }])).toEqual({ x: 300, y: 100 });
  });
});

describe('save marker', () => {
  it('round-trips through roll options', () => {
    const options = ['self:type:character', saveMarker('abc123', 4), 'check:statistic:reflex'];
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

describe('card flag', () => {
  const flag = {
    key: 'abc',
    wall: 'Scene.s.Region.r',
    caster: null,
    spell: null,
    token: 'Scene.s.Token.t',
    actor: 'Actor.a',
    dc: 38,
    rows: [
      { check: 'red', degree: 1, roll: 'm1', applied: null, appliedRoll: null },
      { check: 'blue', degree: null, roll: null, applied: null, appliedRoll: null },
      { check: 'violet', degree: 1, roll: 'm2', applied: 1, appliedRoll: 'm2' },
      { check: 'mauve', degree: 0, roll: 'm3', applied: null, appliedRoll: null },
      { check: 'orange', degree: 3, roll: 'm4', applied: null, appliedRoll: null },
      { check: 'violet', degree: 0, roll: 'm5', applied: null, appliedRoll: null },
      { check: 'green', degree: 0, roll: 'm7', rerolled: true, applied: 2, appliedRoll: 'm6' },
    ],
  };

  it('drops rows with an unknown check', () => {
    const read = readCardFlag(flag);
    expect(read?.rows.map((row) => row.check)).toEqual(['red', 'blue', 'violet', 'orange', 'violet', 'green']);
  });

  it('rejects a flag without its identity', () => {
    expect(readCardFlag({ ...flag, key: undefined })).toBeNull();
    expect(readCardFlag(null)).toBeNull();
  });

  it('skips rows with nothing to apply, such as a critical success or a plane shift', () => {
    const rows = readCardFlag(flag)!.rows;
    expect(unrolledRows(rows)).toEqual([1]);
    expect(applicableRows(rows)).toEqual([0, 5]);
  });

  it('greys out Apply for the roll it applied, and frees it again after a reroll', () => {
    const [, , applied, , , rerolled] = readCardFlag(flag)!.rows;
    expect(isApplied(applied)).toBe(true);
    expect(appliedBefore(applied)).toBeNull();
    expect(isApplied(rerolled)).toBe(false);
    expect(rerolled.rerolled).toBe(true);
    expect(appliedBefore(rerolled)).toBe(success);
  });

  it('reads a card from before rolls were tracked as applied when it was', () => {
    const [row] = readCardFlag({ ...flag, rows: [{ check: 'red', degree: 1, applied: 1 }] })!.rows;
    expect(isApplied(row)).toBe(true);
  });
});

describe('kinds', () => {
  it('casts the wall at rank 8 and the sphere at rank 9', () => {
    expect(KINDS.wall.rank).toBe(8);
    expect(KINDS.sphere.rank).toBe(9);
  });

  it('knows each spell by its slug', () => {
    expect(kindOfSlug('prismatic-wall')).toBe('wall');
    expect(kindOfSlug('prismatic-sphere')).toBe('sphere');
    expect(kindOfSlug('prismatic-spray')).toBeNull();
  });

  it('reads an older flag without a kind as a wall', () => {
    expect(readKind(undefined)).toBe('wall');
    expect(readKind('sphere')).toBe('sphere');
    expect(readCardFlag({ key: 'k', token: 't', actor: 'a', dc: 30, rows: [] })?.kind).toBe('wall');
  });
});

describe('anchorOf', () => {
  it('puts a wall trigger at its midpoint', () => {
    const ends: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 0, y: 0 }, { x: 600, y: 0 }];
    expect(anchorOf({ type: 'line', ends })).toEqual({ x: 300, y: 0 });
  });

  it("puts a sphere trigger on its top edge, clear of the caster's token", () => {
    expect(anchorOf({ type: 'circle', center: { x: 500, y: 500 }, radius: 200 })).toEqual({ x: 500, y: 300 });
  });
});

describe('nearestCorner', () => {
  const space = { x: 100, y: 100, width: 100, height: 100 };

  it.each([
    [{ x: 110, y: 120 }, { x: 100, y: 100 }],
    [{ x: 190, y: 120 }, { x: 200, y: 100 }],
    [{ x: 120, y: 260 }, { x: 100, y: 200 }],
    [{ x: 400, y: 400 }, { x: 200, y: 200 }],
  ])('snaps %o to %o', (point, corner) => {
    expect(nearestCorner(point, space)).toEqual(corner);
  });
});

describe('wallSegments', () => {
  it('gives a wall one segment along its line, in whole pixels', () => {
    const ends: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 0.4, y: 10 }, { x: 600.6, y: 10 }];
    expect(wallSegments({ type: 'line', ends })).toEqual([[0, 10, 601, 10]]);
  });

  it('rings a sphere with closed segments on its edge', () => {
    const segments = wallSegments({ type: 'circle', center: { x: 500, y: 500 }, radius: 200 }, 4);
    expect(segments).toEqual([
      [700, 500, 500, 700],
      [500, 700, 300, 500],
      [300, 500, 500, 300],
      [500, 300, 700, 500],
    ]);
  });
});
