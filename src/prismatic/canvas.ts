import { MODULE_ID } from '@/constants';
import {
  BRIGHT_LIGHT_FEET,
  CHECKS,
  DIM_LIGHT_FEET,
  activeLayers,
  anchorOf,
  type Geometry,
  type Point,
} from './rules';
import { localize, moveWall, wallsOnCanvas, wallName, type Wall } from './wall';
import { visionWalls } from './walls';

type Graphics = foundry.canvas.primary.PrimaryGraphics;

const TRIGGER_LAYER_ID = `${MODULE_ID}-prismatic-triggers`;
const SVG_NS = 'http://www.w3.org/2000/svg';

interface Drawing {
  light: Graphics;
  stripes: Graphics;
}

const drawings = new Map<string, Drawing>();
let openWall: (wall: Wall) => void = () => {};

function layerColors(wall: Wall): number[] {
  return activeLayers(wall.layers).map((layer) => Number.parseInt(CHECKS[layer].color.slice(1), 16));
}

const LIGHT_COLOR = 0xfff3c4;

/** The outline of every point within `reach` of the segment a–b: a rectangle with round ends. */
function traceCapsule(graphics: Graphics, a: Point, b: Point, reach: number): void {
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const quarter = Math.PI / 2;
  graphics.moveTo(a.x + reach * Math.cos(angle - quarter), a.y + reach * Math.sin(angle - quarter));
  graphics.arc(b.x, b.y, reach, angle - quarter, angle + quarter);
  graphics.arc(a.x, a.y, reach, angle + quarter, angle + 3 * quarter);
  graphics.closePath();
}

function traceZone(graphics: Graphics, geometry: Geometry, reach: number): void {
  if (geometry.type === 'circle') graphics.drawCircle(geometry.center.x, geometry.center.y, geometry.radius + reach);
  else traceCapsule(graphics, geometry.ends[0], geometry.ends[1], reach);
}

/**
 * The bright and dim light the wall sheds; a creature coming into it saves against the light.
 * Screen blending lightens the map beneath, and the bright zone stacks on the dim one, so the
 * two read apart without outlines.
 */
