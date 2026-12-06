import { existsSync, readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  capSteps,
  cellsOf,
  fittedRepeat,
  gridSteps,
  inCircle,
  joinLines,
  joinRuns,
  lineBetween,
  lineEnds,
  lightOverlap,
  nearestOpen,
  overlapAlpha,
  pathLength,
  pointsAlong,
  ringPath,
  routeTo,
  runMidpoint,
  samePoint,
  scatterAlong,
  scatterRing,
  sectionCount,
  sectionsOf,
  segmentsOf,
  splitPath,
  squaresBeside,
  stripMesh,
} from '@/walls/rules';
import { DEGREE } from '@/counteract/rules';
import type { HazardState } from '@/walls/hazards';
import { SPECS, artOf, chromaticColor, hasHitPoints, levelForRank, metalFor, metalsFor, rankOf, specFor } from '@/walls/specs';

const S = 100;
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => samePoint(a, b, 1e-6);

const lang = JSON.parse(readFileSync(new URL('../../../lang/en.json', import.meta.url), 'utf8'))['marks-mods'].walls;

describe('spec table', () => {
  it('marks breakpoints above the base rank, each with a description', () => {
    for (const spec of SPECS) {
      for (const rank of spec.heightened ?? []) {
        expect(rank, spec.slug).toBeGreaterThan(spec.baseRank);
        expect(rank, spec.slug).toBeLessThanOrEqual(10);
        expect(lang[spec.key]?.heightened?.[rank], `${spec.slug} ${rank}`).toEqual(expect.any(String));
      }
    }
  });

  it('lists each spell once', () => {
    expect(new Set(SPECS.map((spec) => spec.slug)).size).toBe(SPECS.length);
    expect(new Set(SPECS.map((spec) => spec.key)).size).toBe(SPECS.length);
  });

  it('gives every wall with Hit Points an icon', () => {
    for (const spec of SPECS.filter(hasHitPoints)) expect(spec.img, spec.slug).toMatch(/assets\/.+\.webp$/);
  });

  it('never casts a wall below its spell rank', () => {
    expect(rankOf(specFor('wall-of-ice')!, 3)).toBe(5);
    expect(rankOf(specFor('wall-of-ice')!, 8)).toBe(8);
    expect(rankOf(specFor('wall-of-ice')!, undefined)).toBe(5);
  });

  it('gives a hazard level whose counteract rank is the spell rank', () => {
    for (const rank of [1, 3, 5, 6, 10]) expect(Math.ceil(levelForRank(rank) / 2)).toBe(rank);
  });
});

describe('Hit Points by rank', () => {
  const hp = (slug: string, rank: number) => specFor(slug)!.defense!(rank).hp;

  it.each([
    ['wall-of-force', 6, 60],
    ['wall-of-force', 7, 60],
    ['wall-of-force', 8, 80],
    ['wall-of-force', 10, 100],
    ['wall-of-stone', 5, 50],
    ['wall-of-stone', 7, 65],
    ['wall-of-stone', 9, 80],
    ['wall-of-thorns', 3, 20],
    ['wall-of-thorns', 5, 30],
    ['wall-of-mirrors', 4, 40],
    ['wall-of-mirrors', 6, 60],
    ['wall-of-flesh', 5, 75],
    ['wall-of-flesh', 6, 75],
    ['wall-of-flesh', 7, 85],
    ['wall-of-ice', 5, 40],
    ['wall-of-ice', 7, 50],
    ['bonewall-bulwark', 3, 30],
    ['bonewall-bulwark', 5, 50],
    ['interposing-earth', 1, 5],
    ['interposing-earth', 4, 20],
    ['garden-of-stone', 3, 30],
    ['garden-of-stone', 5, 50],
  ])('%s at rank %i has %i Hit Points per section', (slug, rank, expected) => {
    expect(hp(slug, rank)).toBe(expected);
  });

  it.each([
    [6, 18, 72],
    [7, 20, 80],
    [8, 22, 88],
    [9, 24, 96],
    [10, 28, 112],
  ])('wall of metal at rank %i defaults to its strongest metal, Hardness %i and %i Hit Points', (rank, hardness, points) => {
    expect(metalFor(rank)).toMatchObject({ hardness, hp: points });
  });

  it('offers the metals the spell names at each rank', () => {
    expect(metalsFor(6)).toEqual(['iron', 'coldIronLow', 'silverStandard']);
    expect(metalsFor(7)).toEqual(['silverHigh', 'dawnsilverStandard']);
    expect(metalsFor(8)).toEqual(['coldIronStandard']);
    expect(metalsFor(10)).toEqual(['coldIronHigh', 'adamantineStandard']);
  });

  it('takes the chosen metal, and ignores one the rank does not allow', () => {
    expect(metalFor(6, 'silverStandard')).toMatchObject({ material: 'silverStandard', hardness: 14, hp: 56 });
    expect(metalFor(6, 'adamantineStandard')).toMatchObject({ material: 'iron', hardness: 18, hp: 72 });
  });
});

