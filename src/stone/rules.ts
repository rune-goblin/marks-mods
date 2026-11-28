import type { Point } from '@/prismatic/rules';

export const STONE_SLUG = 'wall-of-stone';
export const BASE_RANK = 5;
export const MAX_FEET = 120;
export const SECTION_FEET = 10;
export const AC = 10;
export const HARDNESS = 14;

/** 50 Hit Points per section, and 15 more for every 2 ranks it's heightened above 5th. */
export function hitPointsForRank(rank: number): number {
  return 50 + 15 * Math.max(0, Math.floor((rank - BASE_RANK) / 2));
}

/** The hazard level whose counteract rank, half the level rounded up, matches the spell's rank. */
export function levelForRank(rank: number): number {
  return Math.max(1, rank * 2 - 1);
}

export type Edge = [Point, Point];

/**
 * The wall runs along the borders between squares, so a click away from the last corner is
 * reached across first, then up or down.
 */
export function routeTo(from: Point, to: Point): Point[] {
  if (from.x === to.x || from.y === to.y) return [to];
  return [{ x: to.x, y: from.y }, to];
}

/** Breaks a path of grid corners into single-square edges, each `step` pixels long. */
export function unitEdges(path: Point[], step: number): Edge[] {
  const edges: Edge[] = [];
  for (let index = 1; index < path.length; index++) {
    const from = path[index - 1];
    const to = path[index];
    const dx = Math.sign(to.x - from.x);
    const dy = Math.sign(to.y - from.y);
    const count = Math.round(Math.abs(to.x - from.x + (to.y - from.y)) / step);
    if (dx && dy) continue;
    let at = from;
    for (let n = 0; n < count; n++) {
      const next = { x: at.x + dx * step, y: at.y + dy * step };
      edges.push([at, next]);
      at = next;
    }
  }
  return edges;
}

/** Each 10-foot section takes the next run of edges; a short last run is a section of its own. */
export function sectionsOf(edges: Edge[], edgesPerSection: number): Edge[][] {
  const sections: Edge[][] = [];
  for (let index = 0; index < edges.length; index += edgesPerSection) {
    sections.push(edges.slice(index, index + edgesPerSection));
  }
  return sections;
}

/** Joins edges that continue in a straight line, as Foundry wall segments in whole pixels. */
export function segmentsOf(edges: Edge[]): number[][] {
  const segments: Edge[] = [];
  for (const [from, to] of edges) {
    const last = segments.at(-1);
    const straight =
      last &&
      last[1].x === from.x &&
      last[1].y === from.y &&
      Math.sign(last[1].x - last[0].x) === Math.sign(to.x - from.x) &&
      Math.sign(last[1].y - last[0].y) === Math.sign(to.y - from.y);
    if (straight) last[1] = to;
    else segments.push([from, to]);
  }
  return segments.map(([a, b]) => [a.x, a.y, b.x, b.y].map(Math.round));
}

/** Where a section's block sits: halfway along its stretch of wall. */
export function sectionCenter(edges: Edge[]): Point {
  if (edges.length % 2 === 0) return edges[edges.length / 2][0];
  const [a, b] = edges[(edges.length - 1) / 2];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** The squares on both sides of a section's edges, as their top-left corners. */
export function rubbleSquares(edges: Edge[], step: number): Point[] {
  const squares = new Map<string, Point>();
  const add = (point: Point) => squares.set(`${point.x},${point.y}`, point);
  for (const [a, b] of edges) {
    const left = Math.min(a.x, b.x);
    const top = Math.min(a.y, b.y);
    if (a.y === b.y) {
      add({ x: left, y: top - step });
      add({ x: left, y: top });
    } else {
      add({ x: left - step, y: top });
      add({ x: left, y: top });
    }
  }
  return [...squares.values()];
}

export function pathLength(path: Point[], step: number): number {
  return unitEdges(path, step).length;
}

/** Cuts a path back to its first `maxEdges` edges. */
export function capPath(path: Point[], step: number, maxEdges: number): Point[] {
  const edges = unitEdges(path, step).slice(0, maxEdges);
  if (!edges.length) return path.slice(0, 1);
  const capped = [edges[0][0]];
  for (const [, to] of edges) capped.push(to);
  return capped;
}

export const RUBBLE_FRAMES = 6;

export interface Pebble {
  x: number;
  y: number;
  frame: number;
  /** Across, in pixels. */
  size: number;
  rotation: number;
  /** Brightness, 1 for the sprite as painted. */
  shade: number;
}

/** A small seeded generator, so every client scatters a rubble pile the same way. */
export function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Stones from a fallen section, dense enough to read as difficult terrain: a heap of larger chunks
 * along the break, over a carpet of gravel that fills every square of the rubble.
 */
export function scatterRubble(edges: Edge[], step: number, seed: string, perEdge = 14, perSquare = 18): Pebble[] {
  const random = seededRandom(seed);
  const pebbles: Pebble[] = [];
  const pebble = (x: number, y: number, size: number): Pebble => ({
    x,
    y,
    frame: Math.floor(random() * RUBBLE_FRAMES),
    size,
    rotation: random() * Math.PI * 2,
    shade: 0.8 + 0.25 * random(),
  });

  for (const [a, b] of edges) {
    const along = { x: (b.x - a.x) / step, y: (b.y - a.y) / step };
    const normal = { x: -along.y, y: along.x };
    for (let n = 0; n < perEdge; n++) {
      const t = random();
      // The sum of two draws leans towards the middle, so the heap stays close to the line.
      const spread = Math.abs(random() + random() - 1) * 0.55;
      const side = random() < 0.5 ? -1 : 1;
      const offset = side * spread * step;
      const size = step * (0.1 + 0.12 * (1 - spread / 0.55)) * (0.8 + 0.4 * random());
      pebbles.push(pebble(a.x + along.x * t * step + normal.x * offset, a.y + along.y * t * step + normal.y * offset, size));
    }
  }

  const inset = step * 0.05;
  for (const square of rubbleSquares(edges, step)) {
    for (let n = 0; n < perSquare; n++) {
      const x = square.x + inset + random() * (step - 2 * inset);
      const y = square.y + inset + random() * (step - 2 * inset);
      pebbles.push(pebble(x, y, step * (0.05 + 0.06 * random())));
    }
  }
  return pebbles;
}
