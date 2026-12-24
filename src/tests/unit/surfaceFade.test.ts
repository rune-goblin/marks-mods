import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keepFadingOutlines, resetFades, stepFades, surfaceAmount, type Surface } from '@/hoverFade/surfaces';

const gallery: Surface = { key: 'gallery', elevation: 10 };
const attic: Surface = { key: 'attic', elevation: 20 };
const none = new Set<Surface>();
const under = new Set([gallery]);
const hoverFade = { delay: 100, duration: 400 };

beforeEach(() => {
  Object.assign(hoverFade, { delay: 100, duration: 400 });
  vi.stubGlobal('CONFIG', { Canvas: { hoverFade } });
  resetFades(none, 0);
});
afterEach(() => vi.unstubAllGlobals());

const run = (hidden: Set<Surface>, from: number, to: number): boolean => {
  let ended = false;
  for (let now = from; now <= to; now += 20) ended = stepFades(hidden, now) || ended;
  return ended;
};

it('waits for the delay, then eases the floor out', () => {
  run(under, 20, 100);
  expect(surfaceAmount(10, true)).toBe(0);
  run(under, 120, 300);
  expect(surfaceAmount(10, true)).toBeGreaterThan(0.3);
  expect(surfaceAmount(10, true)).toBeLessThan(0.7);
  run(under, 320, 700);
  expect(surfaceAmount(10, true)).toBeCloseTo(1);
});

it('eases the floor back in and reports the end once', () => {
  resetFades(under, 0);
  expect(run(none, 20, 300)).toBe(false);
  expect(surfaceAmount(10, true)).toBeGreaterThan(0);
  expect(run(none, 320, 700)).toBe(true);
  expect(surfaceAmount(10, true)).toBe(0);
  expect(run(none, 720, 800)).toBe(false);
});

it('ignores a pointer that crosses the floor within the delay', () => {
  run(under, 20, 60);
  run(none, 80, 400);
  expect(surfaceAmount(10, true)).toBe(0);
});

it('switches at once when the duration is 0', () => {
  Object.assign(hoverFade, { delay: 0, duration: 0 });
  stepFades(under, 20);
  expect(surfaceAmount(10, true)).toBe(1);
});

it('fades only the art at or above the floor', () => {
  resetFades(new Set([attic]), 0);
  expect(surfaceAmount(10, true)).toBe(0);
  expect(surfaceAmount(20, true)).toBe(1);
  expect(surfaceAmount(20, false)).toBe(0);
});

it('draws a floor that is fading back in, and leaves the true set for everything else', () => {
  class Mask {
    drawn: Surface[] = [];
    get occludedSurfaces(): ReadonlySet<Surface> {
      return none;
    }
    _updateOcclusionMask(): void {
      this.drawn = [...this.occludedSurfaces];
    }
  }
  const mask = new Mask();
  keepFadingOutlines(mask);
  resetFades(under, 0);
  mask._updateOcclusionMask();
  expect(mask.drawn).toEqual([gallery]);
  expect(mask.occludedSurfaces.size).toBe(0);
});
