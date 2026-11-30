import type { ScenePF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { artOf } from './specs';
import { localize, spellName, standing, wallColor, hex, wallsOn, type SpellWall } from './wall';

const LAYER_ID = `${MODULE_ID}-wall-triggers`;

let openWall: (wall: SpellWall) => void = () => {};

/** As Prismatic Wall's, the triggers live in the HUD container, which keeps them on the canvas at its zoom. */
function triggerLayer(): HTMLElement | null {
  const hud = canvas.hud?.element;
  if (!hud) return null;
  let layer = hud.querySelector<HTMLElement>(`#${LAYER_ID}`);
  if (!layer) {
    layer = document.createElement('div');
    layer.id = LAYER_ID;
    layer.className = `${MODULE_ID}-wall-triggers`;
    hud.append(layer);
  }
  return layer;
}

/** The wall's first end, clear of the section tokens, which stand at the middle of each section. */
function anchorOf(wall: SpellWall): { x: number; y: number } | null {
  const run = standing(wall)[0] ?? wall.path?.points;
  if (run?.length) return run[0];
  const cell = wall.cells[0];
  return cell ? { x: cell.x + canvas.dimensions.size / 2, y: cell.y + canvas.dimensions.size / 2 } : null;
}

function trigger(wall: SpellWall): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${MODULE_ID}-wall-trigger`;
  button.dataset.region = wall.region.id;
  button.addEventListener('pointerdown', (event) => event.stopPropagation());
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    const current = wallsOn(canvas.scene as ScenePF2e | null).find((candidate) => candidate.region.id === wall.region.id);
    if (current) openWall(current);
  });
  return button;
}

export function syncTriggers(): void {
  if (!canvas.ready) return;
  const layer = triggerLayer();
  if (!layer) return;
  if (!game.user.isGM) {
    layer.replaceChildren();
    return;
  }
  const size = canvas.dimensions.size * 0.5;
  const kept = new Map([...layer.children].map((child) => [(child as HTMLElement).dataset.region, child as HTMLButtonElement]));
  const buttons = wallsOn(canvas.scene as ScenePF2e | null).flatMap((wall) => {
    const anchor = wall.spec.hazards ? anchorOf(wall) : null;
    if (!anchor) return [];
    const button = kept.get(wall.region.id) ?? trigger(wall);
    const name = spellName(wall.spec);
    button.setAttribute('aria-label', localize('trigger', { name }));
    button.dataset.tooltip = name;
    Object.assign(button.style, {
      left: `${anchor.x - size / 2}px`,
      top: `${anchor.y - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
      backgroundImage: `url("${artOf(wall.spec, wall.flag.choice).img ?? 'icons/svg/wall.svg'}")`,
    });
    button.style.setProperty('--wall', hex(wallColor(wall)));
    return [button];
  });
  layer.replaceChildren(...buttons);
}

function tearDown(): void {
  document.getElementById(LAYER_ID)?.remove();
}

export function registerTriggers(open: (wall: SpellWall) => void): void {
  openWall = open;
  Hooks.on('canvasReady', syncTriggers);
  Hooks.on('canvasTearDown', tearDown);
  Hooks.on('renderHeadsUpDisplayContainer', syncTriggers);
  for (const hook of ['createRegion', 'updateRegion', 'deleteRegion']) Hooks.on(hook, syncTriggers);
}
