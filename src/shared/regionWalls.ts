import type { RegionDocumentPF2e, ScenePF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';

// v14 renamed the wall sense types; the bundled typings still describe the old constant.
export const SENSE = (CONST as unknown as { EDGE_SENSE_TYPES: { NONE: number; NORMAL: number } }).EDGE_SENSE_TYPES;

export interface Senses {
  move: number;
  sight: number;
  light: number;
  sound: number;
}

export interface RegionWallsSpec {
  /** The flag on each wall naming its region. */
  flag: string;
  senses: Senses | ((region: RegionDocumentPF2e) => Senses);
  /** The segments a region wants, [x0, y0, x1, y1] in whole pixels; none takes its walls down. */
  segmentsOf(region: RegionDocumentPF2e): number[][];
  /** Whether a region is one this spec looks after, for the catch-up on load. */
  owns(region: RegionDocumentPF2e): boolean;
}

export interface RegionWalls {
  register(): void;
  /** Takes a region's walls down while the GM drags it. */
  lift(region: RegionDocumentPF2e): void;
  /** Rebuilds a dragged region's walls where it now stands, moved or not. */
  drop(region: RegionDocumentPF2e): void;
  /** Clears a scene's walls whose region is gone. */
  sweep(scene: ScenePF2e): void;
}

interface WallLike {
  id: string;
  c: number[];
  flags: Record<string, Record<string, unknown> | undefined>;
}

function same(current: WallLike[], wanted: number[][]): boolean {
  const key = (c: number[]) => c.join(',');
  const have = new Set(current.map((wall) => key(wall.c)));
  return current.length === wanted.length && wanted.every((c) => have.has(key(c)));
}

/**
 * Foundry walls that follow a spell's region. Only a GM can write walls, so the active GM's client
 * keeps them in step with the region: built with it, rebuilt when it changes, removed with it.
 */
export function regionWalls(spec: RegionWallsSpec): RegionWalls {
  // A placement and the edits after it land close together; each region's walls change one at a time.
  const queues = new Map<string, Promise<void>>();
  /** Regions being dragged on this client, whose walls stay down until the drag ends. */
  const lifted = new Set<string>();

  const keyOf = (scene: ScenePF2e, regionId: string) => `${scene.id}.${regionId}`;

  function wallsOf(scene: ScenePF2e, regionId: string): WallLike[] {
    return (scene.walls.contents as unknown as WallLike[]).filter(
      (wall) => wall.flags[MODULE_ID]?.[spec.flag] === regionId,
    );
  }

  async function reconcile(scene: ScenePF2e, regionId: string): Promise<void> {
    if (lifted.has(keyOf(scene, regionId))) return;
    const region = scene.regions.get(regionId) as RegionDocumentPF2e | undefined;
    const wanted = region ? spec.segmentsOf(region) : [];
    const current = wallsOf(scene, regionId);
    if (same(current, wanted)) return;

    if (current.length) await scene.deleteEmbeddedDocuments('Wall', current.map((existing) => existing.id));
    if (!wanted.length || !region) return;
    const senses = typeof spec.senses === 'function' ? spec.senses(region) : spec.senses;
    const levels = (region as unknown as { levels?: Iterable<string> } | undefined)?.levels;
    await scene.createEmbeddedDocuments(
      'Wall',
      wanted.map((c) => ({
        c,
        ...senses,
        ...(levels ? { levels: [...levels] } : {}),
        flags: { [MODULE_ID]: { [spec.flag]: regionId } },
      })) as never,
    );
  }

  function enqueue(scene: ScenePF2e, regionId: string, task: () => Promise<void>): void {
    const key = keyOf(scene, regionId);
    const next = (queues.get(key) ?? Promise.resolve()).then(task, task);
    queues.set(key, next);
    void next.finally(() => {
      if (queues.get(key) === next) queues.delete(key);
    });
  }

  function sync(scene: ScenePF2e | null, regionId: string): void {
    if (scene && game.users.activeGM?.isSelf) enqueue(scene, regionId, () => reconcile(scene, regionId));
  }

  function flaggedRegions(scene: ScenePF2e): Set<string> {
    const ids = new Set<string>();
    for (const wall of scene.walls.contents as unknown as WallLike[]) {
      const regionId = wall.flags[MODULE_ID]?.[spec.flag];
      if (typeof regionId === 'string') ids.add(regionId);
    }
    return ids;
  }

  function sweep(scene: ScenePF2e): void {
    for (const id of flaggedRegions(scene)) if (!scene.regions.get(id)) sync(scene, id);
  }

  /** Catches up on walls missed while no GM was connected, and clears ones whose region is gone. */
  function syncAll(): void {
    for (const scene of game.scenes as Iterable<ScenePF2e>) {
      const ids = flaggedRegions(scene);
      for (const region of scene.regions) if (spec.owns(region as RegionDocumentPF2e)) ids.add(region.id);
      for (const id of ids) sync(scene, id);
    }
  }

  return {
    register() {
      const onRegion = (region: RegionDocumentPF2e) => sync(region.parent, region.id);
      for (const hook of ['createRegion', 'updateRegion', 'deleteRegion']) Hooks.on(hook, onRegion);
      Hooks.once('ready', syncAll);
    },
    lift(region) {
      const scene = region.parent;
      if (!scene || !game.user.isGM) return;
      lifted.add(keyOf(scene, region.id));
      enqueue(scene, region.id, async () => {
        const current = wallsOf(scene, region.id);
        if (current.length) await scene.deleteEmbeddedDocuments('Wall', current.map((wall) => wall.id));
      });
    },
    drop(region) {
      const scene = region.parent;
      if (!scene || !game.user.isGM) return;
      lifted.delete(keyOf(scene, region.id));
      enqueue(scene, region.id, () => reconcile(scene, region.id));
    },
    sweep,
  };
}