describe('Wall of Shadow', () => {
  const seeThrough = (rank: number) => specFor('wall-of-shadow')!.seeThrough!(rank);

  it('blocks light and sight', () => {
    expect(specFor('wall-of-shadow')!.senses).toMatchObject({ sight: 'normal', light: 'normal', move: 'none' });
  });

  it.each([3, 4, 5, 6])('lets darkvision see through at rank %i', (rank) => {
    expect(seeThrough(rank)).toEqual(['darkvision', 'greater-darkvision']);
  });

  it.each([7, 10])('lets only greater darkvision see through at rank %i', (rank) => {
    expect(seeThrough(rank)).toEqual(['greater-darkvision']);
  });
});

describe('chromaticColor', () => {
  it('rolls a d4 below 7th rank', () => {
    expect(chromaticColor(5, () => 3)).toEqual({ color: 'yellow', penalty: false });
  });

  it('rolls a d8 from 7th rank and rerolls an 8 with a penalty', () => {
    expect(chromaticColor(7, () => 6)).toEqual({ color: 'indigo', penalty: false });
    const rolls = [8, 2];
    expect(chromaticColor(7, () => rolls.shift()!)).toEqual({ color: 'orange', penalty: true });
  });
});

describe('sections', () => {
  const line = { points: [{ x: 0, y: 0 }, { x: 1200, y: 0 }], closed: false };

  it('cuts a 60-foot line into six 10-foot sections', () => {
    const sections = sectionsOf(line, 200);
    expect(sections).toHaveLength(6);
    expect(sections[0]).toEqual([{ x: 0, y: 0 }, { x: 200, y: 0 }]);
    expect(sections[5].at(-1)).toEqual({ x: 1200, y: 0 });
  });

  it('keeps a wall without sections whole', () => {
    expect(sectionsOf(line, null)).toEqual([line.points]);
  });

  it('rounds a sliver of a section into the rest', () => {
    expect(sectionCount(1205, 200)).toBe(6);
    expect(sectionCount(1100, 200)).toBe(6);
    expect(sectionCount(50, 200)).toBe(1);
  });

  it('keeps the corners of a bent path inside the section that turns them', () => {
    const bent = { points: [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 100 }], closed: false };
    const [first, second] = splitPath(bent, 2);
    expect(first).toEqual([{ x: 0, y: 0 }, { x: 200, y: 0 }]);
    expect(second).toEqual([{ x: 200, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 100 }]);
  });

  it('closes a ring', () => {
    const ring = ringPath({ x: 0, y: 0 }, 200, 4);
    const [run] = splitPath(ring, 1);
    expect(near(run[0], run.at(-1)!)).toBe(true);
    expect(pathLength(ring)).toBeCloseTo(4 * Math.SQRT2 * 200);
  });

  it('centres a token halfway along its section', () => {
    expect(runMidpoint([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }])).toEqual({ x: 100, y: 0 });
  });

  it('spaces lights evenly along a run, ends included', () => {
    const points = pointsAlong([{ x: 0, y: 0 }, { x: 600, y: 0 }], 200);
    expect(points.map((point) => point.x)).toEqual([0, 200, 400, 600]);
  });

  it('counts the lights that reach a point beside the wall', () => {
    expect(lightOverlap(7, 40, 10)).toBe(7);
    expect(lightOverlap(13, 40, 10)).toBe(9);
    expect(lightOverlap(0, 40, 10)).toBe(1);
  });

  it('shares one light’s tint among the lights that overlap', () => {
    const share = overlapAlpha(0.35, 9);
    expect(1 - (1 - share) ** 9).toBeCloseTo(0.35, 6);
    expect(overlapAlpha(0.35, 1)).toBe(0.35);
  });
});

