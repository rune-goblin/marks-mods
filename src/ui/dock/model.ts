export const DOCK_EDGES = ['left', 'right', 'top', 'bottom'] as const;
export type DockEdge = (typeof DOCK_EDGES)[number];

export interface DockState {
  left: number;
  top: number;
  edge: DockEdge | null;
  folded: boolean;
  /** Pixels the user dragged the content to; the content's own CSS sets its default and its range. */
  width?: number;
}

export interface Size {
  width: number;
  height: number;
}

// Drop the window this close to an edge and it docks there.
export const DOCK_SNAP = 20;
// Leaving a dock is resisted across twice that distance, so the edge holds unless the drag is deliberate.
export const DOCK_PULL = DOCK_SNAP * 2;

export const DEFAULT_DOCK: DockState = { left: 120, top: 100, edge: null, folded: false };

// Only a minimized window docks, so a docked one always loads minimized.
export function parseDock(value: unknown, fallback: DockState = DEFAULT_DOCK): DockState {
  const saved = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof DockState, unknown>>;
  const number = (n: unknown, otherwise: number) => (typeof n === 'number' && Number.isFinite(n) ? n : otherwise);
  const edge = DOCK_EDGES.find((e) => e === saved.edge) ?? null;
  return {
    left: number(saved.left, fallback.left),
    top: number(saved.top, fallback.top),
    edge,
    folded: edge !== null || (typeof saved.folded === 'boolean' ? saved.folded : fallback.folded),
    width: typeof saved.width === 'number' && saved.width > 0 ? saved.width : fallback.width,
  };
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

export function clampPosition(left: number, top: number, box: Size, viewport: Size): { left: number; top: number } {
  return {
    left: clamp(left, 0, viewport.width - box.width),
    top: clamp(top, 0, viewport.height - box.height),
  };
}

// The closer the window is to the edge it is docked on, the harder it pulls back to it.
export function resist(value: number, anchor: number): number {
  const delta = Math.abs(value - anchor);
  if (delta >= DOCK_PULL) return value;
  const pull = 1 - delta / DOCK_PULL;
  return value * (1 - pull) + anchor * pull;
}

export function nearestEdge(left: number, top: number, box: Size, viewport: Size): DockEdge | null {
  const distances: [DockEdge, number][] = [
    ['left', left],
    ['right', viewport.width - box.width - left],
    ['top', top],
    ['bottom', viewport.height - box.height - top],
  ];
  const [edge, distance] = distances.reduce((a, b) => (b[1] < a[1] ? b : a));
  return distance < DOCK_SNAP ? edge : null;
}

// One drag step: the pointer's raw spot, held back by the current dock, then snapped to any edge in reach.
// An expanded window drags freely and never docks.
export function dragTo(
  raw: { left: number; top: number },
  docked: DockEdge | null,
  folded: boolean,
  box: Size,
  viewport: Size,
): { left: number; top: number; edge: DockEdge | null } {
  let { left, top } = clampPosition(raw.left, raw.top, box, viewport);
  if (!folded) return { left, top, edge: null };
  const right = viewport.width - box.width;
  const bottom = viewport.height - box.height;
  if (docked === 'left') left = resist(left, 0);
  else if (docked === 'right') left = resist(left, right);
  else if (docked === 'top') top = resist(top, 0);
  else if (docked === 'bottom') top = resist(top, bottom);

  const edge = nearestEdge(left, top, box, viewport);
  if (edge === 'left') left = 0;
  else if (edge === 'right') left = right;
  else if (edge === 'top') top = 0;
  else if (edge === 'bottom') top = bottom;
  return { left, top, edge };
}

// Expanding a docked window frees it, set in from its edge so it reads as floating.
export function undock(state: DockState, box: Size, viewport: Size): DockState {
  let { left, top } = state;
  if (state.edge === 'left') left = DOCK_SNAP;
  else if (state.edge === 'right') left = viewport.width - box.width - DOCK_SNAP;
  else if (state.edge === 'top') top = DOCK_SNAP;
  else if (state.edge === 'bottom') top = viewport.height - box.height - DOCK_SNAP;
  return { ...state, left, top, edge: null, folded: false };
}
