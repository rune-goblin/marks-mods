import { MODULE_ID } from '@/constants';
import { CHECKS, activeLayers, anchorOf } from './rules';
import { localize, wallsOnCanvas, wallName, type Wall } from './wall';

type Graphics = foundry.canvas.primary.PrimaryGraphics;

const TRIGGER_LAYER_ID = `${MODULE_ID}-prismatic-triggers`;

const lines = new Map<string, Graphics>();
let openWall: (wall: Wall) => void = () => {};

function layerColors(wall: Wall): number[] {
  return activeLayers(wall.layers).map((layer) => Number.parseInt(CHECKS[layer].color.slice(1), 16));
}

/** Each layer is a stripe beside the next: across a wall's line, or a ring inside a sphere's edge. */
function drawWall(graphics: Graphics, wall: Wall): void {
  const colors = layerColors(wall);
  graphics.clear();
  if (!colors.length) return;
  const stripe = Math.max(2, canvas.dimensions.size / 20);
  const glow = stripe * colors.length * 2.2;
  const offsetOf = (index: number) => (index - (colors.length - 1) / 2) * stripe;
  const { geometry } = wall;

  if (geometry.type === 'circle') {
    const { center, radius } = geometry;
    graphics.lineStyle({ width: glow, color: 0xffffff, alpha: 0.18 });
    graphics.drawCircle(center.x, center.y, radius);
    colors.forEach((color, index) => {
      graphics.lineStyle({ width: stripe, color, alpha: 0.9 });
      graphics.drawCircle(center.x, center.y, radius + offsetOf(index));
    });
    return;
  }

  const [a, b] = geometry.ends;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (!length) return;
  const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  graphics.lineStyle({ width: glow, color: 0xffffff, alpha: 0.18, cap: PIXI.LINE_CAP.ROUND });
  graphics.moveTo(a.x, a.y).lineTo(b.x, b.y);
  colors.forEach((color, index) => {
    const offset = offsetOf(index);
    graphics.lineStyle({ width: stripe, color, alpha: 0.9, cap: PIXI.LINE_CAP.ROUND });
    graphics.moveTo(a.x + normal.x * offset, a.y + normal.y * offset);
    graphics.lineTo(b.x + normal.x * offset, b.y + normal.y * offset);
  });
}

function syncLines(walls: Wall[]): void {
  const ids = new Set(walls.map((wall) => wall.region.id));
  for (const [id, graphics] of lines) {
    if (ids.has(id)) continue;
    if (!graphics.destroyed) graphics.destroy();
    lines.delete(id);
  }
  for (const wall of walls) {
    let graphics = lines.get(wall.region.id);
    if (!graphics || graphics.destroyed) {
      graphics = new foundry.canvas.primary.PrimaryGraphics();
      graphics.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.DRAWINGS;
      canvas.primary.addChild(graphics);
      lines.set(wall.region.id, graphics);
    }
    const bottom = wall.region.elevation.bottom;
    graphics.elevation = Number.isFinite(bottom) ? (bottom ?? 0) : 0;
    drawWall(graphics, wall);
  }
}

/**
 * Triggers live in the HUD container, which Foundry keeps aligned with the canvas, so they sit at
 * canvas coordinates and scale with the zoom. The container rewrites its own markup when it
 * renders, so the trigger layer is put back whenever it is missing.
 */
function triggerLayer(): HTMLElement | null {
  const hud = canvas.hud?.element;
  if (!hud) return null;
  let layer = hud.querySelector<HTMLElement>(`#${TRIGGER_LAYER_ID}`);
  if (!layer) {
    layer = document.createElement('div');
    layer.id = TRIGGER_LAYER_ID;
    layer.className = `${MODULE_ID}-prismatic-triggers`;
    hud.append(layer);
  }
  return layer;
}

function trigger(wall: Wall): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${MODULE_ID}-prismatic-trigger`;
  button.dataset.region = wall.region.id;
  button.setAttribute('aria-label', localize('trigger', { name: wallName(wall) }));
  button.dataset.tooltip = wallName(wall);
  button.addEventListener('pointerdown', (event) => event.stopPropagation());
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    const current = wallsOnCanvas().find((candidate) => candidate.region.id === wall.region.id);
    if (current) openWall(current);
  });
  return button;
}

function syncTriggers(walls: Wall[]): void {
  const layer = triggerLayer();
  if (!layer) return;
  if (!game.user.isGM) {
    layer.replaceChildren();
    return;
  }
  const size = canvas.dimensions.size * 0.7;
  const kept = new Map([...layer.children].map((child) => [(child as HTMLElement).dataset.region, child]));
  const buttons = walls.map((wall) => {
    const button = (kept.get(wall.region.id) as HTMLButtonElement | undefined) ?? trigger(wall);
    const { x, y } = anchorOf(wall.geometry);
    Object.assign(button.style, {
      left: `${x - size / 2}px`,
      top: `${y - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
    });
    button.classList.toggle('fallen', activeLayers(wall.layers).length === 0);
    return button;
  });
  layer.replaceChildren(...buttons);
}

export function syncCanvas(): void {
  if (!canvas.ready) return;
  const walls = wallsOnCanvas();
  syncLines(walls);
  syncTriggers(walls);
}

function tearDown(): void {
  for (const graphics of lines.values()) if (!graphics.destroyed) graphics.destroy();
  lines.clear();
  document.getElementById(TRIGGER_LAYER_ID)?.remove();
}

export function registerCanvas(open: (wall: Wall) => void): void {
  openWall = open;
  Hooks.on('canvasReady', syncCanvas);
  Hooks.on('canvasTearDown', tearDown);
  Hooks.on('renderHeadsUpDisplayContainer', syncCanvas);
  for (const hook of ['createRegion', 'updateRegion', 'deleteRegion']) Hooks.on(hook, syncCanvas);
}