describe('segmentsOf', () => {
  it('joins legs that run straight on and splits at a bend', () => {
    expect(segmentsOf([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }])).toEqual([
      [0, 0, 200, 0],
      [200, 0, 200, 100],
    ]);
  });

  it('keeps a diagonal line whole', () => {
    expect(segmentsOf([{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 100 }])).toEqual([[0, 0, 100, 100]]);
  });
});

describe('region lines', () => {
  it('turns a line between two points back into those points', () => {
    const [a, b] = lineEnds(lineBetween({ x: 10, y: 20 }, { x: 110, y: 120 }));
    expect(near(a, { x: 10, y: 20 })).toBe(true);
    expect(near(b, { x: 110, y: 120 })).toBe(true);
  });

  it('joins lines laid end to end into one path', () => {
    const path = joinLines([lineBetween({ x: 0, y: 0 }, { x: 100, y: 0 }), lineBetween({ x: 100, y: 0 }, { x: 100, y: 100 })]);
    expect(path.points).toHaveLength(3);
    expect(near(path.points[2], { x: 100, y: 100 })).toBe(true);
  });
});

describe('drawn paths', () => {
  it('goes straight to a point in line, otherwise across and then up or down', () => {
    expect(routeTo({ x: 0, y: 0 }, { x: 300, y: 0 })).toEqual([{ x: 300, y: 0 }]);
    expect(routeTo({ x: 0, y: 0 }, { x: 200, y: 300 })).toEqual([{ x: 200, y: 0 }, { x: 200, y: 300 }]);
  });

  it('breaks a path into grid steps, backwards as well as forwards', () => {
    expect(gridSteps([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }], S)).toHaveLength(3);
    expect(gridSteps([{ x: 200, y: 0 }, { x: 0, y: 0 }], S)).toHaveLength(2);
  });

  it('cuts the path at the wall’s maximum length', () => {
    expect(capSteps([{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }], S, 4)).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 100 },
    ]);
  });

  it('lists each square of a path through square centres once', () => {
    const cells = cellsOf([{ x: 50, y: 50 }, { x: 250, y: 50 }, { x: 250, y: 150 }, { x: 250, y: 50 }], S);
    expect(cells).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
    ]);
  });

  it('finds the squares on both sides of a wall along square borders', () => {
    expect(squaresBeside([{ x: 0, y: 0 }, { x: 200, y: 0 }], S)).toEqual([
      { x: 0, y: -100 },
      { x: 0, y: 0 },
      { x: 100, y: -100 },
      { x: 100, y: 0 },
    ]);
    expect(squaresBeside([{ x: 300, y: 100 }, { x: 300, y: 200 }], S)).toEqual([
      { x: 200, y: 100 },
      { x: 300, y: 100 },
    ]);
  });
});

describe('scatterAlong', () => {
  const run = [{ x: 0, y: 0 }, { x: 200, y: 0 }];

  it('scatters the same way for the same pile', () => {
    expect(scatterAlong(run, 2 * S, S, 'pile-1')).toEqual(scatterAlong(run, 2 * S, S, 'pile-1'));
    expect(scatterAlong(run, 2 * S, S, 'pile-1')).not.toEqual(scatterAlong(run, 2 * S, S, 'pile-2'));
  });

  it('keeps every chunk small and within the band', () => {
    const chunks = scatterAlong(run, 2 * S, S, 'pile-1');
    expect(chunks).toHaveLength(2 * 14 + 4 * 18);
    for (const chunk of chunks) {
      expect(chunk.size).toBeLessThan(S * 0.3);
      expect(chunk.x).toBeGreaterThanOrEqual(0);
      expect(chunk.x).toBeLessThanOrEqual(200);
      expect(Math.abs(chunk.y)).toBeLessThanOrEqual(S);
    }
  });

  it('puts the larger chunks near the line', () => {
    const chunks = scatterAlong(run, 2 * S, S, 'pile-1', 100, 100);
    const mean = (list: typeof chunks) => list.reduce((sum, chunk) => sum + chunk.size, 0) / list.length;
    expect(mean(chunks.filter((chunk) => Math.abs(chunk.y) < S * 0.2))).toBeGreaterThan(
      mean(chunks.filter((chunk) => Math.abs(chunk.y) > S * 0.6)),
    );
  });
});

