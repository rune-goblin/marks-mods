export interface Point {
  x: number;
  y: number;
}

/** A wall's path: open for a line or a drawn wall, closed for a ring. */
export interface Path {
  points: Point[];
  closed: boolean;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function legs(path: Path): [Point, Point][] {
  const { points, closed } = path;
  const pairs: [Point, Point][] = [];
  for (let index = 1; index < points.length; index++) pairs.push([points[index - 1], points[index]]);
  if (closed && points.length > 2) pairs.push([points.at(-1)!, points[0]]);
  return pairs.filter(([a, b]) => distance(a, b) > 0);
}

export function pathLength(path: Path): number {
  return legs(path).reduce((total, [a, b]) => total + distance(a, b), 0);
}

/** Splits a path into `count` runs of equal length, each a polyline that keeps the path's corners. */
export function splitPath(path: Path, count: number): Point[][] {
  const pairs = legs(path);
  const total = pathLength(path);
  if (!pairs.length || count < 1) return [];
  const piece = total / count;
  const runs: Point[][] = [];
  let run: Point[] = [pairs[0][0]];
  let travelled = 0;
  let boundary = piece;
  for (const [a, b] of pairs) {
    const length = distance(a, b);
    const start = travelled;
    // Floating error must not split off a sliver at the very end of the path.
    while (runs.length < count - 1 && boundary < start + length - 1e-6) {
      const t = (boundary - start) / length;
      const cut = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      run.push(cut);
      runs.push(run);
      run = [cut];
      boundary += piece;
    }
    run.push(b);
    travelled += length;
  }
  runs.push(run);
  return runs;
}

/** How many sections a wall of this length holds: whole sections, with a short remainder rounded in. */
export function sectionCount(lengthPx: number, sectionPx: number): number {
  if (!(sectionPx > 0)) return 1;
  return Math.max(1, Math.ceil(lengthPx / sectionPx - 0.05));
}

export function sectionsOf(path: Path, sectionPx: number | null): Point[][] {
  const count = sectionPx ? sectionCount(pathLength(path), sectionPx) : 1;
  return splitPath(path, count);
}

export function runMidpoint(run: Point[]): Point {
  const path = { points: run, closed: false };
  const half = pathLength(path) / 2;
  let travelled = 0;
  for (const [a, b] of legs(path)) {
    const length = distance(a, b);
    if (travelled + length >= half) {
      const t = (half - travelled) / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    travelled += length;
  }
  return run[0];
}

/** Points every `spacing` pixels along a run, both ends included. */
export function pointsAlong(run: Point[], spacing: number): Point[] {
  const path = { points: run, closed: false };
  const total = pathLength(path);
  if (!total || !(spacing > 0)) return run.slice(0, 1);
  const count = Math.max(1, Math.round(total / spacing));
  const pieces = splitPath(path, count);
  return [pieces[0][0], ...pieces.map((piece) => piece.at(-1)!)];
}

/**
 * Foundry screens each light's colour over the others, so a point that `overlap` lights reach takes
 * `1 - (1 - alpha)^overlap`. Each light takes the share that brings that back to one light's `alpha`.
 */
export function overlapAlpha(alpha: number, overlap: number): number {
  return overlap > 1 ? 1 - (1 - alpha) ** (1 / overlap) : alpha;
}

/** Lights `spacing` apart along a wall: how many reach one point beside it, within `reach`. */
export function lightOverlap(count: number, reach: number, spacing: number): number {
  return Math.max(1, Math.min(count, Math.floor((2 * reach) / spacing) + 1));
}

/** Foundry wall segments, [x0, y0, x1, y1] in whole pixels, joining legs that run straight on. */
export function segmentsOf(run: Point[]): number[][] {
  const segments: [Point, Point][] = [];
  for (const [a, b] of legs({ points: run, closed: false })) {
    const last = segments.at(-1);
    const straight =
      last &&
      Math.abs((last[1].x - last[0].x) * (b.y - a.y) - (last[1].y - last[0].y) * (b.x - a.x)) < 1e-6 &&
      (last[1].x - last[0].x) * (b.x - a.x) + (last[1].y - last[0].y) * (b.y - a.y) > 0;
    if (straight) last[1] = b;
    else segments.push([a, b]);
  }
  return segments.map(([a, b]) => [a.x, a.y, b.x, b.y].map(Math.round));
}

export const RING_SIDES = 24;

export function ringPath(center: Point, radius: number, sides = RING_SIDES): Path {
  const points = Array.from({ length: sides }, (_, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / sides;
    return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
  });
  return { points, closed: true };
}

export interface LineSource {
  x: number;
  y: number;
  length: number;
  rotation: number;
}

/** A region line runs from (x, y) along `rotation` degrees, clockwise from +x on the canvas. */
export function lineEnds(shape: LineSource): [Point, Point] {
  const radians = (shape.rotation * Math.PI) / 180;
  return [
    { x: shape.x, y: shape.y },
    { x: shape.x + shape.length * Math.cos(radians), y: shape.y + shape.length * Math.sin(radians) },
  ];
}

export function lineBetween(a: Point, b: Point): LineSource {
  return {
    x: a.x,
    y: a.y,
    length: distance(a, b),
    // Foundry stores angles in [0, 360), and a mismatch would rewrite the shape on every check.
    rotation: (((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) % 360 + 360) % 360,
  };
}

/** Joins line shapes laid end to end back into one path. */
export function joinLines(lines: LineSource[]): Path {
  const points: Point[] = [];
  for (const line of lines) {
    const [a, b] = lineEnds(line);
    const last = points.at(-1);
    if (!last || distance(last, a) > 0.5) points.push(a);
    points.push(b);
  }
  return { points, closed: false };
}

export function samePoint(a: Point, b: Point, tolerance = 0.5): boolean {
  return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;
}

/** A small seeded generator, so every client scatters a wall's remains the same way. */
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

export const CHUNK_FRAMES = 6;

export interface Chunk {
  x: number;
  y: number;
  frame: number;
  /** Across, in pixels. */
  size: number;
  rotation: number;
  /** Brightness, 1 for the sprite as painted. */
  shade: number;
}

/**
 * What a fallen section leaves, dense enough to read as difficult terrain: a heap of larger chunks
 * along the break, over a carpet of gravel across a band `width` pixels wide.
 */
function chunkMaker(random: () => number): (x: number, y: number, size: number) => Chunk {
  return (x, y, size) => ({
    x,
    y,
    frame: Math.floor(random() * CHUNK_FRAMES),
    size,
    rotation: random() * Math.PI * 2,
    shade: 0.8 + 0.25 * random(),
  });
}

export function scatterAlong(run: Point[], width: number, step: number, seed: string, heap = 14, carpet = 18): Chunk[] {
  const random = seededRandom(seed);
  const chunks: Chunk[] = [];
  const chunk = chunkMaker(random);
  const half = width / 2;
  for (const [a, b] of legs({ points: run, closed: false })) {
    const length = distance(a, b);
    const along = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
    const normal = { x: -along.y, y: along.x };
    const at = (t: number, offset: number) => ({ x: a.x + along.x * t + normal.x * offset, y: a.y + along.y * t + normal.y * offset });
    for (let n = 0, count = Math.round((length / step) * heap); n < count; n++) {
      // The sum of two draws leans towards the middle, so the heap stays close to the line.
      const spread = Math.abs(random() + random() - 1) * 0.55;
      const point = at(random() * length, (random() < 0.5 ? -1 : 1) * spread * step);
      chunks.push(chunk(point.x, point.y, step * (0.1 + 0.12 * (1 - spread / 0.55)) * (0.8 + 0.4 * random())));
    }
    for (let n = 0, count = Math.round(((length * width) / (step * step)) * carpet); n < count; n++) {
      const point = at(random() * length, (random() * 2 - 1) * half * 0.95);
      chunks.push(chunk(point.x, point.y, step * (0.05 + 0.06 * random())));
    }
  }
  return chunks;
}

/** The squares on both sides of a run along square borders, as top-left corners. */
export function squaresBeside(run: Point[], step: number): Point[] {
  const squares = new Map<string, Point>();
  const add = (point: Point) => squares.set(`${Math.round(point.x)},${Math.round(point.y)}`, point);
  for (const [a, b] of gridSteps(run, step)) {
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

/** Clicks reach across first, then up or down, so the path stays on the grid. */
export function routeTo(from: Point, to: Point): Point[] {
  if (from.x === to.x || from.y === to.y) return [to];
  return [{ x: to.x, y: from.y }, to];
}

export function gridSteps(path: Point[], step: number): [Point, Point][] {
  const steps: [Point, Point][] = [];
  for (let index = 1; index < path.length; index++) {
    const from = path[index - 1];
    const to = path[index];
    const dx = Math.sign(to.x - from.x);
    const dy = Math.sign(to.y - from.y);
    if (dx && dy) continue;
    const count = Math.round(Math.abs(to.x - from.x + (to.y - from.y)) / step);
    let at = from;
    for (let n = 0; n < count; n++) {
      const next = { x: at.x + dx * step, y: at.y + dy * step };
      steps.push([at, next]);
      at = next;
    }
  }
  return steps;
}

export function capSteps(path: Point[], step: number, maxSteps: number): Point[] {
  const steps = gridSteps(path, step).slice(0, maxSteps);
  if (!steps.length) return path.slice(0, 1);
  return [steps[0][0], ...steps.map(([, to]) => to)];
}

/** The squares a path of square centres passes through, each once, as top-left corners. */
export function cellsOf(path: Point[], step: number): Point[] {
  const cells = new Map<string, Point>();
  const add = (center: Point) => {
    const corner = { x: center.x - step / 2, y: center.y - step / 2 };
    cells.set(`${Math.round(corner.x)},${Math.round(corner.y)}`, corner);
  };
  if (path.length) add(path[0]);
  for (const [, to] of gridSteps(path, step)) add(to);
  return [...cells.values()];
}

/** Joins a wall's standing sections into continuous paths, closing a loop that comes back to its start. */
export function joinRuns(sections: Point[][], down: number[]): Path[] {
  const runs: Point[][] = [];
  let joining = false;
  sections.forEach((run, index) => {
    if (down.includes(index) || run.length < 2) {
      joining = false;
      return;
    }
    const last = runs.at(-1);
    if (joining && last && samePoint(last.at(-1)!, run[0])) last.push(...run.slice(1));
    else runs.push([...run]);
    joining = true;
  });
  if (runs.length > 1 && samePoint(runs.at(-1)!.at(-1)!, runs[0][0])) runs[0] = [...runs.pop()!, ...runs[0].slice(1)];
  return runs.map((run) => {
    // A section cut that lands on a corner leaves a sliver leg, which would bevel the corner.
    const points = run.filter((point, index) => index === 0 || !samePoint(run[index - 1], point));
    const closed = points.length > 3 && samePoint(points[0], points.at(-1)!);
    return { points: closed ? points.slice(0, -1) : points, closed };
  });
}

export interface StripMesh {
  vertices: number[];
  uvs: number[];
  indices: number[];
}

/**
 * A textured strip `width` across along a path, its texture repeating every `repeat` pixels. Each leg
 * is a straight band of texture cut on the corner's bisector, so neighbours meet on a mitred seam like
 * a picture frame and the texture never shears. A corner whose mitre runs past `miterLimit` widths, or
 * past half a leg, is bevelled instead.
 */
export function stripMesh(path: Path, width: number, repeat: number, miterLimit = 3): StripMesh {
  const mesh: StripMesh = { vertices: [], uvs: [], indices: [] };
  const pairs = legs(path);
  const count = pairs.length;
  if (!count) return mesh;
  const half = width / 2;
  const dirs = pairs.map(([a, b]) => {
    const length = distance(a, b);
    return { x: (b.x - a.x) / length, y: (b.y - a.y) / length, length };
  });
  const normal = (index: number): Point => ({ x: -dirs[index].y, y: dirs[index].x });
  const previous = (index: number) => (index > 0 ? index - 1 : path.closed && count > 1 ? count - 1 : -1);

  // The offset to the strip's + edge where leg `index` starts, or null for a square cut.
  const mitres = dirs.map((dir, index) => {
    const before = previous(index);
    if (before < 0) return null;
    const [from, to] = [normal(before), normal(index)];
    const sum = Math.hypot(from.x + to.x, from.y + to.y);
    if (sum < 1e-9) return null;
    const bisector = { x: (from.x + to.x) / sum, y: (from.y + to.y) / sum };
    const scale = 1 / (bisector.x * to.x + bisector.y * to.y);
    const offset = { x: bisector.x * scale * half, y: bisector.y * scale * half };
    const reach = Math.abs(offset.x * dir.x + offset.y * dir.y);
    if (scale > miterLimit || reach > dirs[before].length / 2 || reach > dir.length / 2) return null;
    return offset;
  });

  const vertex = (point: Point, u: number, v: number) => {
    mesh.vertices.push(point.x, point.y);
    mesh.uvs.push(u, v);
    return mesh.vertices.length / 2 - 1;
  };

  let u = 0;
  pairs.forEach(([a, b], index) => {
    const dir = dirs[index];
    const square = { x: normal(index).x * half, y: normal(index).y * half };
    const next = index + 1 < count ? index + 1 : path.closed && count > 1 ? 0 : -1;
    const ends = [
      [a, mitres[index] ?? square, u],
      [b, (next >= 0 && mitres[next]) || square, u + dir.length / repeat],
    ] as const;
    const corners = ends.flatMap(([at, offset, along]) =>
      [1, -1].map((side) => {
        const shift = { x: offset.x * side, y: offset.y * side };
        return vertex({ x: at.x + shift.x, y: at.y + shift.y }, along + (shift.x * dir.x + shift.y * dir.y) / repeat, side > 0 ? 0 : 1);
      }),
    );
    mesh.indices.push(corners[0], corners[1], corners[2], corners[1], corners[3], corners[2]);

    const before = previous(index);
    if (before >= 0 && !mitres[index]) {
      const from = dirs[before];
      const turn = from.x * dir.y - from.y * dir.x;
      if (Math.abs(turn) > 1e-9) {
        // The outside of a bevelled corner is the side the path turns away from.
        const side = turn > 0 ? -1 : 1;
        const spread = half / repeat;
        const edge = (n: Point, du: number) => vertex({ x: a.x + n.x * half * side, y: a.y + n.y * half * side }, u + du, side > 0 ? 0 : 1);
        mesh.indices.push(vertex(a, u, 0.5), edge(normal(before), -spread), edge(normal(index), spread));
      }
    }
    u += dir.length / repeat;
  });
  return mesh;
}

/** A repeat length that fits a whole number of repeats into a closed loop, so the pattern meets itself. */
export function fittedRepeat(length: number, repeat: number): number {
  return length / Math.max(1, Math.round(length / repeat));
}

export interface RingScatter {
  /** Sprites to a grid square. */
  density: number;
  /** Across, in grid squares. */
  smallest: number;
  largest: number;
  /** The most a sprite turns either way, in radians, so light painted into it still falls from one side. */
  turn: number;
}

/** Sprites strewn evenly over the ring between `inner` and `outer`, each wholly inside it. */
export function scatterRing(center: Point, inner: number, outer: number, step: number, seed: string, scatter: RingScatter): Chunk[] {
  const random = seededRandom(seed);
  const chunk = chunkMaker(random);
  const count = Math.round(((Math.PI * (outer ** 2 - inner ** 2)) / step ** 2) * scatter.density);
  return Array.from({ length: count }, () => {
    const size = step * (scatter.smallest + (scatter.largest - scatter.smallest) * random());
    const [near, far] = [inner + size / 2, Math.max(inner + size / 2, outer - size / 2)];
    // The square root spreads the points evenly over the ring's area, not bunched at its middle.
    const distance = Math.sqrt(near ** 2 + random() * (far ** 2 - near ** 2));
    const angle = random() * Math.PI * 2;
    const placed = chunk(center.x + distance * Math.cos(angle), center.y + distance * Math.sin(angle), size);
    return { ...placed, rotation: (random() * 2 - 1) * scatter.turn };
  });
}

/** A token's space on the canvas, in pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A burst takes in a square whose centre lies inside it, so a creature is in the area when any of its squares is. */
export function inCircle(box: Box, center: Point, radius: number, step: number): boolean {
  const columns = Math.max(1, Math.round(box.width / step));
  const rows = Math.max(1, Math.round(box.height / step));
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const x = box.x + ((column + 0.5) * box.width) / columns;
      const y = box.y + ((row + 0.5) * box.height) / rows;
      if (Math.hypot(x - center.x, y - center.y) < radius - 1e-6) return true;
    }
  }
  return false;
}

function overlaps(a: Box, b: Box): boolean {
  const gap = 1e-6;
  return a.x < b.x + b.width - gap && b.x < a.x + a.width - gap && a.y < b.y + b.height - gap && b.y < a.y + a.height - gap;
}

/**
 * The nearest whole-square move that takes a token out of the circle and off every occupied space.
 * Of equally near spaces it takes the one farthest from the centre, the way the stalagmite pushes.
 */
export function nearestOpen(box: Box, center: Point, radius: number, step: number, occupied: Box[]): Point {
  const reach = Math.ceil((radius + Math.max(box.width, box.height)) / step) + 6;
  let best: { point: Point; distance: number; outward: number } | null = null;
  for (let dx = -reach; dx <= reach; dx++) {
    for (let dy = -reach; dy <= reach; dy++) {
      const candidate = { ...box, x: box.x + dx * step, y: box.y + dy * step };
      if (inCircle(candidate, center, radius, step) || occupied.some((other) => overlaps(candidate, other))) continue;
      const distance = Math.hypot(dx, dy);
      const outward = Math.hypot(candidate.x + box.width / 2 - center.x, candidate.y + box.height / 2 - center.y);
      const nearer = !best || distance < best.distance - 1e-9;
      const tied = best && Math.abs(distance - best.distance) <= 1e-9 && outward > best.outward + 1e-9;
      if (nearer || tied) best = { point: { x: candidate.x, y: candidate.y }, distance, outward };
    }
  }
  return best?.point ?? { x: box.x, y: box.y };
}
