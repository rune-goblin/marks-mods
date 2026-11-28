import { describe, it, expect } from 'vitest';
import {
  capSteps,
  cellsOf,
  gridSteps,
  joinLines,
  lineBetween,
  lineEnds,
  pathLength,
  pointsAlong,
  ringPath,
  routeTo,
  runMidpoint,
  samePoint,
  scatterAlong,
  sectionCount,
  sectionsOf,
  segmentsOf,
  splitPath,
  squaresBeside,
} from '@/walls/rules';
import { SPECS, chromaticColor, hasHitPoints, levelForRank, metalFor, metalsFor, rankOf, specFor } from '@/walls/specs';

const S = 100;
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => samePoint(a, b, 1e-6);

describe('spec table', () => {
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