function drawLight(graphics: Graphics, wall: Wall): void {
  graphics.clear();
  if (!activeLayers(wall.layers).length) return;
  const feet = canvas.dimensions.distancePixels;
  graphics.lineStyle(0);
  for (const { reach, alpha } of [
    { reach: DIM_LIGHT_FEET * feet, alpha: 0.05 },
    { reach: BRIGHT_LIGHT_FEET * feet, alpha: 0.15 },
  ]) {
    graphics.beginFill(LIGHT_COLOR, alpha);
    traceZone(graphics, wall.geometry, reach);
    graphics.endFill();
  }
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

function destroy(drawing: Drawing): void {
  for (const graphics of [drawing.light, drawing.stripes]) if (!graphics.destroyed) graphics.destroy();
}

function graphicsAt(sort: number, blendMode: PIXI.BLEND_MODES): Graphics {
  const graphics = new foundry.canvas.primary.PrimaryGraphics();
  graphics.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.DRAWINGS;
  graphics.sort = sort;
  graphics.blendMode = blendMode;
  canvas.primary.addChild(graphics);
  return graphics;
}

function syncLines(walls: Wall[]): void {
  const ids = new Set(walls.map((wall) => wall.region.id));
  for (const [id, drawing] of drawings) {
    if (ids.has(id)) continue;
    destroy(drawing);
    drawings.delete(id);
  }
  for (const wall of walls) {
    let drawing = drawings.get(wall.region.id);
    if (!drawing || drawing.light.destroyed || drawing.stripes.destroyed) {
      if (drawing) destroy(drawing);
      // The light sorts beneath the stripes so its blending never washes them out.
      drawing = { light: graphicsAt(-1, PIXI.BLEND_MODES.SCREEN), stripes: graphicsAt(0, PIXI.BLEND_MODES.NORMAL) };
      drawings.set(wall.region.id, drawing);
    }
    const bottom = wall.region.elevation.bottom;
    const elevation = Number.isFinite(bottom) ? (bottom ?? 0) : 0;
    for (const graphics of [drawing.light, drawing.stripes]) {
      graphics.elevation = elevation;
      graphics.position.set(0, 0);
    }
    drawLight(drawing.light, wall);
    drawWall(drawing.stripes, wall);
  }
}

/**
 * Triggers and drag handles live in the HUD container, which Foundry keeps aligned with the
 * canvas, so they sit at canvas coordinates and scale with the zoom. The container rewrites its
 * own markup when it renders, so the layer is put back whenever it is missing.
 */
function triggerLayer(): { layer: HTMLElement; handles: SVGSVGElement } | null {
  const hud = canvas.hud?.element;
  if (!hud) return null;
  let layer = hud.querySelector<HTMLElement>(`#${TRIGGER_LAYER_ID}`);
  if (!layer) {
    layer = document.createElement('div');
    layer.id = TRIGGER_LAYER_ID;
    layer.className = `${MODULE_ID}-prismatic-triggers`;
    const handles = document.createElementNS(SVG_NS, 'svg');
    handles.classList.add('handles');
    layer.append(handles);
    hud.append(layer);
  }
  const handles = layer.querySelector<SVGSVGElement>('svg.handles')!;
  handles.setAttribute('width', String(canvas.dimensions.width));
  handles.setAttribute('height', String(canvas.dimensions.height));
  return { layer, handles };
}

function currentWall(id: string): Wall | undefined {
  return wallsOnCanvas().find((candidate) => candidate.region.id === id);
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
    const current = currentWall(wall.region.id);
    if (current) openWall(current);
  });
  return button;
}

/** Shows a drag in progress by offsetting everything drawn for the wall, before the region moves. */
function offsetWall(id: string, dx: number, dy: number): void {
  const drawing = drawings.get(id);
  for (const graphics of drawing ? [drawing.light, drawing.stripes] : []) graphics.position.set(dx, dy);
  const transform = dx || dy ? `translate(${dx}px, ${dy}px)` : '';
  const layer = document.getElementById(TRIGGER_LAYER_ID);
  for (const element of layer?.querySelectorAll<HTMLElement | SVGElement>(`[data-region="${id}"]`) ?? []) {
    element.style.transform = transform;
  }
}

const DRAG_THRESHOLD = 4;
/** A drag holds its handle through any token it crosses. */
let handleHeld = false;

/** The GM drags the rainbow to move the wall; the region moves once, on release. */
function attachDrag(handle: SVGElement, id: string): void {
  handle.addEventListener('pointerdown', (down: PointerEvent) => {
    if (down.button !== 0) return;
    down.stopPropagation();
    handle.setPointerCapture(down.pointerId);
    handleHeld = true;
    const scale = canvas.stage.scale.x;
    const region = currentWall(id)?.region ?? null;
    let delta = { x: 0, y: 0 };
    let dragging = false;
    const onMove = (move: PointerEvent) => {
      delta = { x: (move.clientX - down.clientX) / scale, y: (move.clientY - down.clientY) / scale };
      if (!dragging && Math.hypot(delta.x, delta.y) >= DRAG_THRESHOLD) {
        dragging = true;
        if (region) visionWalls.lift(region);
      }
      offsetWall(id, delta.x, delta.y);
    };
    const onUp = async (up: PointerEvent) => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      handle.releasePointerCapture(up.pointerId);
      handleHeld = false;
      const wall = currentWall(id);
      try {
        if (wall && dragging && up.type === 'pointerup') await moveWall(wall, delta, !up.shiftKey);
      } finally {
        offsetWall(id, 0, 0);
        syncCanvas();
        if (dragging && region) visionWalls.drop(region);
      }
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  });
}

