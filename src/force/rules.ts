import { MODULE_ID } from '@/constants';
import type { Point } from '@/prismatic/rules';

export const FORCE_SLUG = 'wall-of-force';
/** Served from the module's assets, so it resolves in dev, a deploy and the release zip alike. */
export const FORCE_IMG = `modules/${MODULE_ID}/assets/wall-of-force.webp`;
export const BASE_RANK = 6;
export const LENGTH_FEET = 50;
export const AC = 10;
export const HARDNESS = 30;

/** 60 Hit Points, and 20 more for every 2 ranks it's heightened above 6th. */
export function hitPointsForRank(rank: number): number {
  return 60 + 20 * Math.max(0, Math.floor((rank - BASE_RANK) / 2));
}

/** The hazard level whose counteract rank, half the level rounded up, matches the spell's rank. */
export function levelForRank(rank: number): number {
  return Math.max(1, rank * 2 - 1);
}

/** A token's top-left corner that centres it on a point. */
export function tokenCorner(center: Point, size: number): Point {
  return { x: center.x - size / 2, y: center.y - size / 2 };
}

export function samePoint(a: Point, b: Point, tolerance = 0.5): boolean {
  return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;
}
