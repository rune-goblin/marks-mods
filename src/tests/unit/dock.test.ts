import { describe, expect, it } from 'vitest';
import { DEFAULT_DOCK, DOCK_PULL, DOCK_SNAP, dragTo, nearestEdge, parseDock, resist, undock } from '@/ui/dock/model';

const viewport = { width: 1000, height: 800 };
const box = { width: 200, height: 100 };

describe('parseDock', () => {
  it('falls back to the default for missing or malformed fields', () => {
    expect(parseDock(undefined)).toEqual(DEFAULT_DOCK);
    expect(parseDock({ left: 'x', top: 40, edge: 'middle', folded: 1 })).toEqual({ ...DEFAULT_DOCK, top: 40 });
  });

  it('keeps a saved dock', () => {
    expect(parseDock({ left: 5, top: 6, edge: 'right', folded: true })).toEqual({ left: 5, top: 6, edge: 'right', folded: true });
  });

  it('keeps a saved width and drops a malformed one', () => {
    expect(parseDock({ width: 600 }).width).toBe(600);
    expect(parseDock({ width: '600' }).width).toBeUndefined();
    expect(parseDock({ width: -5 }).width).toBeUndefined();
  });

  it('minimizes a docked window saved expanded', () => {
    expect(parseDock({ left: 5, top: 6, edge: 'right', folded: false }).folded).toBe(true);
  });
});

describe('nearestEdge', () => {
  it('finds the edge within snapping reach', () => {
    expect(nearestEdge(10, 300, box, viewport)).toBe('left');
    expect(nearestEdge(790, 300, box, viewport)).toBe('right');
    expect(nearestEdge(400, 5, box, viewport)).toBe('top');
    expect(nearestEdge(400, 690, box, viewport)).toBe('bottom');
  });

  it('finds none in the open', () => {
    expect(nearestEdge(400, 300, box, viewport)).toBeNull();
  });
});

describe('resist', () => {
  it('holds the window at its anchor until the pull is spent', () => {
    expect(resist(0, 0)).toBe(0);
    expect(resist(DOCK_PULL / 2, 0)).toBe(DOCK_PULL / 4);
    expect(resist(DOCK_PULL, 0)).toBe(DOCK_PULL);
  });
});

describe('dragTo', () => {
  it('snaps a minimized window flush against an edge in reach', () => {
    expect(dragTo({ left: 785, top: 300 }, null, true, box, viewport)).toEqual({ left: 800, top: 300, edge: 'right' });
  });

  it('never docks an expanded window', () => {
    expect(dragTo({ left: 795, top: 695 }, null, false, box, viewport)).toEqual({ left: 795, top: 695, edge: null });
  });

  it('keeps a docked window on its edge through a small pull', () => {
    expect(dragTo({ left: 780, top: 300 }, 'right', true, box, viewport).edge).toBe('right');
  });

  it('tears off once the pull passes the resistance', () => {
    expect(dragTo({ left: 700, top: 300 }, 'right', true, box, viewport)).toEqual({ left: 700, top: 300, edge: null });
    expect(dragTo({ left: 400, top: 600 }, 'bottom', true, box, viewport)).toEqual({ left: 400, top: 600, edge: null });
  });

  it('keeps the window on screen', () => {
    expect(dragTo({ left: -500, top: 2000 }, null, true, box, viewport)).toEqual({ left: 0, top: 700, edge: 'left' });
  });
});

describe('undock', () => {
  it('expands the window and sets it in from its edge', () => {
    expect(undock({ left: 400, top: 700, edge: 'bottom', folded: true }, box, viewport)).toEqual({
      left: 400,
      top: 700 - DOCK_SNAP,
      edge: null,
      folded: false,
    });
    expect(undock({ left: 0, top: 300, edge: 'left', folded: true }, box, viewport).left).toBe(DOCK_SNAP);
  });
});
