import type { Point } from '@/prismatic/rules';
import { MAX_FEET, capPath, pathLength, routeTo } from './rules';

const PATH_COLOR = 0xc8b89a;
let drawing = false;

function snapped(point: Point): Point {
  return canvas.grid.getSnappedPoint(point, { mode: CONST.GRID_SNAPPING_MODES.VERTEX } as never);
}

function same(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName));
}

/**
 * Lays out a wall along the borders between squares. Each click on a grid corner extends the path
 * there; clicking the last corner again or pressing Enter finishes, Backspace takes back the last
 * corner, and Escape cancels. Right-drag still pans and the wheel still zooms.
 */
export function drawStonePath(labels: { length: (feet: number, max: number) => string }): Promise<Point[] | null> {
  if (drawing || !canvas.ready || !canvas.grid.isSquare) return Promise.resolve(null);
  drawing = true;
  const step = canvas.dimensions.size;
  const maxEdges = Math.floor(MAX_FEET / canvas.dimensions.distance);
  const path: Point[] = [];
  let hover: Point | null = null;

  const preview = new PIXI.Graphics();
  const label = new PIXI.Text('', { fontFamily: 'Signika', fontSize: 28, fill: 0xffffff, stroke: 0x000000, strokeThickness: 4 });
  label.anchor.set(0, 1.2);
  preview.addChild(label);
  canvas.controls.addChild(preview);

  const tentative = (): Point[] => {
    if (!path.length || !hover) return path;
    return capPath([...path, ...routeTo(path.at(-1)!, hover)], step, maxEdges);
  };

  const render = () => {
    const shown = tentative();
    preview.clear();
    const width = Math.max(3, step / 12);
    if (shown.length > 1) {
      preview.lineStyle({ width, color: PATH_COLOR, alpha: 0.95, cap: PIXI.LINE_CAP.SQUARE });
      preview.moveTo(shown[0].x, shown[0].y);
      for (const point of shown.slice(1)) preview.lineTo(point.x, point.y);
    }
    preview.lineStyle(0);
    for (const point of path) {
      preview.beginFill(PATH_COLOR, 1).drawCircle(point.x, point.y, width * 1.4).endFill();
    }
    if (hover) {
      preview.beginFill(0xffffff, 0.8).drawCircle(hover.x, hover.y, width).endFill();
      const feet = pathLength(shown, step) * canvas.dimensions.distance;
      label.text = labels.length(feet, MAX_FEET);
      label.position.set(hover.x + width * 2, hover.y);
    }
  };

  return new Promise((resolve) => {
    const finish = (result: Point[] | null) => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('keydown', onKey, true);
      preview.destroy({ children: true });
      drawing = false;
      resolve(result && result.length > 1 ? result : null);
    };

    const onMove = (event: PointerEvent) => {
      hover = snapped(canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY }));
      render();
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || event.target !== canvas.app.view) return;
      // Keeps the click from selecting or deselecting anything under it.
      event.stopPropagation();
      event.preventDefault();
      const point = snapped(canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY }));
      const last = path.at(-1);
      if (last && same(last, point)) {
        finish(path);
        return;
      }
      const next = last ? capPath([...path, ...routeTo(last, point)], step, maxEdges) : [point];
      path.splice(0, path.length, ...next);
      render();
    };

    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      if (!['Enter', 'Escape', 'Backspace'].includes(event.key)) return;
      event.stopPropagation();
      event.preventDefault();
      if (event.key === 'Enter') finish(path);
      else if (event.key === 'Escape') finish(null);
      else {
        path.pop();
        render();
      }
    };

    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('keydown', onKey, true);
  });
}
