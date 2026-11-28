import type { RegionDocumentPF2e, ScenePF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { activeLayers, wallSegments } from './rules';
import { wallOf } from './wall';

const REGION_FLAG = 'prismaticRegion';

// v14 renamed the wall sense types; the bundled typings still describe the old constant.
const SENSE = (CONST as unknown as { EDGE_SENSE_TYPES: { NONE: number; NORMAL: number } }).EDGE_SENSE_TYPES;

interface WallLike {
  id: string;
  c: number[];
  flags: Record<string, Record<string, unknown> | undefined>;
}

function wallsOf(scene: ScenePF2e, regionId: string): WallLike[] {
  return (scene.walls.contents as unknown as WallLike[]).filter(
    (wall) => wall.flags[MODULE_ID]?.[REGION_FLAG] === regionId,
  );
}

function same(current: WallLike[], wanted: number[][]): boolean {
  const key = (c: number[]) => c.join(',');
  const have = new Set(current.map((wall) => key(wall.c)));
  return current.length === wanted.length && wanted.every((c) => have.has(key(c)));
}

/**
 * The opaque wall blocks sight and nothing else: creatures pass through, and sound and light carry.
 * The walls exist while any layer stands, since counteracting the last one ends the spell.
 */
async function reconcile(scene: ScenePF2e, regionId: string): Promise<void> {
  if (lifted.has(`${scene.id}.${regionId}`)) return;
  const region = scene.regions.get(regionId) as RegionDocumentPF2e | undefined;
  const wall = region ? wallOf(region) : null;
  const wanted = wall && activeLayers(wall.layers).length ? wallSegments(wall.geometry) : [];
  const current = wallsOf(scene, regionId);
  if (same(current, wanted)) return;

  if (current.length) await scene.deleteEmbeddedDocuments('Wall', current.map((existing) => existing.id));
  if (!wanted.length) return;
  const levels = (region as unknown as { levels?: Iterable<string> } | undefined)?.levels;
  await scene.createEmbeddedDocuments(
    'Wall',
    wanted.map((c) => ({
      c,
      move: SENSE.NONE,
      sight: SENSE.NORMAL,
      light: SENSE.NONE,
      sound: SENSE.NONE,
      ...(levels ? { levels: [...levels] } : {}),
      flags: { [MODULE_ID]: { [REGION_FLAG]: regionId } },
    })) as never,
  );
}

// A placement and the edits after it land close together; each region's walls change one at a time.
const queues = new Map<string, Promise<void>>();
/** Regions being dragged on this client, whose walls stay down until the drag ends. */
const lifted = new Set<string>();

function enqueue(scene: ScenePF2e, regionId: string, task: () => Promise<void>): Promise<void> {
  const key = `${scene.id}.${regionId}`;
  const next = (queues.get(key) ?? Promise.resolve()).then(task, task);
  queues.set(key, next);
  void next.finally(() => {
    if (queues.get(key) === next) queues.delete(key);
  });
  return next;
}

function sync(scene: ScenePF2e | null, regionId: string): void {
  if (scene && game.users.activeGM?.isSelf) void enqueue(scene, regionId, () => reconcile(scene, regionId));
}

/** Takes a region's walls down while the GM drags it. */
export function liftWalls(region: RegionDocumentPF2e): void {
  const scene = region.parent;
  if (!scene || !game.user.isGM) return;
  lifted.add(`${scene.id}.${region.id}`);
  void enqueue(scene, region.id, async () => {
    const current = wallsOf(scene, region.id);
    if (current.length) await scene.deleteEmbeddedDocuments('Wall', current.map((wall) => wall.id));
  });
}

/** Rebuilds a dragged region's walls where it now stands, moved or not. */
export function dropWalls(region: RegionDocumentPF2e): void {
  const scene = region.parent;
  if (!scene || !game.user.isGM) return;
  lifted.delete(`${scene.id}.${region.id}`);
  void enqueue(scene, region.id, () => reconcile(scene, region.id));
}

function onRegion(region: RegionDocumentPF2e): void {
  sync(region.parent, region.id);
}

/** Catches up on walls missed while no GM was connected, and clears ones whose region is gone. */
function syncAll(): void {
  for (const scene of game.scenes as Iterable<ScenePF2e>) {
    const ids = new Set<string>();
    for (const region of scene.regions) if (wallOf(region as RegionDocumentPF2e)) ids.add(region.id);
    for (const wall of scene.walls.contents as unknown as WallLike[]) {
      const regionId = wall.flags[MODULE_ID]?.[REGION_FLAG];
      if (typeof regionId === 'string') ids.add(regionId);
    }
    for (const id of ids) sync(scene, id);
  }
}

export function registerVisionWalls(): void {
  for (const hook of ['createRegion', 'updateRegion', 'deleteRegion']) Hooks.on(hook, onRegion);
  Hooks.once('ready', syncAll);
}
