import type { RegionDocumentPF2e, ScenePF2e, TokenDocumentPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { CHUNK_FRAMES, fittedRepeat, pathLength, scatterAlong, scatterRing, seededRandom, stripMesh, type Chunk, type Path, type RingScatter } from './rules';
import { artOf, specFor, type BurstArt } from './specs';
import { isRemains, isSectionToken, remainsOn, remainsWidth, shownTo, standingPaths, wallColor, wallOf, wallsOn, type SpellWall } from './wall';

type Graphics = foundry.canvas.primary.PrimaryGraphics;

const CHUNK_SHEET = `modules/${MODULE_ID}/assets/rubble-stones.webp`;
const DUST = 0x6e604e;
const MITER_LIMIT = 3;
/** How many grid squares one tile of a burst's ground spans. */
const GROUND_SQUARES = 4;
/** The ground fades out over this many grid squares at its outer edge, in this many steps. */
const FEATHER = 0.4;
const FEATHER_STEPS = 6;
const SPIRES: RingScatter = { density: 0.45, smallest: 0.45, largest: 0.95, turn: 0.15 };

let wallLayer: Graphics | null = null;
let remainsLayer: Graphics | null = null;
const textures = new Map<string, Promise<PIXI.Texture | null>>();
const sheets = new Map<string, Promise<PIXI.Texture[] | null>>();
/** Counts redraws, so a slow texture load can't draw over a newer one. */
let drawn = 0;

function layer(sort: number): Graphics {
  const graphics = new foundry.canvas.primary.PrimaryGraphics();
  graphics.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.DRAWINGS;
  graphics.sort = sort;
  canvas.primary.addChild(graphics);
  return graphics;
}

function lighten(color: number, amount: number): number {
  const channel = (shift: number) => {
    const value = (color >> shift) & 0xff;
    return Math.round(value + (255 - value) * amount) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

function multiply(color: number, shade: number): number {
  const channel = (shift: number) => Math.round(((color >> shift) & 0xff) * Math.min(1, shade)) << shift;
  return channel(16) | channel(8) | channel(0);
}

function blend(color: number, tint: number): number {
  const channel = (shift: number) => Math.round((((color >> shift) & 0xff) * ((tint >> shift) & 0xff)) / 255) << shift;
  return channel(16) | channel(8) | channel(0);
}

function stroke(graphics: Graphics, paths: Path[]): void {
  for (const { points, closed } of paths) {
    if (points.length < 2) continue;
    graphics.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) graphics.lineTo(point.x, point.y);
    if (closed) graphics.closePath();
  }
}

function drawWall(graphics: Graphics, wall: SpellWall): void {
  const step = canvas.dimensions.size;
  const style = wall.spec.style;
  const color = wallColor(wall);
  const runs = standingPaths(wall);

  if (style.kind === 'band') {
    for (const { x, y } of wall.cells) graphics.beginFill(color, style.alpha).drawRect(x, y, step, step).endFill();
    graphics.lineStyle({ width: wall.width, color, alpha: style.alpha, cap: PIXI.LINE_CAP.BUTT, join: PIXI.LINE_JOIN.ROUND });
    stroke(graphics, runs);
    graphics.lineStyle({ width: Math.max(2, step / 12), color: lighten(color, 0.45), alpha: 0.8, cap: PIXI.LINE_CAP.ROUND });
    stroke(graphics, runs);
    return;
  }

  if (style.kind === 'solid') {
    const width = Math.max(3, step / 10);
    for (const [tone, size] of [
      [style.edge, width * 1.6],
      [color, width],
    ]) {
      graphics.lineStyle({ width: size, color: tone, alpha: 1, cap: PIXI.LINE_CAP.SQUARE, join: PIXI.LINE_JOIN.MITER, miterLimit: MITER_LIMIT });
      stroke(graphics, runs);
    }
    return;
  }

  const width = Math.max(2, step / 16);
  graphics.lineStyle({ width: width * 3, color, alpha: style.alpha * 0.22, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
  stroke(graphics, runs);
  graphics.lineStyle({ width, color, alpha: style.alpha, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
  stroke(graphics, runs);
}

/** Loaded once per scene; wrapped so a strip or a ground can repeat along its length. */
function artTexture(src: string): Promise<PIXI.Texture | null> {
  let pending = textures.get(src);
  if (!pending) {
    pending = (foundry.canvas.loadTexture(src) as Promise<PIXI.Texture | null>)
      .then((texture) => {
        if (texture) texture.baseTexture.wrapMode = PIXI.WRAP_MODES.REPEAT;
        return texture ?? null;
      })
      .catch(() => null);
    textures.set(src, pending);
  }
  return pending;
}

/** A sheet of `CHUNK_FRAMES` sprites, three across and two down. */
function sheetFrames(src: string): Promise<PIXI.Texture[] | null> {
  let pending = sheets.get(src);
  if (!pending) {
    pending = (foundry.canvas.loadTexture(src) as Promise<PIXI.Texture | null>)
      .then((sheet) => {
        if (!sheet) return null;
        const [width, height] = [sheet.width / 3, sheet.height / 2];
        return Array.from(
          { length: CHUNK_FRAMES },
          (_, index) =>
            new PIXI.Texture(sheet.baseTexture, new PIXI.Rectangle((index % 3) * width, Math.floor(index / 3) * height, width, height)),
        );
      })
      .catch(() => null);
    sheets.set(src, pending);
  }
  return pending;
}

function addChunk(container: Graphics, frames: PIXI.Texture[], chunk: Chunk, tint: number): void {
  const texture = frames[chunk.frame];
  const sprite = new PIXI.Sprite(texture);
  sprite.anchor.set(0.5);
  sprite.position.set(chunk.x, chunk.y);
  sprite.rotation = chunk.rotation;
  sprite.scale.set(chunk.size / Math.max(texture.width, texture.height));
  sprite.tint = blend(multiply(0xffffff, chunk.shade), tint);
  container.addChild(sprite);
}

interface BurstTextures {
  core: PIXI.Texture;
  ground: PIXI.Texture;
  spires: PIXI.Texture[];
}

async function burstTextures(art: BurstArt, seed: string): Promise<BurstTextures | null> {
  const variant = art.cores[Math.floor(seededRandom(seed)() * art.cores.length)];
  const [core, ground, spires] = await Promise.all([artTexture(variant), artTexture(art.ground), sheetFrames(art.spires)]);
  return core && ground && spires ? { core, ground, spires } : null;
}

/** A burst seen from above: tiled ground fading out at its edge, spires strewn over it, and the core while it stands. */
function drawBurst(container: Graphics, wall: SpellWall, art: BurstTextures): void {
  const step = canvas.dimensions.size;
  const { center, radius } = wall.core!;
  const outer = radius + ((wall.spec.aroundFeet ?? 0) * step) / canvas.dimensions.distance;
  const feather = step * FEATHER;
  const scale = (step * GROUND_SQUARES) / art.ground.width;
  // Anchored on the burst, so its ground looks the same wherever it's placed.
  const matrix = new PIXI.Matrix().scale(scale, scale).translate(center.x, center.y);
  const ring = (from: number, to: number, alpha: number) => {
    container.beginTextureFill({ texture: art.ground, matrix, alpha }).drawCircle(center.x, center.y, to);
    if (from > 0) container.beginHole().drawCircle(center.x, center.y, from).endHole();
    container.endFill();
  };
  ring(0, outer - feather, 1);
  for (let n = 0; n < FEATHER_STEPS; n++) {
    const from = outer - feather + (feather * n) / FEATHER_STEPS;
    ring(from, from + feather / FEATHER_STEPS, 1 - (n + 0.5) / FEATHER_STEPS);
  }
  for (const chunk of scatterRing(center, radius, outer - feather, step, wall.region.id, SPIRES)) {
    addChunk(container, art.spires, chunk, 0xffffff);
  }
  if (!standingPaths(wall).length) return;
  const core = new PIXI.Sprite(art.core);
  core.anchor.set(0.5);
  core.position.set(center.x, center.y);
  core.width = core.height = radius * 2;
  container.addChild(core);
}

function stripOf(texture: PIXI.Texture, path: Path, width: number, repeat: number): PIXI.Mesh {
  const { vertices, uvs, indices } = stripMesh(path, width, repeat, MITER_LIMIT);
  // PIXI 7's typings predate generic typed arrays; it takes them at runtime.
  const buffer = (array: Float32Array | Uint16Array) => array as unknown as PIXI.IArrayBuffer;
  const geometry = new PIXI.MeshGeometry(buffer(new Float32Array(vertices)), buffer(new Float32Array(uvs)), buffer(new Uint16Array(indices)));
  return new PIXI.Mesh(geometry, new PIXI.MeshMaterial(texture));
}

function drawStrip(container: Graphics, wall: SpellWall, texture: PIXI.Texture): void {
  const width = artOf(wall.spec, wall.flag.choice).strip!.width * canvas.dimensions.size;
  const natural = (width * texture.width) / texture.height;
  for (const path of standingPaths(wall)) {
    const repeat = path.closed ? fittedRepeat(pathLength(path), natural) : natural;
    container.addChild(stripOf(texture, path, width, repeat));
  }
}

type WallArt = { strip: PIXI.Texture } | { burst: BurstTextures } | null;

async function wallArt(wall: SpellWall): Promise<WallArt> {
  if (wall.core && wall.spec.burstArt) {
    const burst = await burstTextures(wall.spec.burstArt, wall.region.id);
    if (burst) return { burst };
  }
  const strip = artOf(wall.spec, wall.flag.choice).strip;
  const texture = strip ? await artTexture(strip.src) : null;
  return texture ? { strip: texture } : null;
}

async function drawWalls(scene: ScenePF2e): Promise<void> {
  const turn = ++drawn;
  const walls = wallsOn(scene).filter(shownTo);
  const art = await Promise.all(walls.map(wallArt));
  if (turn !== drawn || canvas.scene !== scene) return;
  if (!wallLayer || wallLayer.destroyed) wallLayer = layer(0);
  wallLayer.clear();
  for (const child of wallLayer.removeChildren()) child.destroy();
  walls.forEach((wall, index) => {
    const found = art[index];
    if (found && 'burst' in found) drawBurst(wallLayer!, wall, found.burst);
    else if (found) drawStrip(wallLayer!, wall, found.strip);
    else drawWall(wallLayer!, wall);
  });
}

/** Each fallen section leaves the same scatter on every client, seeded by its region. */
async function drawRemains(scene: ScenePF2e): Promise<void> {
  const frames = await sheetFrames(CHUNK_SHEET);
  if (!frames || canvas.scene !== scene) return;
  if (!remainsLayer || remainsLayer.destroyed) remainsLayer = layer(-1);
  for (const child of remainsLayer.removeChildren()) child.destroy();
  remainsLayer.clear();
  const step = canvas.dimensions.size;
  for (const pile of remainsOn(scene)) {
    const tint = specFor(pile.slug)?.remains?.tint ?? 0xffffff;
    const width = remainsWidth(pile.slug, step);
    // A faint dust over the band marks the difficult terrain where the gravel thins out.
    remainsLayer.lineStyle({ width, color: blend(DUST, tint), alpha: 0.22, cap: PIXI.LINE_CAP.BUTT });
    stroke(remainsLayer, [{ points: pile.run, closed: false }]);
    for (const chunk of scatterAlong(pile.run, width, step, pile.id)) addChunk(remainsLayer, frames, chunk, tint);
  }
}

function sync(): void {
  const scene = canvas.ready ? (canvas.scene as ScenePF2e | null) : null;
  if (!scene) return;
  void drawWalls(scene);
  void drawRemains(scene);
}

function tearDown(): void {
  for (const graphics of [wallLayer, remainsLayer]) if (graphics && !graphics.destroyed) graphics.destroy({ children: true });
  wallLayer = null;
  remainsLayer = null;
  // Foundry may free unused textures between scenes; they load again from its cache.
  textures.clear();
  sheets.clear();
}

export function registerWallCanvas(): void {
  Hooks.on('canvasReady', sync);
  Hooks.on('canvasTearDown', tearDown);
  const onRegion = (region: RegionDocumentPF2e) => {
    if (region.parent === canvas.scene && (wallOf(region) || isRemains(region))) sync();
  };
  for (const hook of ['createRegion', 'updateRegion', 'deleteRegion']) Hooks.on(hook, onRegion);
  // Revealing an unseen wall's token shows the wall to players.
  const onToken = (token: TokenDocumentPF2e) => {
    if (token.parent === canvas.scene && isSectionToken(token)) sync();
  };
  for (const hook of ['createToken', 'updateToken', 'deleteToken']) Hooks.on(hook, onToken);
}