describe('textured strips', () => {
  const corners = (mesh: { vertices: number[]; uvs: number[] }) =>
    Array.from({ length: mesh.vertices.length / 2 }, (_, i) => ({
      x: mesh.vertices[i * 2],
      y: mesh.vertices[i * 2 + 1],
      u: mesh.uvs[i * 2],
      v: mesh.uvs[i * 2 + 1],
    }));

  it('joins standing sections that meet into one path', () => {
    const sections = [
      [{ x: 0, y: 0 }, { x: 100, y: 0 }],
      [{ x: 100, y: 0 }, { x: 100, y: 100 }],
      [{ x: 100, y: 100 }, { x: 0, y: 100 }],
    ];
    expect(joinRuns(sections, [])).toEqual([{ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], closed: false }]);
    expect(joinRuns(sections, [1]).map((path) => path.points.length)).toEqual([2, 2]);
  });

  it('closes a ring whose sections all stand, and wraps round its start when one falls', () => {
    const ring = ringPath({ x: 0, y: 0 }, 300, 12);
    const sections = sectionsOf(ring, pathLength(ring) / 4);
    const whole = joinRuns(sections, []);
    expect(whole).toHaveLength(1);
    expect(whole[0].closed).toBe(true);
    expect(whole[0].points).toHaveLength(12);
    const broken = joinRuns(sections, [2]);
    expect(broken).toHaveLength(1);
    expect(broken[0].closed).toBe(false);
    expect(near(broken[0].points[0], sections[3][0])).toBe(true);
    expect(near(broken[0].points.at(-1)!, sections[1].at(-1)!)).toBe(true);
  });

  it('mitres a square corner so both legs meet on its bisector', () => {
    const mesh = stripMesh({ points: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }], closed: false }, 40, 100);
    const [first, second] = [corners(mesh).slice(0, 4), corners(mesh).slice(4, 8)];
    expect(first.slice(2).map(({ x, y }) => ({ x, y }))).toEqual([
      { x: 180, y: 20 },
      { x: 220, y: -20 },
    ]);
    expect(second.slice(0, 2).map(({ x, y }) => ({ x, y }))).toEqual(first.slice(2).map(({ x, y }) => ({ x, y })));
    expect(first[3].u).toBeCloseTo(2.2);
    expect(second[1].u).toBeCloseTo(1.8);
    expect(mesh.indices).toHaveLength(12);
  });

  it('maps texture straight along each leg, without shear', () => {
    const mesh = stripMesh(ringPath({ x: 0, y: 0 }, 300, 8), 40, 100);
    for (let leg = 0; leg < 8; leg++) {
      const [a, , b] = corners(mesh).slice(leg * 4, leg * 4 + 4);
      const along = Math.hypot(b.x - a.x, b.y - a.y);
      expect((b.u - a.u) * 100).toBeCloseTo(along);
    }
  });

  it('closes a ring with a mitre at its seam', () => {
    const mesh = stripMesh(ringPath({ x: 0, y: 0 }, 300, 8), 40, 100);
    const all = corners(mesh);
    expect(near(all[0], all.at(-2)!)).toBe(true);
    expect(near(all[1], all.at(-1)!)).toBe(true);
  });

  it('bevels a corner sharper than the mitre limit', () => {
    const mesh = stripMesh({ points: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 20, y: 30 }], closed: false }, 40, 100);
    const all = corners(mesh);
    expect(all[2]).toMatchObject({ x: 200, y: 20 });
    expect(all[3]).toMatchObject({ x: 200, y: -20 });
    expect(mesh.indices).toHaveLength(15);
  });

  it('fits whole repeats around a loop', () => {
    expect(fittedRepeat(1000, 300)).toBeCloseTo(1000 / 3);
    expect(fittedRepeat(100, 300)).toBe(100);
  });
});

