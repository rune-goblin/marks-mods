import { capSteps, gridSteps, routeTo, type Point } from '@/walls/rules';

export interface DrawOptions {
  /** `edges` lays the path along the borders between squares; `squares` runs it through their centres. */
  mode: 'edges' | 'squares';
  maxFeet: number;
  color: number;
  label: (feet: number, max: number) => string;
  /** Ends the drawing as soon as the path reaches its full length. */
  finishAtMax?: boolean;
}

let drawing = false;

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName));
}

function same(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Lays out a wall on the grid. Each click extends the path; clicking the last point again or
 * pressing Enter finishes, Backspace takes back the last point, and Escape cancels. Right-drag
 * still pans and the wheel still zooms.
 */
export function drawPath(options: DrawOptions): Promise<Point[] | null> {
  if (drawing || !canvas.ready || !canvas.grid.isSquare) return Promise.resolve(null);
  drawing = true;
  const step = canvas.dimensions.size;
  const squares = options.mode === 'squares';
  const feetPerStep = canvas.dimensions.distance;
  // A path of n squares takes n - 1 steps between their centres.
  const maxSteps = Math.floor(options.maxFeet / feetPerStep) - (squares ? 1 : 0);
  const mode = squares ? CONST.GRID_SNAPPING_MODES.CENTER : CONST.GRID_SNAPPING_MODES.VERTEX;
  const snapped = (point: Point): Point => canvas.grid.getSnappedPoint(point, { mode } as never);
  const feetOf = (path: Point[]) => (gridSteps(path, step).length + (squares && path.length ? 1 : 0)) * feetPerStep;

  const path: Point[] = [];
  let hover: Point | null = null;

  const preview = new PIXI.Graphics();
  const label = new PIXI.Text('', { fontFamily: 'Signika', fontSize: 28, fill: 0xffffff, stroke: 0x000000, strokeThickness: 4 });
  label.anchor.set(0, 1.2);
  preview.addChild(label);
  canvas.controls.addChild(preview);

  const extend = (to: Point): Point[] => {
    const last = path.at(-1);
    return last ? capSteps([...path, ...routeTo(last, to)], step, maxSteps) : [to];
  };

  const render = () => {
    const shown = hover ? extend(hover) : path;
    preview.clear();
    const width = Math.max(3, step / 12);
    if (squares && shown.length) {
      for (const center of [shown[0], ...gridSteps(shown, step).map(([, to]) => to)]) {
        preview.beginFill(options.color, 0.35).drawRect(center.x - step / 2, center.y - step / 2, step, step).endFill();
      }
    } else if (shown.length > 1) {
      preview.lineStyle({ width, color: options.color, alpha: 0.95, cap: PIXI.LINE_CAP.SQUARE });
      preview.moveTo(shown[0].x, shown[0].y);
      for (const point of shown.slice(1)) preview.lineTo(point.x, point.y);
    }
    preview.lineStyle(0);
    for (const point of path) preview.beginFill(options.color, 1).drawCircle(point.x, point.y, width * 1.4).endFill();
    if (hover) {
      preview.beginFill(0xffffff, 0.8).drawCircle(hover.x, hover.y, width).endFill();
      label.text = options.label(feetOf(shown), options.maxFeet);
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
      const enough = result && (squares ? result.length >= 1 : result.length > 1);
      resolve(enough ? result : null);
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
      path.splice(0, path.length, ...extend(point));
      if (options.finishAtMax && gridSteps(path, step).length >= maxSteps) {
        finish(path);
        return;
      }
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
