import type { RegionDocumentPF2e, ScenePF2e, TokenDocumentPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { RUBBLE_FRAMES, rubbleSquares, scatterRubble } from './rules';
import { isRubble, isStoneToken, rubblePiles, standingSections } from './stone';

type Graphics = foundry.canvas.primary.PrimaryGraphics;

const STONE_COLOR = 0x8a7f72;
const EDGE_COLOR = 0x3e3730;
const DUST_COLOR = 0x6e604e;
const RUBBLE_SHEET = `modules/${MODULE_ID}/assets/rubble-stones.webp`;
const CELL = 128;

let wall: Graphics | null = null;
let rubble: Graphics | null = null;
let frames: PIXI.Texture[] | null = null;

function layer(sort: number): Graphics {
  const graphics = new foundry.canvas.primary.PrimaryGraphics();
  graphics.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.DRAWINGS;
  graphics.sort = sort;
  canvas.primary.addChild(graphics);
  return graphics;
}

/** The wall is solid stone, so everyone sees each standing section drawn along the square borders. */
function drawWall(scene: ScenePF2e): void {
  if (!wall || wall.destroyed) wall = layer(0);
  wall.clear();
  const width = Math.max(3, canvas.dimensions.size / 10);
  for (const [color, stroke] of [
    [EDGE_COLOR, width * 1.6],
    [STONE_COLOR, width],
  ]) {
    wall.lineStyle({ width: stroke, color, alpha: 1, cap: PIXI.LINE_CAP.SQUARE, join: PIXI.LINE_JOIN.MITER });
    for (const section of standingSections(scene)) {
      wall.moveTo(section[0][0].x, section[0][0].y);
      for (const [, to] of section) wall.lineTo(to.x, to.y);
    }
  }
}

async function rubbleFrames(): Promise<PIXI.Texture[] | null> {
  if (frames) return frames;
  const sheet = (await foundry.canvas.loadTexture(RUBBLE_SHEET)) as PIXI.Texture | null;
  if (!sheet) return null;
  frames = Array.from(
    { length: RUBBLE_FRAMES },
    (_, index) =>
      new PIXI.Texture(sheet.baseTexture, new PIXI.Rectangle((index % 3) * CELL, Math.floor(index / 3) * CELL, CELL, CELL)),
  );
  return frames;
}

/** Each fallen section leaves the same scatter of small stones on every client, seeded by its pile. */
async function drawRubble(scene: ScenePF2e): Promise<void> {
  const textures = await rubbleFrames();
  if (!textures || canvas.scene !== scene) return;
  if (!rubble || rubble.destroyed) rubble = layer(-1);
  for (const child of rubble.removeChildren()) child.destroy();
  const step = canvas.dimensions.size;
  // A faint dust over each square marks the difficult terrain where the gravel thins out.
  rubble.clear();
  for (const pile of rubblePiles(scene)) {
    for (const { x, y } of rubbleSquares(pile.edges, step)) {
      rubble.beginFill(DUST_COLOR, 0.22).drawRoundedRect(x + 2, y + 2, step - 4, step - 4, step * 0.12).endFill();
    }
  }
  for (const pile of rubblePiles(scene)) {
    for (const pebble of scatterRubble(pile.edges, step, pile.id)) {
      const sprite = new PIXI.Sprite(textures[pebble.frame]);
      sprite.anchor.set(0.5);
      sprite.position.set(pebble.x, pebble.y);
      sprite.rotation = pebble.rotation;
      sprite.scale.set(pebble.size / CELL);
      const shade = Math.round(Math.min(1, pebble.shade) * 255);
      sprite.tint = (shade << 16) | (shade << 8) | shade;
      rubble.addChild(sprite);
    }
  }
}

function sync(): void {
  const scene = canvas.ready ? (canvas.scene as ScenePF2e | null) : null;
  if (!scene) return;
  drawWall(scene);
  void drawRubble(scene);
}

function tearDown(): void {
  for (const graphics of [wall, rubble]) if (graphics && !graphics.destroyed) graphics.destroy({ children: true });
  wall = null;
  rubble = null;
  // Foundry may free unused textures between scenes; the frames are cut again from the cached sheet.
  frames = null;
}

export function registerStoneCanvas(): void {
  Hooks.on('canvasReady', sync);
  Hooks.on('canvasTearDown', tearDown);
  const onToken = (token: TokenDocumentPF2e) => {
    if (isStoneToken(token)) sync();
  };
  for (const hook of ['createToken', 'updateToken', 'deleteToken']) Hooks.on(hook, onToken);
  const onRegion = (region: RegionDocumentPF2e) => {
    if (isRubble(region)) sync();
  };
  for (const hook of ['createRegion', 'updateRegion', 'deleteRegion']) Hooks.on(hook, onRegion);
}