describe('hazards', () => {
  const { criticalFailure, failure, success, criticalSuccess } = DEGREE;
  const state = (rank: number, more: Partial<HazardState> = {}): HazardState => ({
    rank,
    color: null,
    penalty: false,
    choice: null,
    remains: false,
    ...more,
  });
  const hazards = (slug: string, rank: number, more?: Partial<HazardState>) => specFor(slug)!.hazards?.(state(rank, more)) ?? [];
  const only = (slug: string, rank: number, more?: Partial<HazardState>) => {
    const found = hazards(slug, rank, more);
    expect(found).toHaveLength(1);
    return found[0];
  };

  it('leaves walls that deal no damage and call for no save without a trigger', () => {
    const quiet = SPECS.filter((spec) => !spec.hazards).map((spec) => spec.slug);
    expect(quiet.sort()).toEqual(
      [
        'interposing-earth',
        'invisibility-curtain',
        'wall-of-force',
        'wall-of-metal',
        'wall-of-shadow',
        'wall-of-shrubs',
        'wall-of-stone',
        'wall-of-water',
      ].sort(),
    );
  });

  it('burns whoever crosses a wall of fire or starts a turn in it, 1d6 more each rank', () => {
    const fire = only('wall-of-fire', 4);
    expect(fire.roll).toBeNull();
    expect(fire.outcome(null).damage).toEqual([{ formula: '4d6', type: 'fire' }]);
    expect(only('wall-of-fire', 6).outcome(null).damage).toEqual([{ formula: '6d6', type: 'fire' }]);
  });

  it('deals spirit and vitality together from a wall of virtue, 1d8 more of each every 2 ranks', () => {
    expect(only('wall-of-virtue', 3).outcome(null).damage).toEqual([
      { formula: '1d8', type: 'spirit' },
      { formula: '1d8', type: 'vitality' },
    ]);
    expect(only('wall-of-virtue', 4).outcome(null).damage?.[0].formula).toBe('1d8');
    expect(only('wall-of-virtue', 5).outcome(null).damage?.[0].formula).toBe('2d8');
  });

  it('pierces each move into a wall of thorns, 1d4 more each rank', () => {
    expect(only('wall-of-thorns', 3).outcome(null).damage).toEqual([{ formula: '3d4', type: 'piercing' }]);
    expect(only('wall-of-thorns', 5).outcome(null).damage?.[0].formula).toBe('5d4');
  });

  it('burns through a wall of radiance with a basic Fortitude save, 3d6 from 4th rank', () => {
    const radiance = only('wall-of-radiance', 3);
    expect(radiance.roll).toEqual({ kind: 'save', save: 'fortitude', basic: true });
    expect(radiance.outcome(failure).damage).toEqual([{ formula: '2d6', type: 'fire' }]);
    expect(radiance.outcome(success).multiplier).toBe(0.5);
    expect(radiance.outcome(criticalFailure).multiplier).toBe(2);
    expect(radiance.outcome(criticalSuccess).multiplier).toBe(0);
    expect(only('wall-of-radiance', 4).outcome(failure).damage?.[0].formula).toBe('3d6');
  });

  it('turns a Strike on a wall of mirrors into 4d4 mental damage, basic Will', () => {
    const mirrors = only('wall-of-mirrors', 7);
    expect(mirrors.roll).toEqual({ kind: 'save', save: 'will', basic: true });
    expect(mirrors.outcome(failure).damage).toEqual([{ formula: '4d4', type: 'mental' }]);
  });

  it('leaves a flier crossing a wall of wind to the GM, by degree', () => {
    const wind = only('wall-of-wind', 3);
    expect(wind.roll).toEqual({ kind: 'save', save: 'fortitude', basic: false });
    expect(wind.outcome(criticalFailure).manual).toBe('fly.criticalFailure');
    expect(wind.outcome(criticalFailure).damage).toBeNull();
  });

  it("strikes with the bulwark's limbs, 1d10 more each rank", () => {
    const limbs = only('bonewall-bulwark', 3);
    expect(limbs.roll).toEqual({ kind: 'attack' });
    expect(limbs.outcome(success).damage).toEqual([{ formula: '3d10', type: 'bludgeoning' }]);
    expect(limbs.outcome(criticalSuccess).multiplier).toBe(2);
    expect(limbs.outcome(failure).multiplier).toBe(0);
    expect(only('bonewall-bulwark', 5).outcome(success).damage?.[0].formula).toBe('5d10');
  });

  it("acts as the wall of flesh's chosen feature", () => {
    expect(hazards('wall-of-flesh', 5)).toEqual([]);
    expect(hazards('wall-of-flesh', 5, { choice: 'eyes' })).toEqual([]);
    expect(specFor('wall-of-flesh')!.choices?.(5)).toEqual(['mouths', 'eyes', 'arms']);
    const mouths = (rank: number) => only('wall-of-flesh', rank, { choice: 'mouths' }).outcome(success).damage?.[0].formula;
    expect([mouths(5), mouths(6), mouths(7), mouths(9)]).toEqual(['2d6', '2d6', '3d6', '4d6']);
    expect(only('wall-of-flesh', 5, { choice: 'mouths' }).roll).toEqual({ kind: 'attack' });
    const arms = only('wall-of-flesh', 5, { choice: 'arms' });
    expect(arms.roll).toEqual({ kind: 'save', save: 'reflex', basic: false });
    expect(arms.outcome(success).effects).toEqual([]);
    expect(arms.outcome(criticalSuccess).effects).toEqual([]);
    expect(arms.outcome(failure).effects[0]).toMatchObject({
      condition: { slug: 'grabbed' },
      duration: { value: 1, unit: 'rounds' },
    });
    expect(arms.outcome(criticalFailure).effects[0].condition?.slug).toBe('restrained');
  });

  it('pierces creatures under a rising stalagmite with a basic Reflex save, 1d10 more each rank', () => {
    const rise = only('garden-of-stone', 3);
    expect(rise.roll).toEqual({ kind: 'save', save: 'reflex', basic: true });
    expect(rise.outcome(failure).damage).toEqual([{ formula: '3d10', type: 'piercing' }]);
    expect(only('garden-of-stone', 5).outcome(failure).damage?.[0].formula).toBe('5d10');
  });

  it("chills creatures in a wall of ice's remains, once a section has left some", () => {
    expect(hazards('wall-of-ice', 5)).toEqual([]);
    expect(only('wall-of-ice', 5, { remains: true }).outcome(null).damage).toEqual([{ formula: '2d6', type: 'cold' }]);
    expect(only('wall-of-ice', 7, { remains: true }).outcome(null).damage?.[0].formula).toBe('3d6');
    expect(specFor('wall-of-ice')!.remains?.damage?.(7)).toBe('3d6');
  });

  it('works a chromatic wall as its colour, 10 more damage at 7th rank, with the rolled penalty', () => {
    expect(hazards('chromatic-wall', 5)).toEqual([]);
    const red = only('chromatic-wall', 5, { color: 'red' });
    expect(red.roll).toEqual({ kind: 'save', save: 'reflex', basic: true });
    expect(red.outcome(failure).damage).toEqual([{ formula: '20', type: 'fire' }]);
    expect(only('chromatic-wall', 7, { color: 'red' }).outcome(failure).damage).toEqual([{ formula: '30', type: 'fire' }]);
    expect(only('chromatic-wall', 7, { color: 'green' }).outcome(success).damage).toEqual([{ formula: '10', type: 'poison' }]);
    expect(only('chromatic-wall', 7, { color: 'violet', penalty: true }).roll).toEqual({
      kind: 'save',
      save: 'will',
      basic: false,
      penalty: -2,
    });
    expect(only('chromatic-wall', 7, { color: 'violet' }).outcome(criticalFailure).manual).toBe('planeShift');
  });

  it('has the text every hazard, effect and note shows', () => {
    const degrees = [criticalFailure, failure, success, criticalSuccess, null];
    const sample: Partial<HazardState>[] = [
      {},
      { color: 'blue' },
      { color: 'indigo' },
      { color: 'violet' },
      { color: 'green' },
      { choice: 'arms' },
      { choice: 'mouths' },
      { remains: true },
    ];
    for (const spec of SPECS.filter((candidate) => candidate.hazards)) {
      for (const more of sample) {
        for (const hazard of spec.hazards!(state(7, more))) {
          for (const key of ['label', 'when', 'prompt'])
            expect(lang.hazard[hazard.text]?.[key], `${hazard.text}.${key}`).toBeTypeOf('string');
          for (const degree of degrees) {
            const result = hazard.outcome(degree);
            for (const effect of result.effects) {
              for (const key of ['label', 'name', 'description'])
                expect(lang.effect[effect.key]?.[key], `${effect.key}.${key}`).toBeTypeOf('string');
            }
            if (result.manual) {
              const note = result.manual.split('.').reduce((node: any, part) => node?.[part], lang.outcome);
              expect(note, result.manual).toBeTypeOf('string');
            }
          }
        }
      }
    }
    for (const option of specFor('wall-of-flesh')!.choices!(5)) expect(lang.flesh.choices[option]).toBeTypeOf('string');
  });
});

