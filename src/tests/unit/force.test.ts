import { describe, it, expect } from 'vitest';
import { hitPointsForRank, levelForRank, samePoint, tokenCorner } from '@/force/rules';

describe('hitPointsForRank', () => {
  it.each([
    [6, 60],
    [7, 60],
    [8, 80],
    [9, 80],
    [10, 100],
  ])('rank %i has %i Hit Points', (rank, hp) => {
    expect(hitPointsForRank(rank)).toBe(hp);
  });
});

describe('levelForRank', () => {
  it('gives a hazard level whose counteract rank is the spell rank', () => {
    for (const rank of [6, 7, 8, 9, 10]) expect(Math.ceil(levelForRank(rank) / 2)).toBe(rank);
  });
});

describe('tokenCorner', () => {
  it('centres a token on the point', () => {
    expect(tokenCorner({ x: 300, y: 250 }, 100)).toEqual({ x: 250, y: 200 });
  });
});

describe('samePoint', () => {
  it('ignores sub-pixel drift', () => {
    expect(samePoint({ x: 10, y: 10 }, { x: 10.4, y: 9.7 })).toBe(true);
    expect(samePoint({ x: 10, y: 10 }, { x: 11, y: 10 })).toBe(false);
  });
});
