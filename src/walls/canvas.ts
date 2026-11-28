import type { RegionDocumentPF2e, ScenePF2e, TokenDocumentPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { CHUNK_FRAMES, fittedRepeat, ropeLegs, ropeU, scatterAlong, samePoint, type Point } from './rules';
import { specFor } from './specs';
import { isRemains, isSectionToken, remainsOn, remainsWidth, shownTo, standing, wallColor, wallOf, wallsOn, type SpellWall } from './wall';

type Graphics = foundry.canvas.primary.PrimaryGraphics;

const CHUNK_SHEET = `modules/${MODULE_ID}/assets/rubble-stones.webp`;
const CELL = 128;
const DUST = 0x6e604e;

let wallLayer: Graphics | null = null;
let remainsLayer: Graphics | null = null;
let frames: PIXI.Texture[] | null = null;
const strips = new Map<string, Promise<PIXI.Texture | null>>();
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

function stroke(graphics: Graphics, runs: Point[][]): void {
  for (const run of runs) {
    if (run.length < 2) continue;
    graphics.moveTo(run[0].x, run[0].y);
    for (const point of run.slice(1)) graphics.lineTo(point.x, point.y);
  }
}

function drawWall(graphics: Graphics, wall: SpellWall): void {
  const step = canvas.dimensions.size;
  const style = wall.spec.style;
  const color = wallColor(wall);
  const runs = standing(wall);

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
      graphics.lineStyle({ width: size, color: tone, alpha: 1, cap: PIXI.LINE_CAP.SQUARE, join: PIXI.LINE_JOIN.MITER });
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

function stripTexture(src: string): Promise<PIXI.Texture | null> {
  let pending = strips.get(src);
  if (!pending) {
    pending = (foundry.canvas.loadTexture(src) as Promise<PIXI.Texture | null>)
      .then((texture) => {
        if (texture) texture.baseTexture.wrapMode = PIXI.WRAP_MODES.REPEAT;
        return texture ?? null;
      })
      .catch(() => null);
    strips.set(src, pending);
  }
  return pending;
}

/**
 * PIXI's SimpleRope repeats a texture every rope-width, as if it were square. This mesh repeats the
 * strip at its own proportions instead, starting `offset` repeats in so the pattern runs on past a corner.
 */
function ropeMesh(texture: PIXI.Texture, points: Point[], width: number, repeat: number, offset: number): PIXI.Mesh {
  const geometry = new PIXI.RopeGeometry(width, points.map(({ x, y }) => new PIXI.Point(x, y)), 0);
  const buffer = geometry.getBuffer('aTextureCoord');
  const uvs = buffer.data as unknown as Float32Array;
  ropeU(points, repeat, offset * repeat).forEach((u, index) => {
    uvs[index * 4] = u;
    uvs[index * 4 + 2] = u;
  });
  buffer.update();
  return new PIXI.Mesh(geometry, new PIXI.MeshMaterial(texture));
}

function drawStrip(container: Graphics, wall: SpellWall, texture: PIXI.Texture): void {
  const width = wall.spec.strip!.width * canvas.dimensions.size;
  const natural = (width * texture.width) / texture.height;
  for (const run of standing(wall)) {
    const closed = run.length > 2 && samePoint(run[0], run.at(-1)!);
    const length = run.slice(1).reduce((total, point, index) => total + Math.hypot(point.x - run[index].x, point.y - run[index].y), 0);
    const repeat = closed ? fittedRepeat(length, natural) : natural;
    let offset = 0;
    for (const leg of ropeLegs(run, 35, width / 2)) {
      container.addChild(ropeMesh(texture, leg, width, repeat, offset));
      offset += ropeU(leg, repeat).at(-1) ?? 0;
    }
  }
}

async function drawWalls(scene: ScenePF2e): Promise<void> {
  const turn = ++drawn;
  const walls = wallsOn(scene).filter(shownTo);
  const textures = await Promise.all(walls.map((wall) => (wall.spec.strip ? stripTexture(wall.spec.strip.src) : null)));
  if (turn !== drawn || canvas.scene !== scene) return;
  if (!wallLayer || wallLayer.destroyed) wallLayer = layer(0);
  wallLayer.clear();
  for (const child of wallLayer.removeChildren()) child.destroy();
  walls.forEach((wall, index) => {
    const texture = textures[index];
    if (texture) drawStrip(wallLayer!, wall, texture);
    else drawWall(wallLayer!, wall);
  });
}

async function chunkFrames(): Promise<PIXI.Texture[] | null> {
  if (frames) return frames;
  const sheet = (await foundry.canvas.loadTexture(CHUNK_SHEET)) as PIXI.Texture | null;
  if (!sheet) return null;
  frames = Array.from(
    { length: CHUNK_FRAMES },
    (_, index) =>
      new PIXI.Texture(sheet.baseTexture, new PIXI.Rectangle((index % 3) * CELL, Math.floor(index / 3) * CELL, CELL, CELL)),
  );
  return frames;
}

/** Each fallen section leaves the same scatter on every client, seeded by its region. */
async function drawRemains(scene: ScenePF2e): Promise<void> {
  const textures = await chunkFrames();
  if (!textures || canvas.scene !== scene) return;
  if (!remainsLayer || remainsLayer.destroyed) remainsLayer = layer(-1);
  for (const child of remainsLayer.removeChildren()) child.destroy();
  remainsLayer.clear();
  const step = canvas.dimensions.size;
  for (const pile of remainsOn(scene)) {
    const tint = specFor(pile.slug)?.remains?.tint ?? 0xffffff;
    const width = remainsWidth(pile.slug, step);
    // A faint dust over the band marks the difficult terrain where the gravel thins out.
    remainsLayer.lineStyle({ width, color: blend(DUST, tint), alpha: 0.22, cap: PIXI.LINE_CAP.BUTT });
    stroke(remainsLayer, [pile.run]);
    for (const chunk of scatterAlong(pile.run, width, step, pile.id)) {
      const sprite = new PIXI.Sprite(textures[chunk.frame]);
      sprite.anchor.set(0.5);
      sprite.position.set(chunk.x, chunk.y);
      sprite.rotation = chunk.rotation;
      sprite.scale.set(chunk.size / CELL);
      sprite.tint = blend(multiply(0xffffff, chunk.shade), tint);
      remainsLayer.addChild(sprite);
    }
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
  frames = null;
  strips.clear();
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