function handle(wall: Wall, existing: SVGElement | undefined): SVGElement {
  const { geometry } = wall;
  const tag = geometry.type === 'circle' ? 'circle' : 'line';
  let element = existing?.tagName === tag ? existing : undefined;
  if (!element) {
    element = document.createElementNS(SVG_NS, tag);
    element.dataset.region = wall.region.id;
    element.classList.add('handle');
    attachDrag(element, wall.region.id);
  }
  const width = Math.max(canvas.dimensions.size * 0.3, (canvas.dimensions.size / 20) * 7);
  const attributes: Record<string, number> =
    geometry.type === 'circle'
      ? { cx: geometry.center.x, cy: geometry.center.y, r: geometry.radius }
      : { x1: geometry.ends[0].x, y1: geometry.ends[0].y, x2: geometry.ends[1].x, y2: geometry.ends[1].y };
  for (const [name, value] of Object.entries({ ...attributes, 'stroke-width': width })) {
    element.setAttribute(name, String(value));
  }
  element.setAttribute('aria-label', localize('drag', { name: wallName(wall) }));
  return element;
}

function syncTriggers(walls: Wall[]): void {
  const found = triggerLayer();
  if (!found) return;
  const { layer, handles } = found;
  if (!game.user.isGM) {
    layer.replaceChildren(handles);
    handles.replaceChildren();
    return;
  }
  const size = canvas.dimensions.size * 0.7;
  const byRegion = (children: Iterable<Element>) =>
    new Map([...children].map((child) => [(child as HTMLElement).dataset.region, child]));
  const keptButtons = byRegion(layer.querySelectorAll(`.${MODULE_ID}-prismatic-trigger`));
  const keptHandles = byRegion(handles.children);
  const buttons = walls.map((wall) => {
    const button = (keptButtons.get(wall.region.id) as HTMLButtonElement | undefined) ?? trigger(wall);
    const { x, y } = anchorOf(wall.geometry);
    Object.assign(button.style, {
      left: `${x - size / 2}px`,
      top: `${y - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
      transform: '',
    });
    button.classList.toggle('fallen', activeLayers(wall.layers).length === 0);
    return button;
  });
  handles.replaceChildren(
    ...walls.map((wall) => {
      const element = handle(wall, keptHandles.get(wall.region.id) as SVGElement | undefined);
      element.style.transform = '';
      return element;
    }),
  );
  layer.replaceChildren(handles, ...buttons);
}

export function syncCanvas(): void {
  if (!canvas.ready) return;
  const walls = wallsOnCanvas();
  syncLines(walls);
  syncTriggers(walls);
}

function tearDown(): void {
  for (const drawing of drawings.values()) destroy(drawing);
  drawings.clear();
  document.getElementById(TRIGGER_LAYER_ID)?.remove();
}

function overToken(event: PointerEvent): boolean {
  const { x, y } = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
  return canvas.tokens.placeables.some((token) => token.visible && token.bounds.contains(x, y));
}

/**
 * The handles sit above the canvas, so over a token they would take the click meant for it. While
 * the pointer is over a token they stand aside and the click reaches the canvas.
 */
function yieldToTokens(event: PointerEvent): void {
  if (handleHeld || !game.ready || !canvas.ready || !game.user.isGM) return;
  document.getElementById(TRIGGER_LAYER_ID)?.classList.toggle('over-token', overToken(event));
}

export function registerCanvas(open: (wall: Wall) => void): void {
  openWall = open;
  document.addEventListener('pointermove', yieldToTokens, { capture: true, passive: true });
  Hooks.on('canvasReady', syncCanvas);
  Hooks.on('canvasTearDown', tearDown);
  Hooks.on('renderHeadsUpDisplayContainer', syncCanvas);
  for (const hook of ['createRegion', 'updateRegion', 'deleteRegion']) Hooks.on(hook, syncCanvas);
}
