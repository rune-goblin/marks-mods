import { MODULE_ID } from '@/constants';

// Fog reads the red channel as explored and stretches the image over the Scene, so one white pixel covers the map.
const EXPLORED =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4//8/AAX+Av4zEpUUAAAAAElFTkSuQmCC';

interface FogDoc {
  id: string;
  level: string;
}

// v14's fog API; the bundled typings predate Scene levels and fog sync.
interface FogDocClass {
  database: { get(cls: FogDocClass, operation: { query: object }): Promise<FogDoc[]> };
  createDocuments(data: object[]): Promise<FogDoc[]>;
  updateDocuments(updates: object[]): Promise<FogDoc[]>;
}

interface FogCanvas {
  scene: { id: string; levels: Iterable<{ id: string }> };
  fog: { save(): Promise<void>; sync(from: typeof game.user): Promise<void> };
}

export function fogProblem(): string | null {
  if (!game.user.isGM) return `${MODULE_ID}.fog.gmOnly`;
  if (!canvas.scene) return `${MODULE_ID}.fog.noScene`;
  if (!canvas.fog.tokenVision || !canvas.fog.fogExploration) return `${MODULE_ID}.fog.disabled`;
  return null;
}

export async function clearFog(): Promise<void> {
  const problem = fogProblem();
  if (problem) throw new Error(game.i18n.localize(problem));

  const { scene, fog } = canvas as unknown as FogCanvas;
  const FogExploration = getDocumentClass('FogExploration') as unknown as FogDocClass;
  const key = { scene: scene.id, user: game.user.id };

  // Flush first: a save still in flight would overwrite the cleared fog with the old one.
  await fog.save();

  const existing = await FogExploration.database.get(FogExploration, { query: key });
  // An update needs its document in the collection, and Foundry loads only the viewed level's fog.
  const collection = game.collections.get('FogExploration') as unknown as Map<string, FogDoc>;
  for (const doc of existing) collection.set(doc.id, doc);
  await FogExploration.updateDocuments(existing.map((doc) => ({ _id: doc.id, explored: EXPLORED })));

  const saved = new Set(existing.map((doc) => doc.level));
  const unsaved = [...scene.levels].filter((level) => !saved.has(level.id));
  await FogExploration.createDocuments(unsaved.map((level) => ({ ...key, level: level.id, explored: EXPLORED })));

  // The server copies the GM's fog to every other user, offline ones included.
  await fog.sync(game.user);
  ui.notifications.info(`${MODULE_ID}.fog.cleared`, { localize: true });
}
