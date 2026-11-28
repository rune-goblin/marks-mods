import { describe, it, expect } from 'vitest';
import {
  capPath,
  hitPointsForRank,
  levelForRank,
  routeTo,
  rubbleSquares,
  sectionCenter,
  scatterRubble,
  sectionsOf,
  segmentsOf,
  unitEdges,
} from '@/stone/rules';

const S = 100;

describe('hitPointsForRank', () => {
  it.each([
    [5, 50],
    [6, 50],
    [7, 65],
    [9, 80],
    [10, 80],
  ])('rank %i gives each section %i Hit Points', (rank, hp) => {
    expect(hitPointsForRank(rank)).toBe(hp);
  });

  it('gives a hazard level whose counteract rank is the spell rank', () => {
    for (const rank of [5, 6, 7, 8, 9, 10]) expect(Math.ceil(levelForRank(rank) / 2)).toBe(rank);
  });
});

describe('routeTo', () => {
  it('goes straight to a corner in line', () => {
    expect(routeTo({ x: 0, y: 0 }, { x: 300, y: 0 })).toEqual([{ x: 300, y: 0 }]);
  });

  it('goes across, then up or down', () => {
    expect(routeTo({ x: 0, y: 0 }, { x: 200, y: 300 })).toEqual([
      { x: 200, y: 0 },
      { x: 200, y: 300 },
    ]);
  });
});

describe('unitEdges', () => {
  it('splits a bent path into single-square edges', () => {
    const edges = unitEdges(
      [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        { x: 200, y: 100 },
      ],
      S,
    );
    expect(edges).toEqual([
      [{ x: 0, y: 0 }, { x: 100, y: 0 }],
      [{ x: 100, y: 0 }, { x: 200, y: 0 }],
      [{ x: 200, y: 0 }, { x: 200, y: 100 }],
    ]);
  });

  it('runs backwards as well as forwards', () => {
    expect(unitEdges([{ x: 200, y: 0 }, { x: 0, y: 0 }], S)).toHaveLength(2);
  });
});

describe('capPath', () => {
  it('cuts the path at the wall’s maximum length', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 300 },
    ];
    expect(capPath(path, S, 4)).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 100 },
    ]);
  });
});

describe('sections', () => {
  const edges = unitEdges(
    [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 200 },
    ],
    S,
  );
  const sections = sectionsOf(edges, 2);

  it('takes two 5-foot edges per 10-foot section, the remainder its own', () => {
    expect(sections.map((section) => section.length)).toEqual([2, 2, 1]);
  });

  it('joins straight runs into one wall and splits at a bend', () => {
    expect(segmentsOf(sections[0])).toEqual([[0, 0, 200, 0]]);
    expect(segmentsOf(sections[1])).toEqual([
      [200, 0, 300, 0],
      [300, 0, 300, 100],
    ]);
  });

  it('centres a block halfway along its section', () => {
    expect(sectionCenter(sections[0])).toEqual({ x: 100, y: 0 });
    expect(sectionCenter(sections[2])).toEqual({ x: 300, y: 150 });
  });

  it('lays rubble in the squares on both sides', () => {
    expect(rubbleSquares(sections[0], S)).toEqual([
      { x: 0, y: -100 },
      { x: 0, y: 0 },
      { x: 100, y: -100 },
      { x: 100, y: 0 },
    ]);
    expect(rubbleSquares(sections[2], S)).toEqual([
      { x: 200, y: 100 },
      { x: 300, y: 100 },
    ]);
  });
});

describe('scatterRubble', () => {
  const edges = unitEdges(
    [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ],
    S,
  );

  it('scatters the same way for the same pile', () => {
    expect(scatterRubble(edges, S, 'pile-1')).toEqual(scatterRubble(edges, S, 'pile-1'));
    expect(scatterRubble(edges, S, 'pile-1')).not.toEqual(scatterRubble(edges, S, 'pile-2'));
  });

  it('keeps every stone small and within the squares beside the break', () => {
    const pebbles = scatterRubble(edges, S, 'pile-1');
    expect(pebbles).toHaveLength(2 * 14 + 4 * 18);
    for (const pebble of pebbles) {
      expect(pebble.size).toBeLessThan(S * 0.3);
      expect(pebble.x).toBeGreaterThanOrEqual(0);
      expect(pebble.x).toBeLessThanOrEqual(200);
      expect(Math.abs(pebble.y)).toBeLessThanOrEqual(S);
      expect(pebble.frame).toBeGreaterThanOrEqual(0);
      expect(pebble.frame).toBeLessThan(6);
    }
  });

  it('reaches the far side of every rubble square', () => {
    const pebbles = scatterRubble(edges, S, 'pile-1');
    expect(pebbles.some((pebble) => pebble.y < -S * 0.75)).toBe(true);
    expect(pebbles.some((pebble) => pebble.y > S * 0.75)).toBe(true);
  });

  it('puts the larger chunks near the line', () => {
    const pebbles = scatterRubble(edges, S, 'pile-1', 100, 100);
    const mean = (list: typeof pebbles) => list.reduce((sum, pebble) => sum + pebble.size, 0) / list.length;
    const near = pebbles.filter((pebble) => Math.abs(pebble.y) < S * 0.2);
    const far = pebbles.filter((pebble) => Math.abs(pebble.y) > S * 0.6);
    expect(mean(near)).toBeGreaterThan(mean(far));
  });
});