describe('spell links', () => {
  it('names a PF2e spell for every wall', () => {
    for (const spec of SPECS) expect(spec.spellId, spec.slug).toMatch(/^[A-Za-z0-9]{16}$/);
  });
});

describe('wall of flesh art', () => {
  const flesh = specFor('wall-of-flesh')!;
  const onDisk = (served: string) => existsSync(new URL(`../../../${served.replace(/^modules\/[^/]+\//, '')}`, import.meta.url));

  it('shows arms until the caster chooses', () => {
    expect(artOf(flesh, null)).toEqual(artOf(flesh, 'arms'));
  });

  it('shows each feature in its own art, on disk, with its rules text', () => {
    const seen = new Set<string>();
    for (const feature of flesh.choices!(5)) {
      const { img, strip } = artOf(flesh, feature);
      expect(img, feature).toContain(feature);
      expect(onDisk(img!), img).toBe(true);
      expect(onDisk(strip!.src), strip!.src).toBe(true);
      seen.add(img!);
      expect(lang.flesh.features[feature], feature).toBeTypeOf('string');
    }
    expect(seen.size).toBe(3);
  });
});

describe('bursts', () => {
  const center = { x: 1000, y: 1000 };
  const radius = 2 * S;
  const box = (x: number, y: number, size = 1) => ({ x, y, width: size * S, height: size * S });

  it('takes in the twelve squares of a 10-foot burst, leaving its corners out', () => {
    const inside = [];
    for (let x = 6; x < 14; x++) for (let y = 6; y < 14; y++) if (inCircle(box(x * S, y * S), center, radius, S)) inside.push([x, y]);
    expect(inside).toHaveLength(12);
    expect(inCircle(box(11 * S, 11 * S), center, radius, S)).toBe(false);
    expect(inCircle(box(10 * S, 11 * S), center, radius, S)).toBe(true);
  });

  it('catches a large creature when any of its squares lies inside', () => {
    expect(inCircle(box(11 * S, 10 * S, 2), center, radius, S)).toBe(true);
    expect(inCircle(box(12 * S, 10 * S, 2), center, radius, S)).toBe(false);
  });

  it('pushes a creature at the edge one square outward', () => {
    expect(nearestOpen(box(11 * S, 10 * S), center, radius, S, [])).toEqual({ x: 12 * S, y: 10 * S });
    expect(nearestOpen(box(10 * S, 8 * S), center, radius, S, [])).toEqual({ x: 10 * S, y: 7 * S });
  });

  it('pushes past an occupied space to the next nearest, the burst’s open corner included', () => {
    expect(nearestOpen(box(11 * S, 10 * S), center, radius, S, [box(12 * S, 10 * S)])).toEqual({ x: 11 * S, y: 11 * S });
  });

  it('strews the same sprites over the ring each time, each wholly inside it and barely turned', () => {
    const scatter = { density: 0.5, smallest: 0.4, largest: 0.8, turn: 0.2 };
    const chunks = scatterRing(center, radius, 6 * S, S, 'garden', scatter);
    expect(chunks).toEqual(scatterRing(center, radius, 6 * S, S, 'garden', scatter));
    expect(chunks.length).toBe(Math.round(Math.PI * (36 - 4) * 0.5));
    for (const chunk of chunks) {
      const distance = Math.hypot(chunk.x - center.x, chunk.y - center.y);
      expect(chunk.size).toBeGreaterThanOrEqual(0.4 * S - 1e-6);
      expect(chunk.size).toBeLessThanOrEqual(0.8 * S + 1e-6);
      expect(distance - chunk.size / 2).toBeGreaterThanOrEqual(radius - 1e-6);
      expect(distance + chunk.size / 2).toBeLessThanOrEqual(6 * S + 1e-6);
      expect(Math.abs(chunk.rotation)).toBeLessThanOrEqual(0.2);
    }
  });
});
