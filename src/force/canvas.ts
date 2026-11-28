import type { RegionDocumentPF2e, TokenDocumentPF2e } from 'foundry-pf2e';
import { forceLineEnds, forceWallShown, isForceToken } from './force';

type Graphics = foundry.canvas.primary.PrimaryGraphics;

const FORCE_COLOR = 0x9ad7ff;
const lines = new Map<string, Graphics>();

function destroy(graphics: Graphics): void {
  if (!graphics.destroyed) graphics.destroy();
}

/** The wall is invisible: the GM sees a faint line where it stands, and players once its token is revealed. */
function sync(): void {
  if (!canvas.ready) return;
  const walls = [...(canvas.scene?.regions ?? [])].flatMap((region) => {
    const ends = forceLineEnds(region as RegionDocumentPF2e);
    return ends && forceWallShown(region as RegionDocumentPF2e) ? [{ id: region.id, ends }] : [];
  });
  const ids = new Set(walls.map((wall) => wall.id));
  for (const [id, graphics] of lines) {
    if (ids.has(id)) continue;
    destroy(graphics);
    lines.delete(id);
  }
  for (const { id, ends } of walls) {
    let graphics = lines.get(id);
    if (!graphics || graphics.destroyed) {
      graphics = new foundry.canvas.primary.PrimaryGraphics();
      graphics.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.DRAWINGS;
      canvas.primary.addChild(graphics);
      lines.set(id, graphics);
    }
    const [a, b] = ends;
    const width = Math.max(2, canvas.dimensions.size / 16);
    graphics.clear();
    graphics.lineStyle({ width: width * 3, color: FORCE_COLOR, alpha: 0.12, cap: PIXI.LINE_CAP.ROUND });
    graphics.moveTo(a.x, a.y).lineTo(b.x, b.y);
    graphics.lineStyle({ width, color: FORCE_COLOR, alpha: 0.55, cap: PIXI.LINE_CAP.ROUND });
    graphics.moveTo(a.x, a.y).lineTo(b.x, b.y);
  }
}

function tearDown(): void {
  for (const graphics of lines.values()) destroy(graphics);
  lines.clear();
}

export function registerForceCanvas(): void {
  Hooks.on('canvasReady', sync);
  Hooks.on('canvasTearDown', tearDown);
  for (const hook of ['createRegion', 'updateRegion', 'deleteRegion']) Hooks.on(hook, sync);
  const onToken = (token: TokenDocumentPF2e) => {
    if (isForceToken(token)) sync();
  };
  for (const hook of ['createToken', 'updateToken', 'deleteToken']) Hooks.on(hook, onToken);
}
